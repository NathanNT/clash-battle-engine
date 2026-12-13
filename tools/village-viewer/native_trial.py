"""Translate authored non-Home battles into offline 19.32.4 engine replays.

A window is a deterministic replay from tick zero, sampled only over the requested
interval. Adding an order invalidates the future, never the displayed history.
The browser sends editor IDs and orders, never a native replay or command code.
"""
from functools import lru_cache
import json
import math

from clash_sim import SimulationError
from battle_catalogue import trial_projectiles

projectile_hints = lru_cache(maxsize=2)(trial_projectiles)


def require(test):
    if not test:
        raise ValueError("Invalid district or Builder Base battle")


def integer(number, low, high):
    require(type(number) is int and low <= number <= high)
    return number


def native_tick(t):
    # The display clock advances by 50 ms, the engine by 16 ms.
    return t * 50 // 16


@lru_cache(maxsize=2)
def registry(database):
    """Keep disabled rows in native table order. Builder data carries GlobalIDs."""
    buildings, units, actors, districts = {}, {}, {}, {}
    for table, base in (("capital_districts", 70), ("capital_buildings", 63), ("capital_traps", 67),
                        ("capital_troops", 76), ("capital_spells", 77), ("buildings", 1),
                        ("traps", 12), ("troops", 4), ("heroes", 28)):
        rows = sorted((json.loads(p.read_bytes()) for p in (database / table).glob("*.json")
                       if not p.name.startswith("_")), key=lambda a: a["identity"]["record_start_csv_row"])
        for index, row in enumerate(rows):
            name = row["identity"]["name"]
            capital = table.startswith("capital_")
            if not capital and not name.startswith("BB "):
                continue
            kind = "capital" if capital else "builder"
            data = row["identity"]["global_id"] or base * 1_000_000 + index
            if base == 70:
                districts[name] = data
            elif base in (1, 12, 63, 67):
                buildings[kind, name.removeprefix("BB ")] = data
            else:
                marker = {76:"TroopLevel", 77:"Level"}.get(base, "VisualLevel")
                levels = {r["explicit_level_markers"].get(marker, i + 1): i for i, r in enumerate(row["rows"])}
                key = kind + ":" + name
                units[key] = (data, levels, "heroes" if base == 28 else "spells" if base == 77 else "units")
                actors[data] = key
    return buildings, units, actors, districts


def layout(request, catalogue, database):
    kind = request.get("kind")
    require(kind in ("capital", "builder"))
    builder = kind == "builder"
    objects, _, _, districts = registry(database)
    board = request.get("board")
    require(isinstance(board, dict) and isinstance(board.get("id"), str))
    name = board["id"]
    require(name in (("builder", "outpost") if builder else districts))
    size = 34 if builder and request.get("extended") is True else 28 if builder else 50
    margin = (40 - size) // 2 if builder else 0
    hall = ({"builder":"Builder Hall", "outpost":"OTTOs Outpost"}[name] if builder else
            "Capital Hall" if districts[name] == 70_000_000 else "District Hall")
    items = board.get("items")
    require(isinstance(items, list) and 0 < len(items) <= size * size)
    palette = catalogue["modes"][kind]
    occupied, placed, structures, traps = set(), {}, [], []
    halls = 0

    def position(item, definition):
        x = integer(item.get("x"), 0, size - definition["w"])
        y = integer(item.get("y"), 0, size - definition["h"])
        return x, y

    for index, item in enumerate(items):
        require(isinstance(item, dict) and isinstance(item.get("key"), str))
        key = item["key"]
        require(key in palette and (kind, key) in objects)
        definition = palette[key]
        if definition["group"] == "hall":
            require(key == hall)
            halls += 1
        x, y = position(item, definition)
        cells = {(i, j) for i in range(x, x + definition["w"]) for j in range(y, y + definition["h"])}
        require(occupied.isdisjoint(cells))
        occupied.update(cells)
        trap = definition["group"] == "trap"
        level = integer(item.get("level"), 1, len(definition["hp"])) - 1
        identity = (503_000_000 if trap else 500_000_000) + index
        native = dict(id=identity, data=objects[kind, key], x=x+margin, y=y+margin, lvl=level)
        if "mode" in item:
            mode = item["mode"]
            choices = definition.get("modes", [])
            require(mode in choices)
            if len(choices) == 4:
                native["aim_angle"] = choices.index(mode) * 90
            elif trap:
                native["air_mode"] = mode == "air"
            else:
                native["mode"] = choices.index(mode)
        if trap:
            traps.append(native)
        else:
            structures.append(native)
            placed[identity] = (index, native["data"], level)
    require(halls == 1)
    if builder:
        return dict(buildings=[], buildings2=structures, traps2=traps, direct2=True), placed, size, margin
    obstacles = board.get("obstacles", [])
    require(isinstance(obstacles, list) and len(obstacles) <= 2500)
    terrain = []
    for i, obj in enumerate(obstacles):
        require(isinstance(obj, dict))
        key = integer(obj.get("type"), 0, 999)
        require(key in catalogue["terrainArt"])
        x, y = position(obj, catalogue["terrainArt"][key])
        terrain.append(dict(id=504_000_000+i, data=65_000_000+key, x=x, y=y))
    return dict(buildings=structures, buildings2=[], traps=traps, obstacles=terrain,
                capitalRaid=True, capital_district=districts[name]), placed, size, margin


