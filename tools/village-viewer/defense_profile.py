"""Per-layout defense choices for settings that OpenLayout leaves unspecified."""

import json
import os
import random
from functools import lru_cache
from hashlib import sha256

from armies import DATABASE, troop_entity
from composition_library import selection
from crafted_defenses import CRAFTING_STATION, checked_crafted_choice, crafted_catalogue, crafted_replay_fields
from localization import MessageError


TOWN_HALL = 1_000_001
LABORATORY = 1_000_007
CLAN_CASTLE = 1_000_014
X_BOW = 1_000_021
INFERNO_TOWER = 1_000_027
AIR_SWEEPER = 1_000_028
EAGLE_ARTILLERY = 1_000_031
SCATTERSHOT = 1_000_067
HERO_HALL = 1_000_071
SPELL_TOWER = 1_000_072
MULTI_GEAR_TOWER = 1_000_079
FIRESPITTER = 1_000_089
GUARDIAN_SHRINE = 1_000_105
SKELETON_TRAP = 12_000_008
HERO_FLAG = 94_000_000
# Home Village hero altars from layouts made before the Hero Hall. The pinned
# engine drops them when it loads a village.
LEGACY_HOME_HERO_ALTARS = frozenset({1_000_022, 1_000_025, 1_000_030, 1_000_066})
GUARDIANS = {"InfernoArtillery": "longshot", "Logger": "logger", "MeleeAreaaaa": "smasher"}
# IDs from the 19.32.4 native data registry. guardians.csv has no GlobalID column.
GUARDIAN_DATA = {"longshot": 107_000_000, "smasher": 107_000_001, "logger": 107_000_008}
HERO_DATA = {"Barbarian King": 28_000_000, "Archer Queen": 28_000_001, "Grand Warden": 28_000_002,
             "Royal Champion": 28_000_004, "Minion Prince": 28_000_006, "Dragon Duke": 28_000_007}
SPELLS = {"SpellTowerRage": "rage", "SpellTowerPoison": "poison",
          "SpellTowerInvisibility": "invisibility", "SpellTowerEarthquake": "earthquake"}
SPELL_WEAPONS = {"rage": 49_000_009, "poison": 49_000_008, "invisibility": 49_000_007,
                 "earthquake": 49_000_013}
ANGLES = dict(zip(("east", "southeast", "south", "southwest", "west", "northwest", "north", "northeast"),
                  range(0, 360, 45), strict=True))
DIRECTIONS = {angle: name for name, angle in ANGLES.items()}
ROTATING = {FIRESPITTER: "firespitter", AIR_SWEEPER: "air_sweeper"}
AMMO_SETTINGS = {INFERNO_TOWER: ("inferno", "single", "multi"),
                 X_BOW: ("x_bow", "ground", "air_ground"),
                 EAGLE_ARTILLERY: ("ammunition",), SCATTERSHOT: ("ammunition",)}
REPLAY_ROLES = frozenset({"castle", "guardian", "hero", "skeleton_trap", "inferno",
                          "spell_tower", "firespitter", "air_sweeper", "x_bow", "ammunition", "gear_tower",
                          "crafting_station"})
REPLAY_STATE = frozenset({"aim_angle", "attack_mode", "ammo", "attack_mode_weapon", "air_mode",
                          "m_currentGuardians_0", "m_defendingHero_0", "building_variant"})
# Cannon, Archer Tower and Mortar: the level from which their owner can gear them up (GearUpCost in buildings.csv).
GEARED = {1_000_008: 7, 1_000_009: 10, 1_000_013: 8}
# Troop on the TH19 Town Hall, by native ID in building_variants.csv: Wizard, Archer, Barbarian.
TOWN_HALL_TROOPS = {119_000_000: 4_000_006, 119_000_001: 4_000_001, 119_000_002: 4_000_000}
# The engine raises some troops given to a Clan Castle: a Super Wizard written at row 4 fights at row 8. Measured one troop
# at a time on 19.32.4, for every super troop. Rows start at zero.
CASTLE_ROW_OFFSETS = {
    4_000_026: 3, 4_000_027: 3, 4_000_028: 2, 4_000_029: 4, 4_000_055: 2, 4_000_056: 6, 4_000_057: 3, 4_000_063: 5, 4_000_064: 6,
    4_000_066: 4, 4_000_076: 4, 4_000_080: 3, 4_000_081: 4, 4_000_083: 4, 4_000_084: 4, 4_000_098: 6, 4_000_147: 2,
}


