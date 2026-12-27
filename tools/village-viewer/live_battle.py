"""Drive a leased native replay context from a wall clock and record its input."""

import logging
from collections import Counter, deque
from copy import deepcopy
from dataclasses import dataclass
from math import ceil
from secrets import token_urlsafe
from sys import float_info
from threading import Event, Lock, Thread
from time import monotonic, sleep

from armies import MAX_UNITS, read_army
from attack_plan import (ACTIVATIONS, CASTLE_DATA, DEPLOYMENTS, TICK_MS, castle_troops, native_order,
                         populate_attacker, recall_source)
from local_replay import ReplayUnavailable, full_snapshots
from localization import MessageError
from replay_view import checked_actors, checked_actor_visuals, checked_defense_frames, checked_exits
from battle_signals import BattleSignals


UPDATE_SECONDS = .08
PREPARATION_SECONDS = 30
MIN_LIVE_SPEED = .25
ACTIVE_IDLE_SECONDS = 60
PAUSED_IDLE_SECONDS = 300
RECORDING_SECONDS = 3600
MAX_RECORDINGS = 16
# Same strict client thresholds as the human gestures used by the RL environment.
HOLD_DELAY_TICKS = 400 // TICK_MS + 1
HOLD_REPEAT_TICKS = 120 // TICK_MS + 1
HOLD_IDLE_SECONDS = .6
SCORE_KEYS = ("stars", "destruction", "finalTick", "scoreFinalized", "contextFinished", "simulationMicroseconds")


def live_speed(value):
    if type(value) not in (int, float) or not MIN_LIVE_SPEED <= value <= float_info.max:
        raise MessageError("live_invalid_speed")
    return float(value)


class LiveOrders:
    def __init__(self, composition, library, siege_id=None, *, equipment_town_hall=None, castle=False, squads=False,
                 warden=None):
        """``castle`` adds the Clan Castle card when the army has castle troops its siege machine does not carry
        (``attack_plan.castle_troops``); ``squads`` adds one troop card per Squad. Both are off by default.
        ``warden`` sets the Grand Warden to "ground" or "air"; None follows the army."""
        self.equipment_town_hall = equipment_town_hall
        self.castle, self.squads, self.warden = castle, squads, warden
        self.library = library if isinstance(composition, dict) and composition.get("format_version") == 2 else None
        self.siege = None
        if self.library:
            self.army = library.normalize(composition)
            sieges = self.army["sieges"]
            if siege_id is None:
                self.siege = next(iter(sieges), None)
            else:
                self.siege = next((row for row in sieges if row["id"] == siege_id), None)
            self.inventory = {(kind, row["id"]): row for kind, (group, _) in DEPLOYMENTS.items()
                              for row in (self.army[group] + self.army["squads"] if squads and kind == "troop" else self.army[group])
                              if kind != "siege" or row is self.siege}
            if castle and castle_troops(self.army, self.siege):
                self.inventory["castle", CASTLE_DATA] = {"level": 1, "count": 1}
        else:
            self.inventory = {("troop", source): {"level": level, "count": count}
                              for source, (level, count) in read_army(composition).items()}
        if siege_id is not None and (type(siege_id) is not int or self.siege is None):
            raise MessageError("one_siege_per_battle")
        if not self.inventory:
            raise MessageError("unsupported_attack_order")
        self.remaining = Counter({key: 1 if key[0] in ("siege", "castle") else row.get("count", 1)
                                  for key, row in self.inventory.items()})

    def populate(self, avatar, *, army_town_hall=None):
        if self.library:
            populate_attacker(avatar, self.army, self.library, self.siege, army_town_hall=army_town_hall,
                              equipment_town_hall=self.equipment_town_hall, castle=self.castle, squads=self.squads,
                              warden=self.warden)
            return
        avatar["units"] = [{"id": source, "cnt": entry["count"]} for (_, source), entry in self.inventory.items()]
        avatar["unit_upgrades"] = [{"id": source, "cnt": entry["level"] - 1}
                                   for (_, source), entry in self.inventory.items()]

    def compile(self, action, tick):
        if not isinstance(action, dict):
            raise MessageError("order_values")
        kind, source = action.get("kind"), action.get("source_id")
        if type(kind) is not str or type(source) not in (int, str):
            raise MessageError("order_values")
        unit_kind = ACTIVATIONS[kind][0] if kind in ACTIVATIONS else kind
        key = (unit_kind, source)
        if not self.remaining[kind, source]:
            raise MessageError("order_army_limit", id=source)
        x = y = None
        if kind in DEPLOYMENTS or kind == "castle":
            x, y = action.get("x"), action.get("y")
            if any(type(value) is not int or not 0 <= value < 50 for value in (x, y)):
                raise MessageError("order_values")
        return native_order(kind, source, tick, self.inventory[key], self.library, x, y)

    def consume(self, kind, source):
        self.remaining[kind, source] -= 1
        if kind == "hero":
            self.remaining["hero_ability", source] = 1
        elif kind == "siege":
            self.remaining["siege_release", source] = 1

    def available(self):
        return [{"kind": kind, "source_id": source, "count": count}
                for (kind, source), count in self.remaining.items()]


