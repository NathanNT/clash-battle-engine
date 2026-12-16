"""Bounded local search for native replays. No weights, GPU or remote service."""
from math import hypot

from attack_plan import (BATTLE_SECONDS, CAST_SPELL, HERO_ABILITY, PLACE_ATTACKER, PLACE_HERO,
                         SIEGE_RELEASE, TILE_UNITS, deployable, native_order, tick_at_second)
from recorded_replay import recording_inventory, recording_orders
from studio_analysis import REVIVE, analyse, tick

END = tick_at_second(BATTLE_SECONDS)


def run_trace(pool, doc):
    capacity = getattr(pool, "visual_samples", 512)
    step = max(10, (END + capacity - 2) // (capacity - 1))
    return pool.run(doc, actor_ticks=[*range(0, END, step), END], actor_visuals=True, actor_health=True)


def state(doc, commands):
    return dict(doc, end_tick=END, cmd=sorted(commands, key=tick))


def score(result):
    return result["stars"], result["destruction"]


def trim_win(pool, doc, result):
    """First winning native tick, preserving even the last queued order."""
    if result["destruction"] != 100:
        return doc
    lo = tick(doc["cmd"][-1]) if doc["cmd"] else 0
    hi = doc["end_tick"]
    while lo < hi:
        mid = (lo + hi) // 2
        if pool.run(dict(doc, end_tick=mid))["destruction"] == 100:
            hi = mid
        else:
            lo = mid + 1
    return dict(doc, end_tick=lo)


def recast(order, event, delay):
    c = dict(order["c"], base={"t": event["tick"] + delay})
    for axis in ("x", "y"):
        c[axis] = max(0, min(49, event[axis])) * TILE_UNITS + TILE_UNITS // 2
    return {"ct": CAST_SPELL, "c": c}


def repair(pool, doc, *, after=-1, reserve=()):
    """Use observed falls and re-simulate after each change. Never edit the prefix."""
    full = state(doc, doc["cmd"])
    obs = run_trace(pool, full)
    report = analyse(full, obs)
    recycle = {s["index"] for s in report["signals"] if s["tick"] > after
               and (s["kind"] == "early" or s.get("revive"))}
    available = [full["cmd"][i] for i in sorted(recycle)] + list(reserve)
    best, high, trials = full, score(obs), 1
    if not available or high == (3, 100):
        return best, high, trials
    remaining = [c for i, c in enumerate(full["cmd"]) if i not in recycle]
    candidate = state(doc, remaining)
    if recycle:
        obs = run_trace(pool, candidate)
        trials += 1
        if score(obs) > high:
            best, high = candidate, score(obs)
    # A previous observed return is a useful target for the next cast. No hero,
    # location, tick, roster or layout is baked into this search.
    start = max([after] + [tick(c) for c in remaining if c["ct"] == CAST_SPELL and c["c"]["d"] == REVIVE])
    for order in available[:6]:
        if high == (3, 100):
            break
        history = analyse(candidate, obs)["heroes"]
        fallen, revived = {}, []
        for e in history:
            h = e["hero"]
            if e["alive"]:
                if h in fallen:
                    revived.append(h)
                    del fallen[h]
            else:
                fallen[h] = e
        choices = [e for e in fallen.values() if max(e["tick"], start) + 40 < END]
        if not choices:
            break
        target = min(choices, key=lambda e: (not revived or e["hero"] != revived[-1],
                                             e["tick"] < start, abs(e["tick"] - start)))
        cast = recast(order, target, max(40, start - target["tick"] + 40))
        start = tick(cast)
        candidate = state(doc, [*candidate["cmd"], cast])
        obs = run_trace(pool, candidate)
        trials += 1
        if score(obs) > high:
            best, high = candidate, score(obs)
    return best, high, trials


def cards(doc, groups):
    orders = recording_orders(doc, groups)
    inventory = recording_inventory(doc, orders, groups)
    for _, slot in inventory["spends"]:
        inventory["roster"][slot]["count"] -= 1
    available = [row for row in inventory["roster"] if row["count"] and
                 not (row["kind"] == "siege" and any(o["kind"] == "siege" for o in orders))]
    spent = {(o["kind"], o["sourceId"]) for o in orders}
    for o in orders:
        kind = {"hero": "hero_ability", "siege": "siege_release"}.get(o["kind"])
        if kind and (kind, o["sourceId"]) not in spent:
            available.append(dict(kind=kind, source_id=o["sourceId"], count=1, level=o["level"], since=o["tick"]))
    return available


def continue_attack(pool, doc, scene, library, cut):
    """Generate alternatives using only the prefix, its surviving army and unspent inventory."""
    base = state(doc, [c for c in doc["cmd"] if tick(c) <= cut])
    choices = cards(base, library.groups)
    if not choices or cut >= END - 1:
        return base, None, 0
    samples = run_trace(pool, base)
    by_team = dict(samples["actorVisualFrames"])
    t, actors = next((p for p in reversed(samples["actorFrames"]) if p[0] <= cut))
    allies = {r[0] for r in by_team[t] if r[1] == 0}
    live = [(r[2] / TILE_UNITS, r[3] / TILE_UNITS) for r in actors if r[0] in allies and r[4] > 0]
    drops = [(p["c"]["x"]/TILE_UNITS, p["c"]["y"]/TILE_UNITS) for p in base["cmd"]
             if p["ct"] in (PLACE_ATTACKER, PLACE_HERO)]
    def centre(points):
        return tuple(sum(axis) / len(points) for axis in zip(*points))
    focus = centre(live or drops or [(25, 0)])
    edge = sorted(((x, y) for x in range(50) for y in range(50) if min(x, y, 49-x, 49-y) <= 4
                   and deployable(scene, x, y)), key=lambda cell: hypot(cell[0]-focus[0], cell[1]-focus[1]))
    reserve = []
    best, high, trials = base, score(samples), 1
    for row in choices:
        if row["source_id"] == REVIVE:
            reserve.extend(native_order("spell", REVIVE, 0, row, library, 0, 0)[0] for _ in range(min(row["count"], 6)))
    for spread, cadence, spell_delay in ((2, 6, 370), (7, 10, 620), (14, 14, 830), (1, 4, 145)):
        commands = base["cmd"].copy()
        i = j = 0
        for row in choices:
            kind, source = row["kind"], row["source_id"]
            if source == REVIVE:
                continue
            for _ in range(min(row["count"], 512)):
                if len(commands) >= 1024:
                    break
                x = y = None
                if kind in ("hero_ability", "siege_release"):
                    at = cut + spell_delay + j * 70
                    j += 1
                elif kind == "spell":
                    at = cut + spell_delay + j * 155
                    # Lead the pack toward the centre as the battle progresses.
                    x, y = [int(a + (25-a) * min(.9, .14 + j*.12)) for a in focus]
                    j += 1
                elif edge:
                    x, y = edge[(i * 3) % min(len(edge), spread * 4)]
                    at = cut + 1 + i * cadence
                    i += 1
                else:
                    continue
                if at >= END:
                    continue
                cmd, _ = native_order(kind, source, at, row, library, x, y)
                commands.append(cmd)
                if kind in ("hero", "siege") and at + spell_delay < END and len(commands) < 1024:
                    action = "hero_ability" if kind == "hero" else "siege_release"
                    commands.append(native_order(action, source, at + spell_delay, row, library)[0])
                if kind == "siege":
                    break
        attempt = state(doc, commands)
        if attempt["cmd"] == base["cmd"]:
            break
        value = score(pool.run(attempt))
        trials += 1
        if value > high or (value == high and best is base):
            best, high = attempt, value
        if high == (3, 100):
            break
    if reserve and high != (3, 100):
        best, high, extra = repair(pool, best, after=cut, reserve=reserve[:1024-len(best["cmd"])])
        trials += extra
    return best, high, trials