@lru_cache(maxsize=1)
def guardians():
    choices = {}
    for path in sorted((DATABASE / "guardians").glob("*.json")):
        data = json.loads(path.read_bytes())
        name = data["identity"]["name"]
        if name in GUARDIANS:
            choices[GUARDIANS[name]] = {"levels": [index for index, _ in enumerate(data["rows"], 1)]}
    return choices


def placement_settings(source, town_hall, rows, index):
    if source == HERO_FLAG:
        return {"role": "hero"}
    if source == HERO_HALL:
        return {"role": "hero_hall"}
    if source == CRAFTING_STATION:
        return {"role": "crafting_station", "crafted": crafted_catalogue(town_hall)}
    if source == CLAN_CASTLE:
        return {"role": "castle", "capacity": int(rows[index]["raw_fields"]["HousingSpace"] or 0)}
    if (source == TOWN_HALL and town_hall == 18) or (source == GUARDIAN_SHRINE and town_hall >= 19):
        return {"role": "guardian", "maxLevel": 5 if town_hall == 18 else 10}
    if source in AMMO_SETTINGS:
        role, *options = AMMO_SETTINGS[source]
        ammo = next(int(row["raw_fields"]["AmmoCount"]) for row in reversed(rows[:index + 1])
                    if row["raw_fields"]["AmmoCount"])
        result = {"role": role, "ammo": ammo}
        if options:
            result.update(options=options, alternateMode=options[-1])
        return result
    if source == SPELL_TOWER:
        options = [SPELLS[key] for row in rows[:index + 1]
                   if (key := row["raw_fields"]["UnlockWeaponMode"]) in SPELLS]
        return {"role": "spell_tower", "options": options}
    if source == MULTI_GEAR_TOWER:
        levels = {row["explicit_level_markers"]["BuildingLevel"]: position for position, row in enumerate(rows)
                  if int(row["raw_fields"]["TownHallLevel"]) <= town_hall}
        if levels:
            return {"role": "gear_tower", "options": ["long_range", "fast_attack"], "levels": levels}
    if source == SKELETON_TRAP:
        return {"role": "skeleton_trap", "options": ["ground", "air"]}
    if source in ROTATING:
        step = next(int(row["raw_fields"]["AimRotateStep"]) for row in reversed(rows[:index + 1])
                    if row["raw_fields"]["AimRotateStep"])
        return {"role": ROTATING[source], "options": [DIRECTIONS[angle] for angle in range(0, 360, step)]}
    return None


def open_layout_match(item, offsets, expected):
    """Check decoded fields against the native placement child for the pinned OpenLayout build."""
    wire = item.get("wire_fields", {})
    try:
        payload = bytes.fromhex(wire["plaintext_record_raw_hex"])
        child = bytes.fromhex(wire["native_child_object_raw_40_hex"])
        if (len(child) < 40 or len(payload) not in (13, 14, 16)
                or int.from_bytes(payload[:4], "big") != item["data"]["global_id"]
                or tuple(payload[4:6]) != (item["x"], item["y"])
                or int.from_bytes(child[8:12], "little") != item["x"]
                or int.from_bytes(child[12:16], "little") != item["y"]):
            return None
        fields = []
        pending = False
        for byte in payload[6:]:
            if not pending:
                if byte & 0x40:
                    return None
                fields.append(byte & 0x3f)
                shift = 6
            else:
                fields[-1] |= (byte & 0x7f) << shift
                shift += 7
            pending = bool(byte & 0x80)
        if pending or len(fields) != 7:
            return None
        wire_index, child_offset, size = offsets
        observed = int.from_bytes(child[child_offset:child_offset + size], "little")
        value = fields[wire_index]
        if value in expected and observed == expected[value]:
            return value
    except (KeyError, TypeError, ValueError):
        return None
    return None