@dataclass
class HeldDeployment:
    action: dict
    next_tick: int
    expires: float


class LiveBattle:
    def __init__(self, pool, document, placed, orders, clock, projectiles=False, spells=False, defenses=False, speed=1,
                 actor_visuals=False):
        self.id = token_urlsafe(18)
        self.lock = Lock()
        self.clock = clock
        self.document = document
        self.end_tick = document["end_tick"]
        self.placed, self.orders = placed, orders
        self.events = []
        self.preparation_events = deque(maxlen=6)
        self.milestones = []
        self.town_hall = next((identity for identity, data_id, _ in placed.values() if data_id == 1_000_001), None)
        self.town_hall_destroyed = False
        self.actors = []
        self.actor_visuals = actor_visuals and getattr(pool, "actor_visuals_available", False)
        self.exits = None
        self.signals = BattleSignals(document) if self.actor_visuals or defenses else None
        self.visual_rows = []
        self.can_observe_projectiles = getattr(pool, "projectile_frames_available", False)
        self.projectiles = projectiles and self.can_observe_projectiles
        self.projectile_frames = deque(maxlen=16)
        self.beam_frames = deque(maxlen=16)
        self.can_observe_spells = getattr(pool, "spell_frames_available", False)
        self.spells = spells and self.can_observe_spells
        self.spell_frames = deque(maxlen=24)
        self.can_observe_defenses = getattr(pool, "defense_frames_available", False)
        self.defenses = defenses and self.can_observe_defenses
        self.defense_states = []
        self.can_recall = getattr(pool, "recall_available", False)
        self.recalled_groups = {}
        self.score = {"stars": 0, "destruction": 0}
        self.tick = 0
        self.elapsed = 0.
        self.speed = live_speed(speed)
        self.status = "preparing"
        self.held = None
        self.finished_at = None
        self.lease = pool.session(document)
        self.session = self.lease.__enter__()
        try:
            self.observe(self.step_native(0))
        except BaseException:
            self.close()
            raise
        self.since = self.last_contact = clock()
        self.prepares_until = self.since + PREPARATION_SECONDS

    def observe(self, native):
        self.tick = native["finalTick"]
        for stars in range(self.score["stars"] + 1, native["stars"] + 1):
            self.milestones.append({"tick": self.tick, "kind": "star", "value": stars})
        for threshold in (25, 50, 75, 100):
            if self.score["destruction"] < threshold <= native["destruction"]:
                self.milestones.append({"tick": self.tick, "kind": "damage_milestone", "value": threshold})
        self.score = {key: native[key] for key in SCORE_KEYS}
        if "frame" in native:
            _, health = next(full_snapshots({"frames": [native["frame"]]}, [self.tick], self.placed))
            destroyed = [[identity, True] for identity, hp, maximum in health if hp == 0 and maximum > 0]
            if not self.town_hall_destroyed and [self.town_hall, True] in destroyed:
                self.milestones.append({"tick": self.tick, "kind": "town_hall_destroyed"})
                self.town_hall_destroyed = True
            self.frame = {"tick": self.tick, "health": health, "destroyed": destroyed}
        if "actorFrame" in native:
            (_, self.actors), = checked_actors([native["actorFrame"]], [self.tick], True)
            if self.actor_visuals:
                (_, self.visual_rows), = checked_actor_visuals([native.get("actorVisualFrame")], [native["actorFrame"]])
                if "actorExits" in native:
                    if self.exits is None:
                        self.exits = deque(maxlen=256)
                    self.exits.extend(checked_exits(native["actorExits"], self.tick))
                    while self.exits and self.tick - self.exits[0][0] > 64:
                        self.exits.popleft()
        if self.projectiles:
            self.projectile_frames.extend(native.get("projectileFrames", ()))
            self.beam_frames.extend(native.get("beamFrames", ()))
        if self.spells:
            self.spell_frames.extend(native.get("spellFrames", ()))
        if self.defenses and (frames := checked_defense_frames(native.get("defenseFrames", []), self.tick)):
            self.defense_states = frames[-1][1]
        if "recalledGroups" in native:
            self.recalled_groups = {
                recall_source(group["index"], group["donated"]): group for group in native["recalledGroups"]
            }

    def step_native(self, target, commands=(), **observations):
        if self.actor_visuals and observations.get("actors", True):
            observations["actor_visuals"] = True
        if self.projectiles:
            observations["projectiles"] = True
        if self.spells:
            observations["spells"] = True
        if self.defenses:
            observations["defenses"] = True
        if self.can_recall:
            observations["recalls"] = True
        return self.session.live_step(target, commands, **observations)

    def advance(self, now):
        if self.status == "preparing" and now >= self.prepares_until:
            self.since = self.prepares_until
            self.status = "running"
        if self.status != "running":
            return
        target = int(min(self.end_tick, self.elapsed_at(now) * 1000 / TICK_MS))
        if self.held and now >= self.held.expires:
            self.held = None
        self.advance_held(target, now)
        if self.status != "running":
            return
        if target > self.tick:
            self.observe(self.step_native(target, buildings=target - self.frame["tick"] >= 12 or target == self.end_tick))
        if self.tick >= self.end_tick or self.score["contextFinished"]:
            self.finish(now)

    def advance_held(self, target, now):
        while (held := self.held) and held.next_tick < target:
            if held.next_tick > self.tick:
                self.observe(self.step_native(held.next_tick, buildings=False, actors=False))
            if self.score["contextFinished"]:
                self.finish(now)
                return
            if not self.command(held.action, now):
                self.held = None
                return
            if (not self.orders.remaining["troop", held.action["source_id"]]
                    or len(self.document["cmd"]) >= MAX_UNITS):
                self.held = None
                return
            held.next_tick += HOLD_REPEAT_TICKS

    def update_hold(self, request, now):
        x, y = request["x"], request["y"]
        if "source_id" not in request:
            if self.held:
                self.held.action.update(x=x, y=y)
                self.held.expires = now + HOLD_IDLE_SECONDS
            return
        source = request["source_id"]
        action = {"kind": "troop", "source_id": source, "x": x, "y": y}
        if (self.command(action, now) and self.status == "running"
                and self.orders.remaining["troop", source] and len(self.document["cmd"]) < MAX_UNITS):
            self.held = HeldDeployment(action, self.tick - 1 + HOLD_DELAY_TICKS, now + HOLD_IDLE_SECONDS)

    def elapsed_at(self, now):
        return self.elapsed + (now - self.since) * self.speed

    def change_speed(self, speed, now):
        if self.status == "running":
            self.elapsed = self.elapsed_at(now)
            self.since = now
        self.speed = speed

    def command(self, action, now):
        preparing = self.status == "preparing"
        if not preparing and self.status != "running":
            raise MessageError("live_not_running")
        if len(self.document["cmd"]) >= MAX_UNITS:
            raise MessageError("troop_count_limit", max_units=MAX_UNITS)
        recall = isinstance(action, dict) and action.get("kind") == "recall"
        if recall:
            source, x, y = (action.get(key) for key in ("source_id", "x", "y"))
            if type(source) is not str or any(type(value) is not int or not 0 <= value < 50 for value in (x, y)):
                raise MessageError("order_values")
            group = self.recalled_groups.get(source)
            if not group or not group["ready"]:
                raise MessageError("live_recall_unavailable")
            command, event = native_order("recall", source, self.tick, group, None, x, y)
        else:
            command, event = self.orders.compile(action, self.tick)
        # A command at tick N is consumed while the engine advances to N + 1.
        # Wait for that boundary so repeated requests cannot speed up the clock.
        since = now if preparing else self.since
        next_time = since + ((self.tick + 1) * TICK_MS / 1000 - self.elapsed) / self.speed
        delay = next_time - self.clock()
        if delay > 0:
            sleep(delay)
        native = self.step_native(self.tick + 1, [command])
        applied, = native.get("commandApplied", [None])
        status = "queued" if applied is None else "applied" if applied else "rejected"
        receipt = {**event, "source_id": event["sourceId"], "status": status}
        if preparing and applied is not True:
            # The replay engine validates placement while consuming its tick. Restore
            # the untouched start state when that click has no confirmed deployment.
            self.session.reset()
            if applied is None:
                receipt["status"] = "unconfirmed"
            self.preparation_events.append({**receipt, "phase": "preparation"})
            # Re-observe the reset context with the same visual fields as at
            # launch. A plain live_step omits actorVisualFrame and would close
            # an animated session after a rejected first placement.
            self.projectile_frames.clear()
            self.beam_frames.clear()
            self.spell_frames.clear()
            self.observe(self.step_native(0))
            self.advance(self.clock())
            return False
        if preparing:
            self.since = since
            self.status = "running"
        self.document["cmd"].append(command)
        if not recall and applied is not False:
            self.orders.consume(event["kind"], event["sourceId"])
        self.events.append(receipt)
        if self.signals:
            self.signals.add(receipt, command)
        self.observe(native)
        if self.tick >= self.end_tick or self.score["contextFinished"]:
            self.finish(self.clock())
        return applied is True

    def step(self, request):
        with self.lock:
            now = self.clock()
            if self.status == "closed":
                raise MessageError("live_missing")
            self.last_contact = now
            if not isinstance(request, dict) or set(request) not in (
                    set(), {"action"}, {"hold"}, {"control"}, {"projectiles"}, {"spells"}, {"defenses"}, {"speed"}):
                raise MessageError("order_values")
            speed = live_speed(request["speed"]) if "speed" in request else None
            hold = request.get("hold")
            if hold is not None and (not isinstance(hold, dict) or set(hold) not in ({"x", "y"}, {"x", "y", "source_id"})
                    or any(type(hold[key]) is not int or not 0 <= hold[key] < 50 for key in ("x", "y"))
                    or ("source_id" in hold and type(hold["source_id"]) is not int)):
                raise MessageError("order_values")
            for layer in ("projectiles", "spells", "defenses"):
                if layer in request and type(request[layer]) is not bool:
                    raise MessageError("invalid_replay_visualization")
            if "control" in request and request["control"] not in ("pause", "resume", "finish", "close"):
                raise MessageError("order_values")
            control = request.get("control")
            if ("hold" in request and (hold is None or "source_id" in hold)
                    or "action" in request or control in ("pause", "finish", "close")):
                self.held = None
            if control == "close" and self.status != "finished":
                self.close()
                return {"id": self.id, "status": "closed"}
            try:
                if "projectiles" in request and self.status != "finished":
                    self.projectiles = request["projectiles"] and self.can_observe_projectiles
                    self.projectile_frames.clear()
                    self.beam_frames.clear()
                if "spells" in request and self.status != "finished":
                    self.spells = request["spells"] and self.can_observe_spells
                    self.spell_frames.clear()
                if "defenses" in request and self.status != "finished":
                    self.defenses = request["defenses"] and self.can_observe_defenses
                    if self.defenses:
                        self.observe(self.step_native(self.tick, buildings=False, actors=False))
                    else:
                        self.defense_states = []
                if request or (self.status == "preparing" and now >= self.prepares_until):
                    self.advance(now)
                if "action" in request:
                    self.command(request["action"], now)
                elif hold is not None:
                    self.update_hold(hold, now)
                elif control == "pause" and self.status == "running":
                    self.elapsed = self.elapsed_at(now)
                    self.status = "paused"
                elif control == "resume" and self.status == "paused":
                    self.since = now
                    self.status = "running"
                elif control == "finish" and self.status != "finished":
                    self.finish(now)
                elif speed is not None and self.status != "finished":
                    self.change_speed(speed, now)
            except MessageError:
                raise
            except Exception:
                self.close()
                raise
            return self.snapshot()

    def snapshot(self):
        prep_ms = max(0, ceil((self.prepares_until - self.clock()) * 1000)) if self.status == "preparing" else 0
        recent_events = self.events[-20:]
        if len(recent_events) < 20:
            recent_events = [*self.preparation_events, *recent_events][-20:]
        result = {"id": self.id, "tick": self.tick, "endTick": self.end_tick, "tickMs": TICK_MS,
                "preparationRemainingMs": prep_ms, "speed": self.speed,
                "status": self.status, "result": self.score, "frame": self.frame, "actors": self.actors,
                "remaining": self.orders.available(), "events": recent_events, "milestones": self.milestones.copy(),
                "recordingAvailable": self.status == "finished", "holding": self.held is not None}
        if self.actor_visuals:
            result["actorVisuals"] = self.visual_rows
            if self.exits is not None:
                result["actorExits"] = list(self.exits)
        if self.signals:
            result["motionEvents"] = self.signals.snapshot()
        if self.can_recall:
            result["recalledGroups"] = [{"source_id": key, "count": group["count"], "ready": group["ready"]}
                                        for key, group in self.recalled_groups.items()]
        if self.projectiles:
            result["projectileFrames"] = list(self.projectile_frames)
            result["beamFrames"] = list(self.beam_frames)
        if self.spells:
            result["spellFrames"] = list(self.spell_frames)
        if self.defenses:
            result["defenseStates"] = self.defense_states
        return result

    def finish(self, now):
        self.held = None
        if self.frame["tick"] != self.tick:
            self.observe(self.session.live_step(self.tick, actors=False, actor_health=False))
        self.document["end_tick"] = self.tick
        self.release()
        self.finished_at = now
        self.status = "finished"

    def recording(self):
        with self.lock:
            if self.status != "finished":
                raise MessageError("live_recording_pending")
            return deepcopy(self.document), list(self.events), self.placed, self.score

    def release(self):
        if self.session is not None:
            self.session = None
            self.lease.__exit__(None, None, None)

    def close(self):
        self.held = None
        self.status = "closed"
        self.release()


