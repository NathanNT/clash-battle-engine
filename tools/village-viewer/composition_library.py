"""Versioned Home Village loadouts, backed by the local game-data extract."""

import json
import os
import re
from contextlib import suppress
from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import uuid4

from armies import BUILD, DATABASE, MAX_UNITS, is_camp_troop, read_army
from localization import MessageError
from troop_progression import PROGRESSION_FIELDS


TABLES = ("troops", "spells", "heroes", "character_items", "pets")
COUNTED_GROUPS = ("units", "spells", "sieges", "squads")
SPELL_FACTORIES = {"Spell Factory", "Dark Spell Factory"}
LEVEL_MARKERS = {"spells": "Level", "equipment": "Level", "pets": "TroopLevel"}
ARMY_ID = re.compile(r"[0-9a-f]{32}")
NATIVE_TABLES = {"heroes": 28_000_000, "pets": 73_000_000, "character_items": 90_000_000}


def category(table, fields):
    if fields.get("Deprecated") == "TRUE" or fields.get("VillageType", "") not in ("", "0"):
        return None
    if table == "heroes":
        return "heroes"
    if table == "character_items":
        return "equipment" if fields["AllowedCharacters"] else None
    if table == "pets":
        return "pets" if fields["IsSecondaryTroop"] != "TRUE" else None
    if fields["DisableProduction"] == "TRUE":
        return None
    production = fields["ProductionBuilding"]
    if table == "spells":
        return "spells" if production in SPELL_FACTORIES else None
    if is_camp_troop(fields):
        return "units"
    return {"Siege Workshop": "sieges", "Squad Barracks": "squads"}.get(production)


def build_catalogue(sprites):
    groups = {key: {} for key in (*COUNTED_GROUPS, "heroes", "equipment", "pets")}
    for table in TABLES:
        entities = [json.loads(path.read_bytes()) for path in sorted((DATABASE / table).glob("*.json"))
                    if not path.name.startswith("_")]
        native_ids = {}
        if table in NATIVE_TABLES:
            # The registry uses source CSV order, including rows filtered from the editor.
            csv_order = sorted(entities, key=lambda entity: entity["identity"]["record_start_csv_row"])
            native_ids = {data["identity"]["name"]: NATIVE_TABLES[table] + index
                          for index, data in enumerate(csv_order)}
        for data in entities:
            rows = data["rows"]
            fields = rows[0]["raw_fields"]
            group = category(table, fields)
            if not group:
                continue
            name = data["identity"]["name"]
            key = data["identity"]["global_id"] if group in COUNTED_GROUPS else name
            marker = LEVEL_MARKERS.get(group, "VisualLevel")
            levels = {row["explicit_level_markers"][marker]: index
                      for index, row in enumerate(rows, 1) if marker in row["explicit_level_markers"]}
            if not levels or len(levels) != len(rows):
                raise ValueError(f"Ambiguous levels in {table} for {name}.")
            row = {"id": key, "name": name, "levels": sorted(levels), "nativeLevels": levels,
                   "images": sprites.composition_images(group, name, fields),
                   "seasonal": fields.get("EnabledByCalendar") == "TRUE"}
            if group in PROGRESSION_FIELDS:
                requirements = dict.fromkeys(PROGRESSION_FIELDS[group], 1)
                row["progressionRequirements"] = {}
                for level, index in levels.items():
                    raw = rows[index - 1]["raw_fields"]
                    requirements.update({name: int(raw[name]) for name in requirements if raw[name]})
                    row["progressionRequirements"][level] = tuple(requirements.values())
            if group in ("spells", "sieges"):
                row["productionBuilding"] = fields["ProductionBuilding"]
            if name in native_ids:
                row["nativeId"] = native_ids[name]
            if group in COUNTED_GROUPS:
                row["space"] = int(fields.get("HousingSpace") or 0)
            if group == "spells":
                radius = 0
                row["radii"] = {}
                for level, index in levels.items():
                    raw = rows[index - 1]["raw_fields"]["Radius"]
                    if raw:
                        radius = int(raw) * 512 // 100
                    row["radii"][level] = radius
            if group == "units":
                row["canDonate"] = not row["seasonal"] and fields.get("DisableDonate") != "TRUE"
            if group == "heroes":
                row["slots"] = int(fields["ItemSlotCount"] or 0)
                row["requiredTownHall"] = int(fields["RequiredTownHallLevel"] or 1)
                row["defaultEquipment"] = [name.strip() for name in fields["DefaultItems"].split(";") if name.strip()]
                row["townHallByLevel"] = {
                    level: int(rows[index - 1]["raw_fields"]["RequiredTownHallLevel"] or row["requiredTownHall"])
                    for level, index in levels.items()
                }
            if group == "equipment":
                row["owners"] = [owner.strip() for owner in fields["AllowedCharacters"].split(";") if owner.strip()]
                row["rarity"] = fields["Rarity"].lower()
            groups[group][key] = row
    return groups


