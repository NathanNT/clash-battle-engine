"""Bring a layout drawn before the Hero Hall or the Crafting Station up to the pinned game version.

A shared layout keeps the buildings of its time. The engine drops the old hero altars, so such a village fights without
any defending hero. ``playable(jcl, town_hall)`` adds what its owner would have today:

- each hero altar (3 x 3) becomes a hero banner (2 x 2) for the same hero, and a Hero Hall (4 x 4) is placed;
- a Crafting Station (3 x 3) is placed from Town Hall 17.

New buildings take the free place nearest the center. A few traps may move by some tiles. A layout that already has these
buildings, or has no room for them, is returned unchanged. The places are our choice, not something read in the layout.
"""

import json
from functools import lru_cache
from math import hypot

from jcl_layout import DATABASE_19, RUNTIME_ALIASES_19, _definition


# Altars of the Barbarian King, Archer Queen, Grand Warden and Royal Champion, and the hero each one holds.
ALTARS = {1_000_022: 28_000_000, 1_000_025: 28_000_001, 1_000_030: 28_000_002, 1_000_066: 28_000_004}
HERO_HALL, HERO_FLAG, CRAFTING_STATION = 1_000_071, 94_000_000, 1_000_097
STATION_TOWN_HALL = 17
LOW, HIGH = 3, 47                      # the engine silently drops a building outside tiles 3 to 46
BLANK = {"level": None, "orientation": None, "wire_fields": {}}


@lru_cache(maxsize=None)
def _entity(table, source, name):
    manifest = json.loads((DATABASE_19 / "manifest.json").read_text(encoding="utf-8"))
    aliases = json.loads(RUNTIME_ALIASES_19.read_text(encoding="utf-8"))["aliases"]
    alias = next((row for row in aliases if row["runtime_global_id"] == source), None)
    return _definition(table, source, name, DATABASE_19, manifest, alias)


def _cells(x, y, width, height=None):
    return {(x + i, y + j) for i in range(width) for j in range(height or width)}


def _footprints(jcl):
    """[(GlobalID, x, y, width, height)] of the placed objects."""
    sizes = {}
    for key, definition in jcl["definitions"].items():
        first = definition["entity"]["rows"][0]["raw_fields"]
        sizes[key] = int(first.get("Width") or 1), int(first.get("Height") or 1)
    return [(row["data"]["global_id"], row["x"], row["y"], *sizes[row["definition_key"]]) for row in jcl["layout"]["objects"]]


def _is_trap(source):
    return source // 1_000_000 == 12


def _place(objects, size, movable=()):
    """The free square nearest the center: (x, y), or None. Moving an object of ``movable`` costs 1, moving a trap 0.5."""
    movable = set(movable)
    traps = {i for i, row in enumerate(objects) if _is_trap(row[0])}
    fixed = set().union(*(_cells(*row[1:]) for i, row in enumerate(objects) if i not in movable | traps))
    owner = {cell: i for i in traps for cell in _cells(*objects[i][1:])}
    altar = {cell: i for i in movable for cell in _cells(*objects[i][1:])}
    center = [sum(row[axis] for row in objects) / len(objects) for axis in (1, 2)]
    best = None
    for x in range(LOW, HIGH - size + 1):
        for y in range(LOW, HIGH - size + 1):
            window = _cells(x, y, size)
            if window & fixed:
                continue
            cost = (len({altar[cell] for cell in window if cell in altar}) + .5 * len({owner[cell] for cell in window if cell in owner}),
                    hypot(x + size / 2 - center[0], y + size / 2 - center[1]), x, y)
            best = min(best or cost, cost)
    return best and best[2:]


def _nearest(x, y, width, height, taken):
    spots = [(a, b) for a in range(LOW, HIGH - width + 1) for b in range(LOW, HIGH - height + 1) if not _cells(a, b, width, height) & taken]
    return min(spots, key=lambda spot: (hypot(spot[0] - x, spot[1] - y), spot), default=None)


