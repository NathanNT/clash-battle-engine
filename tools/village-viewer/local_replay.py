"""Adapt a resolved Home Village and composition to the existing offline replay runner."""

import json
from collections import Counter
from pathlib import Path

from armies import MAX_UNITS, read_army
from attack_plan import BATTLE_SECONDS, PLACE_ATTACKER, TICK_MS, TILE_UNITS, compile_attack, deployable, tick_at_second
from battle_modifiers import native_modifier
from defense_profile import (HERO_FLAG, HERO_HALL, LEGACY_HOME_HERO_ALTARS, REPLAY_STATE, ROTATING, TOWN_HALL, apply_defending_heroes,
                             apply_placement_settings, apply_town_hall_troop, castle_rows, quick_fire)
from game_version import PROVENANCE
from localization import MessageError, tr


ROOT = Path(__file__).resolve().parents[2]
DERIVED = ROOT / "extracts/derived"
BUILD = PROVENANCE["apk_version"]
MAX_AUTOMATIC_UNITS = 60
LOCAL_TEMPLATE = DERIVED / f"offline-replay-{BUILD}/th19-yeti9-local.json"
TEMPLATE = LOCAL_TEMPLATE if LOCAL_TEMPLATE.is_file() else ROOT / f"examples/reference-{BUILD}/attack.json"


class ReplayUnavailable(RuntimeError):
    def __init__(self, key):
        self.key = key
        super().__init__(tr("en", key))


def plan_deployments(scene, units, orders):
    if orders is None:
        population = sum(count for _, count in units.values())
        if population > MAX_AUTOMATIC_UNITS:
            raise MessageError("automatic_troop_limit", max_units=MAX_AUTOMATIC_UNITS)
        if not deployable(scene, 25.5, 1.5):
            raise MessageError("deployment_blocked")
        orders = [{"source_id": source, "count": 1, "x": 25, "y": 1, "second": second}
                  for second, source in enumerate(
                      (source for source, (_, count) in units.items() for _ in range(count)), 1)]
        duration = population + 20
    else:
        duration = BATTLE_SECONDS

    if not isinstance(orders, list) or not 1 <= len(orders) <= MAX_UNITS:
        raise MessageError("orders_required")
    remaining = Counter({source: count for source, (_, count) in units.items()})
    deployments = []
    for order in orders:
        if not isinstance(order, dict):
            raise MessageError("order_values")
        source, count, x, y, second = (order.get(key) for key in ("source_id", "count", "x", "y", "second"))
        if any(type(value) is not int for value in (source, count, x, y, second)):
            raise MessageError("order_values")
        if not 0 <= x < 50 or not 0 <= y < 50 or not 0 <= second < BATTLE_SECONDS or count < 1:
            raise MessageError("order_values")
        if count > remaining[source]:
            raise MessageError("order_army_limit", id=source)
        if not deployable(scene, x + .5, y + .5):
            raise MessageError("order_blocked", x=x, y=y)
        remaining[source] -= count
        event = {"sourceId": source, "level": units[source][0], "tick": tick_at_second(second),
                 "x": x + .5, "y": y + .5}
        deployments.extend([event] * count)
    deployments.sort(key=lambda event: event["tick"])
    return deployments, duration


