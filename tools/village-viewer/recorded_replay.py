"""Adapt saved native replay documents to the visualizer without modifying them."""

import json
from collections import Counter
from functools import lru_cache

from armies import DATABASE, troop_entity
from attack_plan import (BATTLE_SECONDS, CAST_SPELL, HERO_ABILITY, PLACE_ATTACKER, PLACE_HERO,
                         RECALL_GROUP_LIMIT, RECALL_SPELL, REDEPLOY_RECALL, SIEGE_RELEASE,
                         TILE_UNITS, TICK_MS, tick_at_second)
from crafted_defenses import crafted_catalogue, crafted_replay_fields
from defense_profile import HERO_DATA, HERO_FLAG, REPLAY_STATE, TOWN_HALL
from localization import MessageError
from local_replay import BUILD, PROVENANCE


FORMAT = "clash-playground-replay"
SCORE = ("stars", "destruction", "finalTick")
COLLECTIONS = {
    "buildings": ("building", "BuildingLevel"),
    "traps": ("trap", "Level"),
    "heroFlags": ("hero_flags", None),
    "obstacles": ("obstacle", None),
}
COMMANDS = {PLACE_ATTACKER: "troop", CAST_SPELL: "spell", PLACE_HERO: "hero",
            HERO_ABILITY: "hero_ability", SIEGE_RELEASE: "siege_release", REDEPLOY_RECALL: "recall"}
HERO_NAMES = {identity: name for name, identity in HERO_DATA.items()}
LEGACY_HOME_HERO_ALTARS = frozenset({1_000_022, 1_000_025, 1_000_030, 1_000_066})


def invalid():
    return MessageError("invalid_recorded_replay")


def integer(value, low, high):
    if type(value) is not int or not low <= value <= high:
        raise invalid()
    return value


def make_recording(document, score):
    return {"format": FORMAT, "version": 1, "build": BUILD, "document": document,
            "result": {key: score[key] for key in SCORE}}


def recording_input(value):
    if not isinstance(value, dict):
        raise invalid()
    expected = None
    if "format" in value:
        if value["format"] != FORMAT or type(value.get("version")) is not int or value["version"] != 1:
            raise invalid()
        if value.get("build") != BUILD:
            raise MessageError("recorded_replay_build", build=BUILD)
        expected = value.get("result")
        value = value.get("document")
    if (not isinstance(value, dict) or not all(isinstance(value.get(key), dict)
            for key in ("level", "attacker", "defender", "calendar", "globals"))
            or not isinstance(value.get("cmd"), list) or type(value.get("timestamp")) is not int):
        raise invalid()
    end = integer(value.get("end_tick"), 0, tick_at_second(BATTLE_SECONDS))
    if expected is not None:
        if not isinstance(expected, dict):
            raise invalid()
        integer(expected.get("stars"), 0, 3)
        integer(expected.get("destruction"), 0, 100)
        integer(expected.get("finalTick"), 0, end)
    return value, expected


@lru_cache(maxsize=256)
def entity_data(table, source):
    pattern = "emptyheroflag-*.json" if table == "hero_flags" and source == HERO_FLAG else f"{source}-*.json"
    files = list((DATABASE / table).glob(pattern))
    if len(files) != 1:
        raise MessageError("recorded_replay_entity", id=source)
    return json.loads(files[0].read_bytes())


def recording_village(document):
    objects, definitions, placed = [], {}, {}
    seen = set()
    hall_levels = []
    crafted = {}
    native_level = document["level"]
    for collection, (kind, marker) in COLLECTIONS.items():
        rows = native_level.get(collection, [])
        if not isinstance(rows, list) or (collection == "buildings" and not rows):
            raise invalid()
        table = "hero_flags" if collection == "heroFlags" else collection
        for row in rows:
            if not isinstance(row, dict):
                raise invalid()
            source = integer(row.get("data"), 1, 2**31 - 1)
            identity = integer(row.get("id"), 1, 2**31 - 1)
            if identity in seen:
                raise invalid()
            seen.add(identity)
            definition = entity_data(table, source)
            index = integer(row.get("lvl", 0), 0, len(definition["rows"]) - 1)
            level = definition["rows"][index]["explicit_level_markers"].get(marker)
            key = f"{table}:{source}"
            placement = {
                "definition_key": key, "record_index": identity, "kind": kind, "level": level,
                "level_index": index, "x": integer(row.get("x"), 0, 49), "y": integer(row.get("y"), 0, 49),
                "data": {"table": table, "global_id": source, "name": definition["identity"]["name"]},
                "state": {key: row[key] for key in REPLAY_STATE if key in row},
                "supercharge": integer(row.get("m_currentMiniLevel", -1), -1, 2) + 1,
            }
            # The pinned engine skips old Home Village altars when loading these recordings.
            if collection == "buildings" and source in LEGACY_HOME_HERO_ALTARS:
                continue
            definitions[key] = {"entity": definition}
            objects.append(placement)
            if collection == "buildings":
                placed[identity] = identity, source, index
            if source == TOWN_HALL:
                hall_levels.append(level)
            if "m_currentArchetype_0" in row:
                crafted[identity] = row
    if len(hall_levels) != 1:
        raise MessageError("requires_one_town_hall")
    town_hall = integer(hall_levels[0], 1, 19)
    return ({"village": {"layout": {"objects": objects}, "town_hall_level": town_hall},
             "generation": {}, "provenance": {"source_apk_sha256": PROVENANCE["apk_sha256"],
                                               "source_jcl_sha256": FORMAT},
             "definitions": definitions},
            placed, crafted)


