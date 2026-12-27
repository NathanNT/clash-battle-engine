"""Derive attacking army levels from the pinned upgrade tables."""

import csv
import json
import random
from copy import deepcopy
from functools import lru_cache

from armies import DATABASE, TROOPS, troop_entity
from localization import MessageError
from synthetic_village import random_upgrade_positions


METHODS = ("uniform", "random", "grouped")
BUILDINGS = {"Barracks": 1_000_006, "Dark Barracks": 1_000_026, "Laboratory": 1_000_007,
             "Spell Factory": 1_000_020, "Dark Spell Factory": 1_000_029, "Siege Workshop": 1_000_059,
             "Blacksmith": 1_000_070, "Hero Hall": 1_000_071, "Squad Barracks": 1_000_106}
PROGRESSION_FIELDS = {"spells": ("SpellForgeLevel", "LaboratoryLevel"),
                      "sieges": ("BarrackLevel", "LaboratoryLevel"),
                      "heroes": ("RequiredTownHallLevel", "RequiredHeroTavernLevel"),
                      "equipment": ("RequiredBlacksmithLevel", "RequiredCharacterLevel")}


@lru_cache(maxsize=1)
def super_troop_town_hall():
    # The launcher can prepare the database after importing this module.
    path, = (DATABASE / "globals").glob("min-th-level-for-super-licences-*.json")
    rows = json.loads(path.read_bytes())["rows"]
    return int(next(row["raw_fields"]["NumberValue"] for row in rows if row["raw_fields"].get("NumberValue")))


@lru_cache(maxsize=None)
def building_level(name, town_hall):
    path, = (DATABASE / "buildings").glob(f"{BUILDINGS[name]}-*.json")
    rows = json.loads(path.read_bytes())["rows"]
    return max((int(row["raw_fields"]["BuildingLevel"]) for row in rows
                if 0 < int(row["raw_fields"]["TownHallLevel"] or 0) <= town_hall), default=0)


def troop_rows(entity):
    return [(index, row["raw_fields"]) for index, row in enumerate(entity["rows"], 1)]


def laboratory_levels(rows, lab):
    requirement = 1
    available = []
    for index, row in rows:
        requirement = int(row["LaboratoryLevel"] or requirement)
        if requirement <= lab:
            available.append((index, int(row["VisualLevel"])))
    return available


@lru_cache(maxsize=1)
def super_troop_licences():
    path = DATABASE.parent / "decoded/logic/super_licences.csv.decoded"
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return {row["Replacement"]: (row["Original"], int(row["MinOriginalLevel"]))
                for row in csv.DictReader(stream) if row["MinOriginalLevel"].isdigit()}


@lru_cache(maxsize=1)
def troop_ids_by_name():
    sources = {}
    for path in TROOPS.glob("[0-9]*.json"):
        source = int(path.name.split("-", 1)[0])
        if entity := troop_entity(source):
            sources[entity["identity"]["name"]] = source
    return sources


@lru_cache(maxsize=None)
def squad_members(source):
    """The ordinary troops one Squad card puts on the field: ((identifier, how many), ...)."""
    name = troop_entity(source)["rows"][0]["raw_fields"]["Squad"]
    rows = (json.loads(path.read_bytes())["rows"][0]["raw_fields"] for path in sorted((DATABASE / "squads").glob("*.json"))
            if not path.name.startswith("_"))
    row = next(row for row in rows if row["Name"] == name)
    return tuple((troop_ids_by_name()[member], int(count))
                 for member, count in zip(row["Characters"].split(";"), row["Counts"].split(";"), strict=True))


@lru_cache(maxsize=None)
def available_levels(source, town_hall):
    entity = troop_entity(source)
    rows = troop_rows(entity)
    first = rows[0][1]
    if int(first["BarrackLevel"] or 0) > building_level(first["ProductionBuilding"], town_hall):
        return ()
    lab = building_level("Laboratory", town_hall)
    if first.get("EnabledBySuperLicence") != "TRUE":
        return tuple(laboratory_levels(rows, lab))
    if town_hall < super_troop_town_hall():
        return ()
    base_name, minimum = super_troop_licences()[entity["identity"]["name"]]
    base_levels = {level for _, level in available_levels(troop_ids_by_name()[base_name], town_hall)
                   if level >= minimum}
    return tuple((index, int(row["VisualLevel"])) for index, row in rows if int(row["VisualLevel"]) in base_levels)


def upgrade_budget(steps, percent):
    return (steps * percent + 50) // 100


def upgrade_positions(paths, method, percent, seed):
    if method == "uniform":
        return {source: upgrade_budget(len(path) - 1, percent) for source, path in paths.items()}
    budget = upgrade_budget(sum(len(path) - 1 for path in paths.values()), percent)
    rng = random.Random(seed)
    if method == "random":
        return random_upgrade_positions(paths, budget, rng)
    order = list(paths)
    rng.shuffle(order)
    positions = {}
    for source in order:
        positions[source] = min(len(paths[source]) - 1, budget)
        budget -= positions[source]
    return positions