class LiveBattles:
    def __init__(self, clock=monotonic):
        self.clock = clock
        self.lock = Lock()
        self.battles = {}
        self.stopped = Event()
        self.thread = None

    def start(self, pool, document, placed, orders, *, projectiles=False, spells=False, defenses=False, speed=1,
              actor_visuals=False):
        with self.lock:
            if self.stopped.is_set() or not getattr(pool, "live_available", False):
                raise ReplayUnavailable("live_unavailable")
            if any(battle.status in ("preparing", "running", "paused") for battle in self.battles.values()):
                raise MessageError("live_busy")
            battle = LiveBattle(pool, document, placed, orders, self.clock, projectiles, spells, defenses, speed,
                                actor_visuals=actor_visuals)
            self.battles[battle.id] = battle
            if self.thread is None:
                self.thread = Thread(target=self.drive, name="live-battle-clock", daemon=True)
                self.thread.start()
            return battle.snapshot()

    def get(self, identity):
        with self.lock:
            battle = self.battles.get(identity)
        if battle is None or battle.status == "closed":
            raise MessageError("live_missing")
        return battle

    def drive(self):
        while not self.stopped.wait(UPDATE_SECONDS):
            self.update()

    def update(self):
        with self.lock:
            battles = list(self.battles.values())
        expired = []
        kept = 0
        for battle in reversed(battles):
            with battle.lock:
                now = self.clock()
                lifetime = PAUSED_IDLE_SECONDS if battle.status == "paused" else ACTIVE_IDLE_SECONDS
                if battle.status == "finished":
                    kept += 1
                    if kept > MAX_RECORDINGS or now - battle.finished_at > RECORDING_SECONDS:
                        expired.append(battle.id)
                elif battle.status == "closed" or now - battle.last_contact > lifetime:
                    battle.close()
                    expired.append(battle.id)
                else:
                    try:
                        battle.advance(now)
                    except Exception:
                        logging.exception("The resident interactive session failed")
                        battle.close()
                        expired.append(battle.id)
        if expired:
            with self.lock:
                for identity in expired:
                    self.battles.pop(identity, None)

    def close(self):
        self.stopped.set()
        with self.lock:
            battles = list(self.battles.values())
            self.battles.clear()
        for battle in battles:
            with battle.lock:
                battle.close()
        if self.thread is not None:
            self.thread.join()