def crafted_setting(row, choices):
    for key, entry in choices.items():
        if row.get("m_currentArchetype_0") != entry["ability_id"]:
            continue
        try:
            modules = row["m_archetypes"][0]["m_modules"]
            levels = [module["slot"]["cnt"] + 1 for module in modules]
            if len(levels) != len(entry["modules"]) or any(level not in available
                    for level, available in zip(levels, entry["modules"])):
                return None
            choice = {"id": key, "levels": levels}
            fields = crafted_replay_fields(choice)
            return choice if all(row.get(field) == value for field, value in fields.items()) else None
        except (IndexError, KeyError, TypeError):
            return None
    return None


def set_recorded_defenses(scene, town_hall, crafted):
    """Keep the saved modes for rendering, without applying generated settings."""
    for item in scene["objects"]:
        if not (settings := item.get("defense")):
            continue
        initial = settings.get("layout")
        if settings["role"] == "gear_tower":
            initial = {"level": item["level"], **(initial or {})}
        elif settings["role"] == "crafting_station" and item["id"] in crafted:
            initial = crafted_setting(crafted[item["id"]], crafted_catalogue(town_hall))
        settings["initial"] = initial
    scene["recorded"] = True


def recording_orders(document, groups):
    levels = recording_upgrades(document["attacker"])
    events = []
    previous_tick = 0
    for command in document["cmd"]:
        if not isinstance(command, dict) or not isinstance(command.get("c"), dict):
            raise invalid()
        code = command.get("ct")
        if type(code) is not int or code not in COMMANDS:
            raise MessageError("recorded_replay_command")
        payload = command["c"]
        timing = payload if code == SIEGE_RELEASE else payload.get("base")
        if not isinstance(timing, dict):
            raise invalid()
        tick = integer(timing.get("t"), previous_tick, document["end_tick"])
        previous_tick = tick
        if code == REDEPLOY_RECALL:
            if type(payload.get("a")) is not bool:
                raise invalid()
            integer(payload.get("i"), 0, RECALL_GROUP_LIMIT - 1)
            events.append({"kind": "recall", "sourceId": RECALL_SPELL, "level": 1, "tick": tick,
                           **{axis: integer(payload.get(axis), 0, 50 * TILE_UNITS - 1) / TILE_UNITS
                              for axis in ("x", "y")}})
            continue
        source = integer(payload.get("d"), 1, 2**31 - 1)
        kind = COMMANDS[code]
        if kind == "troop" and source in groups["sieges"]:
            kind = "siege"
        level_index = levels.get(source, 0)
        name = HERO_NAMES.get(source, source)
        group = {"hero": "heroes", "hero_ability": "heroes", "spell": "spells",
                 "siege": "sieges", "siege_release": "sieges", "troop": "units"}[kind]
        if name not in groups[group]:
            raise MessageError("recorded_replay_entity", id=source)
        event = {"kind": kind, "sourceId": name, "level": level_index + 1, "tick": tick}
        if kind == "troop" and (entity := troop_entity(source)) and level_index < len(entity["rows"]):
            event["level"] = int(entity["rows"][level_index]["raw_fields"]["VisualLevel"])
        if code in (PLACE_ATTACKER, PLACE_HERO, CAST_SPELL):
            for axis in ("x", "y"):
                event[axis] = integer(payload.get(axis), 0, 50 * TILE_UNITS - 1) / TILE_UNITS
        events.append(event)
    return events


def recording_upgrades(attacker):
    levels = {}
    for key in ("unit_upgrades", "spell_upgrades", "hero_upgrade", "sieges_upgrades"):
        upgrades = attacker.get(key, [])
        if not isinstance(upgrades, list):
            raise invalid()
        for entry in upgrades:
            if not isinstance(entry, dict):
                raise invalid()
            source = integer(entry.get("id"), 1, 2**31 - 1)
            levels[source] = integer(entry.get("cnt"), 0, 999)
    return levels


def recording_inventory(document, orders, groups):
    """Project the saved attack roster and the events that spend it."""
    attacker = document["attacker"]
    levels = recording_upgrades(attacker)
    roster, slots = [], {}
    for kind, group in (("troop", "units"), ("hero", "heroes"), ("spell", "spells"), ("siege", "sieges")):
        if kind == "hero":
            counts = {source: 1 for source in attacker.get("home_village_hero_line_up", []) if type(source) is int}
        else:
            counts = Counter()
            for row in attacker.get(group, []):
                if isinstance(row, dict) and type(row.get("id")) is int and type(row.get("cnt")) is int and row["cnt"] > 0:
                    counts[row["id"]] += row["cnt"]
        for source, count in counts.items():
            key = HERO_NAMES.get(source, source)
            if key not in groups[group]:
                continue
            native_level = levels.get(source, 0) + 1
            visual_level = next((level for level, native in groups[group][key].get("nativeLevels", {}).items()
                                 if native == native_level), native_level)
            slots[kind, key] = len(roster)
            roster.append({"kind": kind, "source_id": key, "level": visual_level, "count": count})

    spends = []
    remaining = [entry["count"] for entry in roster]
    for order, command in zip(orders, document["cmd"], strict=True):
        kind = order.get("kind", "troop")
        if order.get("status") == "rejected" or (kind in ("troop", "spell") and command["c"].get("a") is True):
            continue
        slot = slots.get((kind, order["sourceId"]))
        if slot is not None and remaining[slot]:
            remaining[slot] -= 1
            spends.append([order["tick"], slot])
    return {"roster": roster, "spends": spends}


def recording_ticks(end):
    ticks = [tick_at_second(second) for second in range(end * TICK_MS // 1000 + 1)]
    if ticks[-1] != end:
        ticks.append(end)
    return ticks