def progression_settings(settings, default_town_hall, *, error):
    if not isinstance(settings, dict):
        raise MessageError(error)
    town_hall = settings.get("townHall", default_town_hall)
    method = settings.get("method")
    percent = settings.get("percent")
    seed = settings.get("seed", 0)
    if (type(town_hall) is not int or not 4 <= town_hall <= 19 or method not in METHODS
            or type(percent) is not int or not 0 <= percent <= 100
            or type(seed) is not int or not 0 <= seed < 2**53):
        raise MessageError(error)
    return town_hall, method, percent, seed


def town_hall_path(current, previous):
    start = previous[-1] if previous else current[0]
    return [level for level in current if level >= start]


def troop_paths(composition, town_hall):
    id_key, level_index = ("id", 1) if composition["format_version"] == 2 else ("source_id", 0)
    paths = {}
    for source in sorted(row[id_key] for row in composition["units"]):
        current = available_levels(source, town_hall)
        if not current:
            raise MessageError("troop_progression_locked", troop=troop_entity(source)["identity"]["name"],
                               level=town_hall)
        previous = available_levels(source, town_hall - 1)
        first = previous[-1][0] if previous else current[0][0]
        paths[source] = [row[level_index] for row in current if row[0] >= first]
    return paths


def apply_troop_progression(composition, settings, default_town_hall=None):
    """Return a combat-only copy of a validated v1 or v2 composition."""
    town_hall, method, percent, seed = progression_settings(settings, default_town_hall,
                                                           error="troop_progression_invalid")
    id_key = "id" if composition["format_version"] == 2 else "source_id"
    paths = troop_paths(composition, town_hall)
    positions = upgrade_positions(paths, method, percent, seed)
    return {**composition, "units": [{**row, "level": paths[row[id_key]][positions[row[id_key]]]}
                                     for row in composition["units"]]}


def available_kit_levels(group, item, town_hall, hero_level=1):
    if group == "heroes":
        limits = town_hall, building_level("Hero Hall", town_hall)
    elif group == "equipment":
        limits = building_level("Blacksmith", town_hall), hero_level
    else:
        limits = building_level(item["productionBuilding"], town_hall), building_level("Laboratory", town_hall)
    return [level for level in item["levels"] if all(required <= limit for required, limit in
            zip(item["progressionRequirements"][level], limits, strict=True))]


def default_equipment(hero, groups, town_hall=None):
    """The pair a hero comes with. Before the Blacksmith (Town Hall 8) nobody can change or upgrade it: the Barbarian King,
    there from Town Hall 4, always fights with his Barbarian Puppet and his Rage Vial at level 1."""
    smith = town_hall is None or building_level("Blacksmith", town_hall)
    return [{"id": identity, "level": 1} for identity in groups["heroes"][hero["id"]]["defaultEquipment"]
            if town_hall is None or not smith or 1 in available_kit_levels("equipment", groups["equipment"][identity],
                                                             town_hall, hero["level"])]


def apply_army_progression(composition, settings, library, default_town_hall=None):
    """Derive a validated army and return it with the selected attacking Town Hall."""
    town_hall, method, percent, seed = progression_settings(settings, default_town_hall,
                                                           error="army_progression_invalid")
    if composition["format_version"] != 2:
        return apply_troop_progression(composition, settings, town_hall), town_hall

    groups = library.groups
    troop_levels = troop_paths(composition, town_hall)
    paths = {("units", source): levels for source, levels in troop_levels.items()}
    army = deepcopy(composition)
    rows = {("units", row["id"]): row for row in army["units"]}
    _, capacity = library.garrison_limits(town_hall)

    def add(group, row, key, *, hero_level=1, previous_hero_level=1):
        item = groups[group][row["id"]]
        current = available_kit_levels(group, item, town_hall, hero_level)
        if not current:
            error = "army_progression_siege_locked" if group == "sieges" else "army_progression_locked"
            raise MessageError(error, unit=item["name"], level=town_hall)
        previous = available_kit_levels(group, item, town_hall - 1, previous_hero_level)
        paths[key] = town_hall_path(current, previous)
        rows[key] = row

    for group in ("spells", "heroes", "sieges"):
        for row in sorted(army[group], key=lambda unit: unit["id"]):
            add(group, row, (group, row["id"]))
    for hero in sorted(army["heroes"], key=lambda row: row["id"]):
        hero_min = paths["heroes", hero["id"]][0]
        previous_hero = available_kit_levels("heroes", groups["heroes"][hero["id"]], town_hall - 1)
        given = hero["equipment"]
        equipped = given or default_equipment({**hero, "level": hero_min}, groups, town_hall)
        hero["equipment"] = [item.copy() for item in equipped]
        if not given and not building_level("Blacksmith", town_hall):
            continue
        for item in sorted(hero["equipment"], key=lambda gear: gear["id"]):
            add("equipment", item, ("equipment", hero["id"], item["id"]), hero_level=hero_min,
                previous_hero_level=previous_hero[-1] if previous_hero else 0)
    for siege in army["sieges"]:
        if sum(groups["units"][unit["id"]]["space"] * unit["count"] for unit in siege.get("garrison", [])) > capacity:
            raise MessageError("editor_garrison_capacity", capacity=capacity)

    positions = upgrade_positions(paths, method, percent, seed)
    for key, row in rows.items():
        row["level"] = paths[key][positions[key]]
    return army, town_hall