def layout_choice(item, settings, pinned):
    role = settings["role"]
    state = item.get("state", {})

    def field(name, wire_index, child_offset, values, size=4):
        if name in state:
            return state[name]
        return open_layout_match(item, (wire_index, child_offset, size), values) if pinned else None

    if role in ROTATING.values():
        orientation = item.get("orientation")
        if "aim_angle" not in state and type(orientation) is int and 0 <= orientation <= 3:
            angle = (270, 0, 90, 180)[orientation]
        else:
            angle = field("aim_angle", 2, 0x18, {angle: angle for angle in ANGLES.values()})
        direction = DIRECTIONS.get(angle)
        return direction if direction in settings["options"] else None
    if role == "gear_tower":
        mode = field("attack_mode", 1, 0x15, {0: 0, 1: 1}, size=1)
        return {"mode": settings["options"][int(mode)]} if mode in (0, 1) else None
    if "ammo" in settings:
        result = {}
        if role in ("inferno", "x_bow"):
            mode = field("attack_mode", 1, 0x15, {0: 0, 1: 1}, size=1)
            if mode in (0, 1):
                result["mode"] = settings["options"][int(mode)]
        if type(state.get("ammo")) is int and 0 <= state["ammo"] <= settings["ammo"]:
            result["ammo"] = state["ammo"]
        return result or None
    if role == "skeleton_trap":
        mode = field("air_mode", 1, 0x14, {0: 0, 2: 1}, size=1)
        return "air" if mode else "ground" if mode == 0 else None
    if role == "spell_tower":
        weapon = field("attack_mode_weapon", 3, 0x1c, {value: value for value in SPELL_WEAPONS.values()})
        return next((name for name, value in SPELL_WEAPONS.items() if value == weapon), None)
    if role in ("hero", "guardian"):
        identities = HERO_DATA if role == "hero" else GUARDIAN_DATA
        identity = (field("m_defendingHero_0", 4, 0x20, {value: value for value in identities.values()}) if role == "hero"
                    else field("m_currentGuardians_0", 5, 0x24, {value: value for value in identities.values()}))
        return next(({"id": name} for name, value in identities.items() if value == identity), None)
    return None


def hero_choices(town_hall, groups):
    return {key: {**value, "levels": [level for level in value["levels"] if value["townHallByLevel"][level] <= town_hall]}
            for key, value in groups["heroes"].items() if key in HERO_DATA and value["requiredTownHall"] <= town_hall}


# Level of the Archers that fill a defending clan castle when the layout gives none: "town_hall", the highest level the
# defender's own Town Hall reaches (what a clanmate of the same Town Hall gives; the default from 11 December 2026),
# or "top", the game's highest level at every Town Hall (every measure before: 15 level-15 Archers at Town Hall 4).
# The game data cap the number of donations, not their level.
CASTLE_LEVELS = ("top", "town_hall")


def default_castle_level():
    """The castle level of the code: "town_hall", unless ``CLASH_RL_DEFENSE_CASTLE=max`` (or ``top``) asks for the
    level-15 Archers of the measures made before 11 December 2026, to reproduce them."""
    value = os.environ.get("CLASH_RL_DEFENSE_CASTLE", "").strip().lower()
    if value in ("max", "top"):
        return "top"
    if value in ("", "town_hall"):
        return "town_hall"
    raise ValueError(f"CLASH_RL_DEFENSE_CASTLE={value!r}: use max (the level-15 castle of before) or leave it unset.")


def castle_archer_level(archer, town_hall, castle_level="top"):
    if castle_level not in CASTLE_LEVELS:
        raise ValueError(f"Unknown castle level {castle_level!r}; choose among {list(CASTLE_LEVELS)}.")
    if castle_level == "top" or town_hall is None:
        return archer["levels"][-1]
    from troop_progression import available_levels
    levels = available_levels(archer["id"], town_hall)
    return levels[-1][1] if levels else archer["levels"][0]


def crafted_default(choices, generation, randomizer):
    """A layout does not say which seasonal defense its station holds, and an empty one never fires: draw one, with modules
    as far along as the rest of the village."""
    if not choices:
        return None
    share = {"minimum": 0, "low": 0, "in-between": .5, "progress": (generation.get("progress_percent") or 0) / 100}.get(generation.get("mode"), 1)
    name = randomizer.choice(sorted(choices))
    return {"id": name, "levels": [levels[round((len(levels) - 1) * share)] for levels in choices[name]["modules"]]}


