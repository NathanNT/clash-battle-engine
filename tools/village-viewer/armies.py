"""Read a camp army from the local game data or an official CopyArmy link."""

import json
import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from localization import MessageError
from game_version import PROVENANCE


ROOT = Path(__file__).resolve().parents[2]
BUILD = PROVENANCE["apk_version"]
DATABASE = ROOT / f"extracts/derived/game-data-{BUILD}/game_database"
TROOPS = DATABASE / "troops"
MAX_UNITS = 400
TROOP_BASE = 4_000_000
TROOP_SECTION = re.compile(r"u([0-9]{1,3}x[0-9]{1,5}(?:-[0-9]{1,3}x[0-9]{1,5})*)(?=[a-z]|$)")
CAMP_BUILDINGS = {"Barracks", "Dark Barracks"}


def is_camp_troop(fields):
    housing = fields["HousingSpace"]
    return (fields["VillageType"] in ("", "0") and fields["ProductionBuilding"] in CAMP_BUILDINGS
            and housing.isdecimal() and int(housing) > 0 and fields["DisableProduction"] != "TRUE")


@lru_cache(maxsize=256)
def troop_entity(source_id):
    files = list(TROOPS.glob(f"{source_id}-*.json"))
    if len(files) != 1:
        return None
    return json.loads(files[0].read_bytes())


@lru_cache(maxsize=256)
def troop_info(source_id):
    entity = troop_entity(source_id)
    if entity is None:
        return None
    first = entity["rows"][0]["raw_fields"]
    return entity["identity"]["name"], len(entity["rows"]), is_camp_troop(first)


def read_army(composition):
    if not isinstance(composition, dict) or type(composition.get("format_version")) is not int:
        raise MessageError("composition_format")
    rows = composition.get("units")
    if composition["format_version"] != 1 or not isinstance(rows, list) or not 1 <= len(rows) <= MAX_UNITS:
        raise MessageError("composition_format")
    if any(composition.get(key) for key in ("spells", "heroes", "sieges", "reinforcements", "squads")):
        raise MessageError("composition_camp_only")
    units = {}
    for troop in rows:
        if not isinstance(troop, dict):
            raise MessageError("composition_values")
        source_id, level, count = (troop.get(key) for key in ("source_id", "level", "count"))
        if any(type(value) is not int or value <= 0 for value in (source_id, level, count)):
            raise MessageError("composition_values")
        info = troop_info(source_id) if TROOP_BASE <= source_id < TROOP_BASE + 1_000_000 else None
        if not info or not info[2]:
            raise MessageError("unsupported_troop_type")
        if source_id in units or level > info[1]:
            raise MessageError("unsupported_troop_level", id=source_id, level=level)
        units[source_id] = (level, count)
    if sum(count for _, count in units.values()) > MAX_UNITS:
        raise MessageError("troop_count_limit", max_units=MAX_UNITS)
    return units


def import_army_link(value):
    if not isinstance(value, str) or len(value) > 4096:
        raise MessageError("army_link_invalid")
    try:
        url = urlsplit(value.strip())
        query = parse_qs(url.query, max_num_fields=16)
    except ValueError as error:
        raise MessageError("army_link_invalid") from error
    sections = query.get("army", [])
    if url.scheme != "https" or url.netloc != "link.clashofclans.com" or query.get("action") != ["CopyArmy"] or len(sections) != 1:
        raise MessageError("army_link_invalid")
    encoded = sections[0]
    matches = list(TROOP_SECTION.finditer(encoded))
    if not re.fullmatch(r"[a-z0-9_-]+", encoded) or len(matches) != 1:
        raise MessageError("army_link_invalid")
    field = matches[0]
    troops = {}
    has_extras = field[0] != encoded
    for entry in field[1].split("-"):
        count, data_index = map(int, entry.split("x"))
        source = TROOP_BASE + data_index
        info = troop_info(source)
        if not count or info is None:
            raise MessageError("army_link_unknown_unit", index=data_index)
        name, level, camp_troop = info
        if not camp_troop:
            has_extras = True
            continue
        if source in troops:
            raise MessageError("army_link_invalid")
        troops[source] = (name, level, count)
    if not troops:
        raise MessageError("army_link_no_camp")
    composition = {
        "format_version": 1,
        "units": [{"source_id": source, "level": level, "count": count}
                  for source, (_, level, count) in troops.items()],
    }
    read_army(composition)
    # Keep one identifiable name for the selector without importing player data.
    lead = max(troops.values(), key=lambda unit: unit[2])[0]
    return {"composition": composition, "lead": lead, "hasExtras": has_extras}