def selection(items, catalogue, *, counted=False):
    if not isinstance(items, list) or len(items) > len(catalogue):
        raise MessageError("editor_invalid_selection")
    seen = set()
    normalized = []
    for item in items:
        if not isinstance(item, dict):
            raise MessageError("editor_invalid_selection")
        key, level = item.get("id"), item.get("level")
        if type(key) not in (str, int) or key in seen or key not in catalogue or type(level) is not int:
            raise MessageError("editor_invalid_selection")
        if level not in catalogue[key]["levels"]:
            raise MessageError("editor_invalid_level", name=catalogue[key]["name"], level=level)
        seen.add(key)
        row = {"id": key, "level": level}
        if counted:
            count = item.get("count")
            if type(count) is not int or not 1 <= count <= MAX_UNITS:
                raise MessageError("composition_values")
            row["count"] = count
        normalized.append(row)
    return normalized


def normalize(document, groups, garrison_capacity):
    if not isinstance(document, dict) or type(document.get("format_version")) is not int or document["format_version"] != 2:
        raise MessageError("editor_invalid_selection")
    normalized = {"format_version": 2, **{
        group: selection(document.get(group, []), groups[group], counted=True) for group in COUNTED_GROUPS
    }}
    heroes = document.get("heroes", [])
    normalized["heroes"] = selection(heroes, groups["heroes"])
    assigned_pets = set()
    for hero, original in zip(normalized["heroes"], heroes, strict=True):
        key = hero["id"]
        available = {item: data for item, data in groups["equipment"].items() if key in data["owners"]}
        equipment = selection(original.get("equipment", []), available)
        if len(equipment) > groups["heroes"][key]["slots"]:
            raise MessageError("editor_slots_full", name=key)
        hero["equipment"] = equipment
        if original.get("pet") is not None:
            pet, = selection([original["pet"]], groups["pets"])
            if pet["id"] in assigned_pets:
                raise MessageError("editor_pet_already_assigned", name=pet["id"])
            assigned_pets.add(pet["id"])
            hero["pet"] = pet
    for siege, original in zip(normalized["sieges"], document.get("sieges", []), strict=True):
        garrison = selection(original.get("garrison", []), groups["units"], counted=True)
        if sum(groups["units"][troop["id"]]["space"] * troop["count"] for troop in garrison) > garrison_capacity:
            raise MessageError("editor_garrison_capacity", capacity=garrison_capacity)
        if garrison:
            siege["garrison"] = garrison
    if not any(normalized[group] for group in (*COUNTED_GROUPS, "heroes")):
        raise MessageError("editor_empty_army")
    return normalized


def camp_replay(document, units):
    if not document["units"]:
        return None
    replay = {"format_version": 1, "units": [
        {"source_id": row["id"], "level": units[row["id"]]["nativeLevels"][row["level"]], "count": row["count"]}
        for row in document["units"]
    ]}
    read_army(replay)
    return replay


class CompositionLibrary:
    def __init__(self, path, sprites):
        self.path = Path(path)
        self.groups = build_catalogue(sprites)
        castle = next((DATABASE / "buildings").glob("1000014-*.json"))
        rows = json.loads(castle.read_bytes())["rows"]
        self._castle_levels = [(int(row["raw_fields"]["TownHallLevel"]), index,
                                int(row["raw_fields"]["HousingSpace"])) for index, row in enumerate(rows)]
        self.garrison_capacity = max(int(row["raw_fields"]["HousingSpace"]) for row in rows)
        self.garrison_level = max(index for index, row in enumerate(rows)
                                  if int(row["raw_fields"]["HousingSpace"]) == self.garrison_capacity)

    def garrison_limits(self, town_hall):
        if town_hall is None:
            return self.garrison_level, self.garrison_capacity
        _, level, capacity = max(row for row in self._castle_levels if row[0] <= town_hall)
        return level, capacity

    def catalogue(self):
        return {"build": BUILD, "maxCount": MAX_UNITS, "garrisonCapacity": self.garrison_capacity, "groups": {
            group: [{key: value for key, value in item.items()
                     if key not in ("nativeLevels", "progressionRequirements", "productionBuilding")} for item in rows.values()]
            for group, rows in self.groups.items()
        }}

    def normalize(self, document):
        return normalize(document, self.groups, self.garrison_capacity)

    def describe(self, record):
        document = self.normalize(record["document"])
        return {**record, "document": document, "replay": camp_replay(document, self.groups["units"]),
                "hasExtras": any(document[group] for group in ("spells", "heroes", "sieges", "squads"))}

    def list(self):
        records = [self.describe(json.loads(path.read_bytes())) for path in self.path.glob("*.json")
                   if ARMY_ID.fullmatch(path.stem)]
        return sorted(records, key=lambda record: (record["name"].casefold(), record["id"]))

    def save(self, request):
        name, key = request.get("name"), request.get("id")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80 or not name.strip().isprintable():
            raise MessageError("editor_invalid_name")
        if key is not None and (not isinstance(key, str) or not ARMY_ID.fullmatch(key)
                                or not (self.path / f"{key}.json").is_file()):
            raise MessageError("editor_unknown_army")
        key = key or uuid4().hex
        record = {"id": key, "name": name.strip(), "build": BUILD, "document": request.get("document")}
        response = self.describe(record)
        record["document"] = response["document"]
        self.path.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with NamedTemporaryFile(dir=self.path, suffix=".tmp", delete=False) as handle:
                temporary = Path(handle.name)
                handle.write((json.dumps(record, ensure_ascii=False, indent=2) + "\n").encode())
            os.replace(temporary, self.path / f"{key}.json")
        finally:
            if temporary is not None:
                with suppress(FileNotFoundError):
                    temporary.unlink()
        return response