def _move_traps(objects, new, taken):
    """{index: place} of the traps standing on ``new``, or None without room."""
    traps, places = [i for i, row in enumerate(objects) if _is_trap(row[0])], {}
    for i in traps:
        if not (own := _cells(*objects[i][1:])) & taken:
            taken |= own
    for i in traps:
        _, x, y, width, height = objects[i]
        if _cells(x, y, width, height) & new:
            spot = _nearest(x, y, width, height, taken)
            if spot is None:
                return None
            places[i] = spot
            taken |= _cells(*spot, width, height)
    return places


def _with(jcl, objects, added):
    result = {key: value for key, value in jcl.items() if key != "source_resolution"}
    result["definitions"] = {**jcl["definitions"], **added}
    result["layout"] = {**jcl["layout"], "objects": objects}
    return result


def _moved(row, place):
    return {**row, "x": place[0], "y": place[1], "wire_fields": {}, "state": dict(row.get("state") or {})}


def _building(name, source, place, index):
    return {**BLANK, "kind": "building", "data": {"table": "buildings", "name": name, "global_id": source}, "x": place[0], "y": place[1],
            "state": {}, "record_index": index, "definition_key": f"buildings:{source}"}


def with_hero_hall(jcl):
    rows, objects = jcl["layout"]["objects"], _footprints(jcl)
    altars = [i for i, row in enumerate(objects) if row[0] in ALTARS]
    if not altars or any(row[0] == HERO_HALL for row in objects):
        return jcl
    hall = _place(objects, 4, altars)
    if hall is None:
        return jcl
    taken = set().union(*(_cells(*row[1:]) for i, row in enumerate(objects) if i not in altars and not _is_trap(row[0]))) | _cells(*hall, 4)
    banners = {}
    for i in altars:
        spot = _nearest(*objects[i][1:3], 2, 2, taken)
        if spot is None:
            return jcl
        banners[i] = spot
        taken |= _cells(*spot, 2)
    places = _move_traps(objects, _cells(*hall, 4).union(*(_cells(*spot, 2) for spot in banners.values())), taken)
    if places is None:
        return jcl
    result = []
    for i, row in enumerate(rows):
        if i in banners:
            row = {**BLANK, "kind": "village_object", "data": {"table": "hero_flags", "name": "EmptyHeroFlag", "global_id": HERO_FLAG},
                   "x": banners[i][0], "y": banners[i][1], "state": {"m_defendingHero_0": ALTARS[row["data"]["global_id"]]},
                   "record_index": i, "definition_key": f"hero_flags:{HERO_FLAG}"}
        elif i in places:
            row = _moved(row, places[i])
        result.append(row)
    result.append(_building("Hero Hall", HERO_HALL, hall, len(rows)))
    return _with(jcl, result, {f"buildings:{HERO_HALL}": _entity("buildings", HERO_HALL, "Hero Hall"),
                               f"hero_flags:{HERO_FLAG}": _entity("hero_flags", HERO_FLAG, "EmptyHeroFlag")})


def with_crafting_station(jcl, town_hall):
    rows, objects = jcl["layout"]["objects"], _footprints(jcl)
    if town_hall < STATION_TOWN_HALL or any(row[0] == CRAFTING_STATION for row in objects):
        return jcl
    spot = _place(objects, 3)
    if spot is None:
        return jcl
    new = _cells(*spot, 3)
    taken = set().union(*(_cells(*row[1:]) for row in objects if not _is_trap(row[0]))) | new
    places = _move_traps(objects, new, taken)
    if places is None:
        return jcl
    result = [_moved(row, places[i]) if i in places else row for i, row in enumerate(rows)]
    result.append(_building("Crafting Station", CRAFTING_STATION, spot, len(rows)))
    return _with(jcl, result, {f"buildings:{CRAFTING_STATION}": _entity("buildings", CRAFTING_STATION, "Crafting Station")})


def playable(jcl, town_hall):
    """The layout with the buildings its owner would have today. Other game versions are left as they are: the engine plays only this one."""
    manifest = DATABASE_19 / "manifest.json"
    if not manifest.is_file():
        return jcl
    pinned = json.loads(manifest.read_text(encoding="utf-8"))["provenance"]
    if (jcl["provenance"].get("source_apk_sha256"), jcl["provenance"].get("source_content_version")) != (pinned["apk_sha256"], pinned["content_version"]):
        return jcl
    return with_crafting_station(with_hero_hall(jcl), town_hall)