def fill_defenses(scene, groups, seed=None, castle_level=None):
    """Keep the source settings and fill only the missing properties on a copy of the scene.

    ``castle_level`` sets the level of the default castle Archers (``CASTLE_LEVELS``); None takes the code's default
    (``default_castle_level``), so the village viewer and training show the same castle."""
    castle_level = castle_level or default_castle_level()
    if seed is None:
        seed = scene["generation"].get("seed")
        if seed is None:
            placements = sorted((item["x"], item["y"], item["name"]) for item in scene["objects"])
            seed = int.from_bytes(sha256(json.dumps(placements).encode()).digest()[:4], "big")
        seed %= 2**32
    if type(seed) is not int or not 0 <= seed < 2**32:
        raise MessageError("defense_invalid_seed")
    heroes = hero_choices(scene["generation"]["target_town_hall_level"], groups)
    has_hall = any(item.get("defense") and item["defense"]["role"] == "hero_hall" for item in scene["objects"])
    used_heroes = {item["defense"]["layout"]["id"] for item in scene["objects"]
                   if item.get("defense") and item["defense"]["role"] == "hero" and item["defense"].get("layout")}
    objects = []
    for item in scene["objects"]:
        settings = item.get("defense")
        if not settings or settings["role"] == "hero_hall":
            objects.append(item)
            continue
        role = settings["role"]
        supplied = settings.get("layout")
        randomizer = random.Random(f"{seed}:{role}:{item['x']}:{item['y']}")
        if "ammo" in settings:
            initial = {"ammo": settings["ammo"], **(supplied or {})}
            if "options" in settings and "mode" not in initial:
                initial["mode"] = randomizer.choice(settings["options"])
            generated = [key for key in initial if key not in (supplied or {})]
        elif role == "gear_tower":
            initial = {"mode": settings["options"][0], "level": item["level"], **(supplied or {})}
            generated = [key for key in initial if key not in (supplied or {})]
        elif role == "crafting_station":
            initial = crafted_default(settings["crafted"], scene["generation"], randomizer)
            generated = ["value"]
        elif role == "hero":
            identity = supplied and supplied["id"]
            available = [name for name, hero in heroes.items() if name not in used_heroes and hero["levels"]]
            if not identity and available:
                identity = randomizer.choice(available)
                used_heroes.add(identity)
            levels = heroes.get(identity, {}).get("levels", [])
            initial = {"id": identity, "level": levels[-1]} if has_hall and levels else None
            generated = (["level"] if supplied else ["id", "level"]) if initial else ([] if supplied else ["value"])
        elif role == "guardian":
            available = {name: [level for level in entry["levels"] if level <= settings["maxLevel"]]
                         for name, entry in guardians().items()}
            identity = supplied["id"] if supplied else randomizer.choice(list(available))
            initial = {"id": identity, "level": available[identity][-1]}
            generated = ["level"] if supplied else ["id", "level"]
        elif role == "castle" and isinstance(castle_level, dict):
            # A castle drawn by clashrl.castle_mix and written whole in the scenario (troops and levels), trimmed,
            # biggest troops first, to a castle smaller than the one it was drawn for; an empty castle stays empty.
            units = [list(row) for row in castle_level.get("units", [])]
            while units and sum(groups["units"][key]["space"] * count for key, count, _ in units) > settings["capacity"]:
                units.sort(key=lambda row: groups["units"][row[0]]["space"])
                units[-1][1] -= 1
                units = [row for row in units if row[1] > 0]
            initial = [{"id": key, "level": level, "count": count} for key, count, level in units]
            generated = ["value"]
        elif role == "castle":
            archer = groups["units"][4_000_001]
            level = castle_archer_level(archer, scene["generation"].get("target_town_hall_level"), castle_level)
            initial = [{"id": archer["id"], "level": level, "count": settings["capacity"] // archer["space"]}]
            generated = ["value"]
        else:
            initial = supplied if supplied is not None else randomizer.choice(settings["options"])
            generated = [] if supplied is not None else ["value"]
        objects.append({**item, "defense": {**settings, "initial": initial, "generated": generated}})
    return {**scene, "objects": objects, "defenseSeed": seed}


def defense_for_replay(document, scene, groups):
    manual = validate_defense(document, scene, groups) if document is not None else {}
    choices = {}
    used = {setting[1]["id"] for setting in manual.values() if setting[0] == "hero" and setting[1]}
    for item in scene["objects"]:
        settings = item.get("defense") or {}
        initial = settings.get("initial")
        placement = item["id"]
        if initial is None:
            continue
        if settings["role"] == "hero" and (placement in manual or initial["id"] in used):
            continue
        if placement not in manual or "ammo" in settings or settings["role"] == "gear_tower":
            choices[str(placement)] = initial
            if settings["role"] == "hero":
                used.add(initial["id"])
    baseline = validate_defense({"format_version": 1, "placements": choices}, scene, groups)
    for placement, (role, value) in manual.items():
        if role in ("inferno", "x_bow", "ammunition", "gear_tower") and placement in baseline:
            value = {**baseline[placement][1], **value}
        baseline[placement] = (role, value)
    return baseline


def validate_defense(document, scene, groups):
    if (not isinstance(document, dict) or type(document.get("format_version")) is not int
            or document["format_version"] != 1 or not isinstance(document.get("placements"), dict)):
        raise MessageError("defense_invalid_profile")
    placements = {str(item["id"]): item["defense"] for item in scene["objects"] if item.get("defense")}
    town_hall = scene["generation"]["target_town_hall_level"]
    heroes = hero_choices(town_hall, groups)
    has_hero_hall = any(item["role"] == "hero_hall" for item in placements.values())
    troops = {key: value for key, value in groups["units"].items() if value["canDonate"]}
    used_heroes = set()
    normalized = {}
    for key, value in document["placements"].items():
        settings = placements.get(key)
        if settings is None or settings["role"] == "hero_hall":
            raise MessageError("defense_invalid_placement")
        role = settings["role"]
        if role == "hero" and value is not None:
            if not has_hero_hall:
                raise MessageError("defense_requires_hero_hall")
            selected, = selection([value], heroes)
            if selected["id"] in used_heroes:
                raise MessageError("defense_duplicate_hero", name=selected["id"])
            used_heroes.add(selected["id"])
            selected["native_id"] = HERO_DATA[selected["id"]]
            selected["native_level"] = heroes[selected["id"]]["nativeLevels"][selected["level"]] - 1
        elif role == "guardian":
            if value is None:
                # Older saved profiles could request no guardian. Native replay uses its default.
                continue
            available = {name: {"levels": [level for level in entry["levels"] if level <= settings["maxLevel"]],
                                "name": name} for name, entry in guardians().items()}
            selected, = selection([value], available)
        elif role == "castle":
            roster = selection(value, troops, counted=True)
            capacity = settings["capacity"]
            used = sum(troops[entry["id"]]["space"] * entry["count"] for entry in roster)
            if used > capacity:
                raise MessageError("defense_castle_capacity", capacity=capacity)
            selected = {"capacity": capacity, "used": used, "units": [
                {"id": unit["id"], "cnt": unit["count"], "lvl": troops[unit["id"]]["nativeLevels"][unit["level"]] - 1}
                for unit in roster
            ]}
        elif role == "crafting_station":
            selected = checked_crafted_choice(value, settings["crafted"])
        elif role == "gear_tower":
            if not isinstance(value, dict) or not value or value.keys() - {"mode", "level"}:
                raise MessageError("defense_invalid_profile")
            selected = {}
            if "mode" in value:
                if value["mode"] not in settings["options"]:
                    raise MessageError("defense_invalid_profile")
                selected["attack_mode"] = value["mode"] == "fast_attack"
            if "level" in value:
                level = value["level"]
                if type(level) is not int or level not in settings["levels"]:
                    raise MessageError("defense_invalid_profile")
                selected["lvl"] = settings["levels"][level]
        elif "ammo" in settings:
            options = settings.get("options", ())
            if isinstance(value, str):
                if value not in (*options, "unloaded"):
                    raise MessageError("defense_invalid_profile")
                # Profiles from the first editor used one choice for both fields.
                value = ({"ammo": 0} if value == "unloaded" else
                         {"mode": value, "ammo": settings["ammo"]})
            if not isinstance(value, dict) or not value or value.keys() - {"mode", "ammo"}:
                raise MessageError("defense_invalid_profile")
            selected = {}
            if "mode" in value:
                if value["mode"] not in options:
                    raise MessageError("defense_invalid_profile")
                selected["attack_mode"] = value["mode"] == settings["alternateMode"]
            if "ammo" in value:
                ammo = value["ammo"]
                if type(ammo) is not int or not 0 <= ammo <= settings["ammo"]:
                    raise MessageError("defense_invalid_ammo", capacity=settings["ammo"])
                selected["ammo"] = ammo
        elif "options" in settings:
            if value not in settings["options"]:
                raise MessageError("defense_invalid_profile")
            selected = value
        else:
            selected = None
        normalized[int(key)] = (role, selected)
    return normalized


def apply_placement_settings(row, document, setting):
    role, selected = setting
    if role == "guardian":
        identity = GUARDIAN_DATA[selected["id"]]
        row["m_currentGuardians_0"] = identity
        document["level"]["guardian_manager"]["m_pGuardians"] = [{
            "m_pGuardian": identity,
            "m_pGuardianUpgradeLevel": selected["level"] - 1,
            "m_version": 1,
        }]
    elif role == "castle":
        row["mode"] = 0  # Guard. Mode 1 keeps the garrison asleep.
        document["defender"].update(
            alliance_units=selected["units"], castle_lvl=row["lvl"],
            castle_total=selected["capacity"], castle_used=selected["used"],
        )
    elif role == "skeleton_trap":
        row["air_mode"] = selected == "air"
    elif role == "crafting_station" and selected is not None:
        row.update(crafted_replay_fields(selected))
    elif role in ("inferno", "x_bow", "ammunition", "gear_tower"):
        row.update(selected)
    elif role == "spell_tower":
        row["attack_mode_weapon"] = SPELL_WEAPONS[selected]
    elif role in ROTATING.values():
        row["aim_angle"] = ANGLES[selected]


def apply_defending_heroes(document, hall, banners):
    """Retain every flag for deployment and assign selected heroes on active layout 0."""
    defender = document["defender"]
    slot = 0
    for row, selected in banners:
        document["level"]["heroFlags"].append(row)
        if selected is None:
            continue
        hero = selected["native_id"]
        row["m_defendingHero_0"] = hero
        hall[f"hero{slot}"] = {"hero_global_id": hero}
        defender["hero_upgrade"].append({"id": hero, "cnt": selected["native_level"]})
        defender["hero_states"].append({"id": hero, "cnt": 1})
        defender["home_village_hero_line_up"].append(hero)
        slot += 1
    if hall is not None:
        hall["numHeroes"] = slot


def quick_fire(item):
    """True when the owner set this geared-up Cannon, Archer Tower or Mortar to its second mode: about twice the damage."""
    source = item["data"]["global_id"]
    if source not in GEARED or (item.get("level") or 0) < GEARED[source]:
        return False
    mode = item.get("state", {}).get("attack_mode")
    return (open_layout_match(item, (1, 0x15, 1), {0: 0, 1: 1}) if mode is None else mode) == 1


def apply_town_hall_troop(document, item):
    """Station the troop the layout chose on a level 19 Town Hall, at the level the defender's Laboratory allows.

    Below laboratory level 17 the Wizard and the Archer are not unlocked: the Barbarian takes their place."""
    level = document["level"]
    hall = next(row for row in level["buildings"] if row["data"] == TOWN_HALL)
    variants = {str(key): value for key, value in ((item.get("state") or {}).get("building_variant") or {}).items() if value in TOWN_HALL_TROOPS}
    layout = str(level.get("active_layout", 0))
    laboratory = next((row["lvl"] for row in level["buildings"] if row["data"] == LABORATORY), None)
    if hall["lvl"] != 18 or layout not in variants or laboratory is None:
        return
    from troop_progression import laboratory_levels, troop_rows
    active = variants[layout] if laboratory >= 16 else 119_000_002
    troop = TOWN_HALL_TROOPS[active]
    rank = 15 if troop != 4_000_000 else len(laboratory_levels(troop_rows(troop_entity(troop)), laboratory + 1))
    document["defender"]["lab_lvl"] = laboratory
    upgrades = document["defender"].setdefault("unit_upgrades", [])
    upgrades[:] = [row for row in upgrades if row["id"] != troop] + [{"id": troop, "cnt": rank - 1}]
    hall["building_variant"] = {**variants, layout: active}


def castle_rows(units):
    """The castle troops written so that the engine plays the levels that were asked for."""
    return [{**row, "lvl": max(0, row["lvl"] - CASTLE_ROW_OFFSETS.get(row["id"], 0))} for row in units]
