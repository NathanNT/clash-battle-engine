"""Replay observations. Never infer a kill from an opposing unit or a summoned copy."""
from collections import Counter
from math import hypot

from attack_plan import CAST_SPELL, HERO_ABILITY, PLACE_ATTACKER, PLACE_HERO, TILE_UNITS, TICK_MS

REVIVE = 26_000_098
SECOND = 1000 / TICK_MS


def tick(order):
    payload = order["c"]
    return payload.get("base", payload)["t"]


def distance(a, b):
    return hypot(a[0] - b[0], a[1] - b[1]) / TILE_UNITS


def analyse(document, observations, *, remaining_health=None):
    commands = document["cmd"]
    troops = {entry["id"] for entry in document["attacker"].get("units", [])}
    drops = [(i, cmd) for i, cmd in enumerate(commands) if cmd["ct"] == PLACE_HERO or
             (cmd["ct"] == PLACE_ATTACKER and cmd["c"]["d"] in troops and not cmd["c"].get("a"))]
    heroes = {cmd["c"]["d"]: i for i, cmd in drops if cmd["ct"] == PLACE_HERO}
    planned = Counter(cmd["c"]["d"] for _, cmd in drops if cmd["ct"] == PLACE_ATTACKER)
    main = planned.most_common(1)[0][0] if planned else None
    signals, changes, counts = [], [], []
    visuals = dict(observations.get("actorVisualFrames", []))
    teams, tracked, seen, living = {}, {}, set(), {}
    next_drop, pending = 0, []
    peak = None
    samples = observations.get("actorFrames", []) if visuals else []
    # Match each deployment to a single newly seen actor, never to a later clone.
    for t, rows in samples:
        teams.update((row[0], row[1]) for row in visuals.get(t, []))
        allies = {r[0]: r for r in rows if teams.get(r[0]) == 0 and len(r) >= 6 and r[4] > 0}
        while next_drop < len(drops) and tick(drops[next_drop][1]) <= t:
            pending.append(drops[next_drop])
            next_drop += 1
        fresh = allies.keys() - seen
        waiting = []
        for i, cmd in pending:
            if t - tick(cmd) > SECOND:
                continue
            c = cmd["c"]
            at = c["x"], c["y"]
            candidates = [(distance(at, allies[u][2:4]), u) for u in fresh if allies[u][1] == c["d"]]
            if not candidates or min(candidates)[0] > 2.5:
                waiting.append((i, cmd))
                continue
            _, u = min(candidates)
            tracked[u] = (i, cmd["ct"] == PLACE_HERO)
            fresh.remove(u)
        pending = waiting
        seen.update(allies)
        current = {u: allies[u] for u in tracked.keys() & allies.keys()}
        for u in sorted(living.keys() ^ current.keys()):
            i, hero = tracked[u]
            if not hero:
                continue
            row = current.get(u) or living[u]
            changes.append(dict(tick=t, hero=row[1], alive=u in current, index=i,
                                x=row[2] // TILE_UNITS, y=row[3] // TILE_UNITS))
        living = current
        units = [r for u, r in current.items() if not tracked[u][1]]
        count = [len(units), sum(1 for _, hero in tracked.values() if not hero)]
        if not counts or count != counts[-1][1:]:
            counts.append([t, *count])
        # Most numerous deployed group, measured together at ONE instant, not
        # the sum of individual peak distances attained at unrelated times.
        group = [r for r in units if r[1] == main]
        if len(group) >= max(3, planned[main] / 2):
            core = sum(distance(r[2:4], (25*TILE_UNITS, 25*TILE_UNITS)) <= 10 for r in group)
            span = max(distance(a[2:4], b[2:4]) for a in group for b in group) if len(group) < 40 else None
            if peak is None or core > peak["core"] or (core == peak["core"] and len(group) > peak["alive"]):
                peak = dict(tick=t, core=core, alive=len(group), total=planned[main], source=main,
                            span=round(span, 1) if span is not None else None)

    if remaining_health is not None:
        # Optional offline measurement keyed by deployment index. Never include
        # opponents, untracked summons or copies in the original army's HP.
        for u, (i, _) in tracked.items():
            row = living.get(u)
            remaining_health[i] = min(1.0, row[4] / row[5]) if row and row[5] > 0 else 0.0

    last_cast, activated = {}, {}
    for i, cmd in enumerate(commands):
        t, c = tick(cmd), cmd["c"]
        if cmd["ct"] == HERO_ABILITY:
            activated.setdefault(c["d"], t)
        if cmd["ct"] != CAST_SPELL:
            continue
        source = c["d"]
        prev = last_cast.get(source)
        last_cast[source] = (t, c)
        if prev and t - prev[0] < SECOND and distance((prev[1]["x"], prev[1]["y"]), (c["x"], c["y"])) <= 1:
            signals.append(dict(kind="overlap", tick=t, index=i, gap=t-prev[0], revive=source == REVIVE))
        elif source == REVIVE and samples:
            # Positive evidence required. A missing sample or an unmatched hero
            # is not evidence that the player had no valid target.
            deployed = {h for h, n in heroes.items() if tick(commands[n]) <= t}
            states = {e["hero"]: e["alive"] for e in changes if e["tick"] <= t}
            if all(states.get(h) for h in deployed) and not any(
                    not e["alive"] and t < e["tick"] <= t + SECOND for e in changes):
                signals.append(dict(kind="early", tick=t, index=i))
    fallen = [e for e in changes if not e["alive"]]
    for h in heroes:
        if loss := next((e for e in fallen if e["hero"] == h and e["tick"] < activated.get(h, float("inf"))), None):
            signals.append(dict(kind="ability", tick=loss["tick"], index=heroes[h]))
    return dict(signals=sorted(signals, key=lambda e: e["tick"]), counts=counts, peak=peak,
                heroes=changes, coverage=any(len(r) >= 6 for _,rows in samples for r in rows),
                total=sum(planned.values()))