def build_replay(village, scene, composition, orders=None, *, defense=None, library=None, battle_modifier=None,
                 live_orders=None, army_town_hall=None, server_settings=None):
    """``server_settings``: {name: number}, the settings the game's servers send with every battle. The engine reads the
    names it knows and starts with 0 for the others; none is given here."""
    if village["provenance"]["source_apk_sha256"] != PROVENANCE["apk_sha256"]:
        raise MessageError("unsupported_build", build=BUILD)
    if not scene["playArea"]:
        raise MessageError("requires_home_village")
    advanced_army = library is not None and isinstance(composition, dict) and composition.get("format_version") == 2

    document = json.loads(TEMPLATE.read_bytes())
    if TEMPLATE != LOCAL_TEMPLATE:
        document["attacker"]["town_hall_lvl"] = village["village"]["town_hall_level"] - 1
    if army_town_hall is not None:
        if type(army_town_hall) is not int or not 4 <= army_town_hall <= 19:
            raise MessageError("army_progression_invalid")
        document["attacker"]["town_hall_lvl"] = army_town_hall - 1
    if (modifier := native_modifier(battle_modifier)) is not None:
        document["battleModifier"] = modifier
    if server_settings:
        document["globals"]["KillSwitches"] = {**document["globals"]["KillSwitches"], **server_settings}
    if live_orders is not None:
        live_orders.populate(document["attacker"], army_town_hall=army_town_hall)
        document["cmd"] = []
        deployments, duration = [], BATTLE_SECONDS
    elif advanced_army:
        deployments = compile_attack(document, scene, composition, orders, library, army_town_hall=army_town_hall,
                                     equipment_town_hall=army_town_hall or village["village"]["town_hall_level"])
        duration = BATTLE_SECONDS
    else:
        units = read_army(composition)
        deployments, duration = plan_deployments(scene, units, orders)
    level = document["level"]
    level["buildings"] = []
    level["traps"] = []
    level["heroFlags"] = []
    defense = defense or {}
    placed = {}
    visual_objects = {item["id"]: item for item in scene["objects"]}
    town_halls = []
    hall = None
    banners = []
    for item in village["village"]["layout"]["objects"]:
        source = item["data"]
        settings = defense.get(item["record_index"])
        if source["global_id"] == HERO_FLAG:
            row = {"data": HERO_FLAG, "id": 507_000_000 + item["record_index"],
                   "lvl": 0, "x": item["x"], "y": item["y"], "s": 0}
            banners.append((row, settings[1] if settings else None))
            continue
        if source["global_id"] in LEGACY_HOME_HERO_ALTARS:
            continue
        collection = {"buildings": "buildings", "traps": "traps"}.get(source["table"])
        has_orientation = item.get("orientation") is not None and source["global_id"] not in ROTATING
        if not collection or item.get("level_index") is None or has_orientation or item.get("state", {}).keys() - REPLAY_STATE:
            raise MessageError("unsupported_placement", name=source["name"])
        x, y = item["x"], item["y"]
        visible = visual_objects[item["record_index"]]
        if not (0 <= x < x + (visible["width"] or 1) <= 50 and 0 <= y < y + (visible["height"] or 1) <= 50):
            raise MessageError("placement_outside_engine")
        # Native objects use separate namespaces. Keep a direct link to the scene
        # placement regardless of iteration order inside the game.
        identity = (500_000_000 if collection == "buildings" else 503_000_000) + item["record_index"]
        row = {"data": source["global_id"], "id": identity, "lvl": item["level_index"], "x": x, "y": y}
        if row["data"] == HERO_HALL:
            hall = row
        if settings is not None:
            apply_placement_settings(row, document, settings)
        if quick_fire(item):
            row["attack_mode"] = True
        if "supercharge" in visible:
            row["m_currentMiniLevel"] = visible["supercharge"] - 1
        level[collection].append(row)
        if collection == "buildings":
            placed[identity] = (item["record_index"], row["data"], row["lvl"])
        if row["data"] == 1_000_001:
            town_halls.append(row["lvl"])
    if len(town_halls) != 1:
        raise MessageError("requires_one_town_hall")

    apply_defending_heroes(document, hall, banners)
    document["defender"]["town_hall_lvl"] = town_halls[0]
    if town_halls[0] == 18:
        apply_town_hall_troop(document, next(item for item in village["village"]["layout"]["objects"] if item["data"]["global_id"] == TOWN_HALL))
    for side in ("defender", "attacker"):
        if units_given := document[side].get("alliance_units"):
            document[side]["alliance_units"] = castle_rows(units_given)
    if not advanced_army and live_orders is None:
        document["attacker"]["units"] = [{"id": source, "cnt": count} for source, (_, count) in units.items()]
        document["attacker"]["unit_upgrades"] = [{"id": source, "cnt": level - 1} for source, (level, _) in units.items()]
        document["cmd"] = [
            {"ct": PLACE_ATTACKER, "c": {"base": {"t": event["tick"]}, "d": event["sourceId"],
                                        "x": int(event["x"] * TILE_UNITS), "y": int(event["y"] * TILE_UNITS), "a": False, "s": 0}}
            for event in deployments
        ]
    document["end_tick"] = tick_at_second(duration)
    ticks = [tick_at_second(second) for second in range(duration + 1)]
    return document, deployments, ticks, placed


def checked_score(native, order_count, end_tick):
    if native.get("status") != 0:
        raise ReplayUnavailable("result_missing")
    if native["finalTick"] != end_tick or native["commandCount"] != order_count:
        raise ReplayUnavailable("result_duration_mismatch")
    return {key: native[key] for key in ("stars", "destruction", "finalTick",
                                         "scoreFinalized", "contextFinished", "simulationMicroseconds")}


def full_snapshots(native, ticks, placed):
    snapshots = native.get("frames", [])
    if [frame["tick"] for frame in snapshots] != ticks:
        raise ReplayUnavailable("result_frames_missing")
    for frame in snapshots:
        if len(frame["buildings"]) != len(placed) or {row["id"] for row in frame["buildings"]} != placed.keys():
            raise ReplayUnavailable("result_buildings_mismatch")
        health = []
        for row in frame["buildings"]:
            placement, data_id, level_index = placed[row["id"]]
            if (data_id, level_index) != (row["dataId"], row["levelIndex"]):
                raise ReplayUnavailable("result_levels_mismatch")
            if row["hp"] is not None:
                health.append([placement, row["hp"], row["maxHp"]])
        yield frame["tick"], health


def sync_result(native, deployments, ticks, placed, end_tick):
    score = checked_score(native, len(deployments), end_tick)
    return {
        "tickMs": TICK_MS,
        "deployments": deployments,
        "frames": [{"tick": tick, "health": health} for tick, health in full_snapshots(native, ticks, placed)],
        "result": score,
    }