def compile_orders(request, library, database, size, margin, end):
    kind = request["kind"]
    _, units, _, _ = registry(database)
    army, orders = request.get("army"), request.get("orders")
    require(isinstance(army, list) and 0 < len(army) <= 48 and isinstance(orders, list) and len(orders) <= 400)
    avatar = dict(units=[], unit_upgrades=[], bb_slots=[], hero_upgrade=[], hero_states=[],
                  spells=[], spell_upgrades=[])
    inventory, slots, commands = {}, {}, []
    for entry in army:
        require(isinstance(entry, dict) and isinstance(entry.get("type"), str))
        key = entry["type"]
        require(key in units and key not in inventory)
        data, levels, group = units[key]
        require(key in library[group])
        level = integer(entry.get("level"), 1, 100)
        require(level in levels and level in library[group][key]["levels"])
        count = integer(entry.get("count"), 0, 1 if group == "heroes" else 200)
        inventory[key] = count
        if not count:
            continue
        if group == "heroes":
            avatar["hero_upgrade"].append(dict(id=data, cnt=levels[level]))
            avatar["hero_states"].append(dict(id=data, cnt=2))
        elif group == "spells":
            avatar["spells"].append(dict(id=data, cnt=count))
            avatar["spell_upgrades"].append(dict(id=data, cnt=levels[level]))
        else:
            avatar["unit_upgrades"].append(dict(id=data, cnt=levels[level]))
            if kind == "builder":
                require(len(slots) < 12)
                slots[key] = 47_000_001 + len(slots)
                avatar["bb_slots"].append(dict(slot=slots[key], unit=data, count=count, total=count, stage=0))
            else:
                avatar["units"].append(dict(id=data, cnt=count))
    # A lingering siege spell is a new native zone on the next raid, with no
    # charge taken from the new attacker's inventory.
    carry = request.get("carry", [])
    require(isinstance(carry, list) and len(carry) <= 48)
    for spell in carry:
        require(kind == "capital" and isinstance(spell, dict))
        key = spell.get("type")
        require(isinstance(key, str) and key in library["spells"])
        data, levels, _ = units[key]
        level = integer(spell.get("level"), 1, 100)
        require(level in levels and library["spells"][key]["stats"][level].get("waves", 0) > 0)
        stock = next((s for s in avatar["spells"] if s["id"] == data), None)
        if stock:
            stock["cnt"] += 1
        else:
            avatar["spells"].append(dict(id=data, cnt=1))
            avatar["spell_upgrades"].append(dict(id=data, cnt=levels[level]))
        x, y = (integer(spell.get(axis), 0, size-1) for axis in ("x", "y"))
        commands.append(dict(ct=0x1D47, c=dict(base=dict(t=0), d=data, x=x*512+256, y=y*512+256)))
    hero, last, deployed = None, 0, set()
    for order in orders:
        require(isinstance(order, dict))
        last = integer(order.get("at"), last, 3599)
        if last > end:
            continue
        payload = dict(base=dict(t=native_tick(last)))
        if order.get("power") == "unit":
            key = order.get("card")
            require(kind == "builder" and isinstance(key, str) and key in deployed)
            # The engine triggers every active member of this troop type.
            payload = dict(t=native_tick(last), d=units[key][0])
            code = 7855
        elif order.get("power") == "hero":
            require(hero is not None)
            payload["d"] = hero
            code = 0x1B94
        else:
            key = order.get("type")
            require(isinstance(key, str) and inventory.get(key, 0) > 0)
            inventory[key] -= 1
            data, _, group = units[key]
            for axis in ("x", "y"):
                payload[axis] = (integer(order.get(axis), 0, size-1) + margin) * 512 + 256
            if group == "heroes":
                require(hero is None)
                hero = data
                code = 0x1E33
                payload["d"] = data
            elif group == "spells":
                code = 0x1D47
                payload["d"] = data
            elif kind == "builder":
                code = 7417
                payload["s"] = slots[key]
                deployed.add(key)
            else:
                code = 7962
                payload.update(d=data, a=False, s=0)
        commands.append(dict(ct=code, c=payload))
    # libg consumes one order per native tick. In particular three orders
    # timestamped zero consume three cards but only spawn the first one.
    # Preserve insertion order across carries, planned drops and powers.
    previous = -1
    for command in commands:
        body = command["c"]
        clock = body.get("base", body)
        previous = clock["t"] = max(previous + 1, clock["t"])
    return avatar, commands


def resume_district(doc, request, placed, catalogue):
    remaining = request.get("remaining")
    if remaining is None:
        return []
    items = request["board"]["items"]
    require(request["kind"] == "capital" and isinstance(remaining, list) and len(remaining) == len(items))
    health, destroyed = [], []
    for building in doc["level"]["buildings"]:
        identity = building["id"]
        i, _, level = placed[identity]
        maximum = catalogue["modes"]["capital"][items[i]["key"]]["hp"][level]
        hp = remaining[i]
        require(type(hp) in (float, int) and 0 <= hp <= maximum and math.isfinite(hp))
        if not hp:
            destroyed.append(i)
            del placed[identity]
        elif hp < maximum:
            health.append(dict(id=identity, hp=round(100*hp)))
    require(placed)
    doc["level"]["buildings"] = [b for b in doc["level"]["buildings"] if b["id"] in placed]
    doc["level"]["traps"] = [b for b in doc["level"]["traps"] if remaining[b["id"]-503_000_000]]
    doc["districtHealth"] = health
    return destroyed


def outpost_survivors(doc, request, catalogue, library, database):
    survivors = request.get("survivors", [])
    require(isinstance(survivors, list) and len(survivors) <= 400)
    if not survivors:
        return
    require(request["kind"] == "builder" and request["board"]["id"] == "outpost")
    huts = [i["level"] for i in request["board"]["items"] if i["key"] == "Healing Hut"]
    recovery = catalogue["modes"]["builder"]["Healing Hut"]["recovery"][max(huts)-1] if huts else 0
    levels = {i["type"]:i["level"] for i in request["army"]}
    pending = {}
    for row in survivors:
        require(isinstance(row, dict))
        key = row.get("type")
        require(isinstance(key, str) and key in levels and key in library["units"])
        maximum = library["units"][key]["members"][0]["stats"][levels[key]]["hp"] * 100
        hp = integer(row.get("hp"), 1, maximum)
        pending.setdefault(key, []).append(min(maximum, hp + maximum * recovery // 100))
    result = []
    for command, order in zip(doc["cmd"], request["orders"]):
        key = order.get("type")
        if command["ct"] == 7417 and pending.get(key):
            result.append(dict(tick=command["c"]["base"]["t"], data=registry(database)[1][key][0],
                               hp=pending[key].pop(0)))
    doc["outpostSurvivors"] = result


@lru_cache(maxsize=2)
def globals_for(template):
    return json.loads(template.read_bytes())["globals"]


def firing_timeline(result, kind, start, margin):
    """Keep the native 32 ms stream. A pulse can fit between two actor frames."""
    offset = margin * 512
    hints = projectile_hints(kind)
    used, timeline = {}, []
    links = dict(result["beamFrames"])
    first = start - start % 2
    for tick, rows in result["projectileFrames"]:
        if tick < first or not (rows or links.get(tick)):
            continue
        shots = []
        for identity, data, x, y in rows:
            shots.append([identity, data, x - offset, y - offset])
            if data in hints:
                used[data] = hints[data]
        beams = [[source, target, x-offset, y-offset, sx-offset, sy-offset, data]
                 for source, target, x, y, sx, sy, data in links.get(tick, ())]
        timeline.append([tick, shots, beams])
    return dict(first=first, samples=timeline, hints=used)


def simulate(pool, request, catalogue, library, database, template):
    require(isinstance(request, dict))
    start = integer(request.get("from"), 0, 3599)
    end = integer(request.get("until"), start + 1, min(3600, start + 480))
    level, placed, size, margin = layout(request, catalogue, database)
    avatar, commands = compile_orders(request, library[request["kind"]], database, size, margin, end)
    doc = dict(level=level, defender={}, attacker=avatar, globals=globals_for(template),
               calendar=dict(events=[]), timestamp=1284, end_tick=native_tick(end), cmd=commands)
    destroyed = resume_district(doc, request, placed, catalogue)
    outpost_survivors(doc, request, catalogue, library[request["kind"]], database)
    # Sampling the display frame on either side of each order lets us distinguish
    # a rejected placement from an accepted command, even for simultaneous drops.
    times = list(range(start, end, 3)) + [end]
    samples = {native_tick(t) for t in times}
    deployments = []
    carried = len(request.get("carry", []))
    for i, order in enumerate(request["orders"]):
        at = order["at"]
        if at > end or order.get("power"):
            continue
        key = order["type"]
        groups = library[request["kind"]]
        if key in groups["spells"]:
            continue
        member = groups["units"].get(key, {}).get("members")
        when = commands[carried+i]["c"]["base"]["t"]
        if native_tick(start) <= when < native_tick(end):
            deployments.append((i, when, member[0]["actor"] if member else key))
            samples.update((when, when+1))
    ticks = sorted(samples)
    require(len(ticks) <= pool.visual_samples)
    result = pool.run(doc, ticks, actor_ticks=ticks, actor_health=True, actor_visuals=True,
                      spells=True, projectiles=True, defenses=True)
    if result["finalTick"] != ticks[-1] or result["commandCount"] != len(commands):
        raise SimulationError("Incomplete native battle")
    frames, previous, names = [], {}, {}
    actors = registry(database)[2]
    by_tick = dict(result["actorFrames"])
    visuals = dict(result["actorVisualFrames"])
    projectiles = dict(result["projectileFrames"])
    zones = iter(result["spellFrames"])
    change, active = next(zones, None), []
    defenses = iter(result["defenseFrames"])
    defense, spent, frozen = next(defenses, None), set(), []
    observed = {native_tick(t):t for t in times}
    for tick, frame in zip(ticks, result["frames"], strict=True):
        if frame["tick"] != tick or tick not in by_tick:
            raise SimulationError("Missing native frame")
        if tick not in observed:
            continue
        t = observed[tick]
        delta = [] if frames else [[i, 0] for i in destroyed]
        for b in frame["buildings"]:
            found = placed.get(b["id"])
            if not found or found[1:] != (b["dataId"], b["levelIndex"]):
                raise SimulationError("Native building does not match the editor")
            index = found[0]
            if previous.get(index) != b["hp"]:
                delta.append([index, b["hp"]])
                previous[index] = b["hp"]
        if not frames and len(previous) != len(placed):
            raise SimulationError("Incomplete board at native load")
        states = {a[0]: a for a in visuals.get(tick, [])}
        while defense and defense[0] <= tick:
            frozen = []
            for identity, iced, triggered, *_ in defense[1]:
                if iced and identity in placed:
                    frozen.append(placed[identity][0])
                index = identity - 503_000_000
                if triggered and index not in spent and 0 <= index < len(request["board"]["items"]):
                    delta.append([index, 0])
                    spent.add(index)
            defense = next(defenses, None)
        units = []
        for id_, data, x, y, hp, maximum in by_tick[tick]:
            names[data] = actors.get(data, "")
            state = states.get(id_)
            units.append([id_, data, x/512-margin, y/512-margin, hp/100, maximum/100,
                          state[5] if state else -1, state[1] if state else -1,
                          state[2] if state else -1, state[6] if state else -1])
        shots = [[obj, x/512-margin, y/512-margin] for obj, _, x, y in projectiles.get(tick - tick % 2, [])]
        while change and change[0] <= tick:
            active = change[1]
            change = next(zones, None)
        spells = [[actors.get(data), x/512-margin, y/512-margin, radius/512]
                  for _, data, x, y, radius, *_ in active]
        frames.append([t, delta, units, shots, spells, frozen])
    percent, stars = result["destruction"], result["stars"]
    if destroyed:
        # The engine scores this wave on its remaining board. Report cumulative
        # destruction across waves using the original set of scored buildings.
        groups = [catalogue["modes"]["capital"][i["key"]]["group"] for i in request["board"]["items"]]
        scored = [i for i, g in enumerate(groups) if g not in ("trap", "wall")]
        down = sum(not previous.get(i) for i in scored)
        percent = 100 if down == len(scored) else min(99, math.ceil(100 * down / len(scored)))
        stars = int(not previous.get(groups.index("hall"))) + int(percent >= 50) + int(percent == 100)
    rejected, deployed = [], {}
    for i, at, actor in deployments:
        old = {a[0] for a in by_tick[at]}
        allied = {a[0] for a in visuals[at+1] if a[1] == 0}
        spawned = [a[0] for a in by_tick[at+1]
                   if a[0] in allied and a[0] not in old and actors.get(a[1]) == actor]
        if not spawned:
            rejected.append(i)
        for identity in spawned:
            deployed[identity] = i
    return dict(engine="libg", frames=frames, actors=names, nativeTick=result["finalTick"], rejected=rejected,
                deployed=deployed,
                fire=firing_timeline(result, request["kind"], native_tick(start), margin),
                score=dict(stars=stars, percent=percent,
                           finalized=result["scoreFinalized"]))
