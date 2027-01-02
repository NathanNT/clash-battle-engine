"""Versioned village loadouts, backed by the local game-data extract."""

import json
import os
import re
from contextlib import suppress
from functools import lru_cache
from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import uuid4

from armies import BUILD, DATABASE, MAX_UNITS, is_camp_troop, read_army
from localization import MessageError
from trial_stats import attack_stats
from troop_progression import PROGRESSION_FIELDS, squad_members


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
            if group == "squads":
                row["members"] = [member for member, _ in squad_members(key)]
            if name in native_ids:
                row["nativeId"] = native_ids[name]
            if group in COUNTED_GROUPS:
                row["space"] = int(fields.get("HousingSpace") or 0)
            if group == "squads":
                space = row["space"]
                row["spaceByLevel"] = {}
                for level, index in levels.items():
                    value = rows[index - 1]["raw_fields"].get("HousingSpace")
                    if value not in (None, ""):
                        space = int(value)
                    row["spaceByLevel"][level] = space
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
                row["flying"] = fields.get("IsFlying") == "TRUE"
                row["family"] = ("event" if row["seasonal"] else "super" if fields.get("EnabledBySuperLicence") == "TRUE"
                                 else "dark" if fields["ProductionBuilding"] == "Dark Barracks" else "regular")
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


BUILDER_POWERS = {
    "EliteBarbarianAbility": "rage", "Archer2Ability": "cloak", "GargoyleSpecialProjectiles": "volley",
    "BBGiantBigFirstHit": "punch", "Boxer Giant Block": "block", "Bomber Bouncing Bomb": "bounce",
    "Power PEKKA Overcharge": "overcharge", "Cannon Cart Mortar Mode": "mortar",
    "Drop Ship Bomb": "skeletons", "Baby Dragon Flaming Sneeze": "sneeze",
    "BabyDragonBBRageWhenAlone": "alone", "Night Witch Bat Bomb": "bats",
    "BBHogGliderStunAbility": "stun", "Wizard Lightning Mode": "lightning",
    "CapitalArcherAbility": "cloak", "CapitalBarbarianAbility": "rage",
    "CapitalRocketBallonAbility": "rage", "CapitalHogGliderStunAbility": "stun",
    **{f"{key} {i}": "hero" for key in ("Battle Machine Electric Hammer", "Battle Copter Dive")
       for i in range(1, 4)},
}


@lru_cache(maxsize=1)
def builder_powers():
    powers = {}
    for path in (DATABASE / "special_abilities").glob("*.json"):
        data = json.loads(path.read_bytes())
        name = data["identity"]["name"]
        if name not in BUILDER_POWERS:
            continue
        fields = {}
        for row in data["rows"]:
            fields.update({k: v for k, v in row["raw_fields"].items() if v})
            stats = {"id": BUILDER_POWERS[name], "active": fields.get("ActiveAfterPlayerInput") == "TRUE"}
            stats["attack"] = attack_stats(fields)
            stats["heal"] = int(fields.get("HealOnActivation", 0))
            for key, field in (("duration", "DeactivateAfterTime"), ("cooldown", "ActivationCooldown"),
                               ("stun", "StunOnHitTime"), ("range", "AttackRange"), ("hits", "DeactivateAfterNumberOfHits"),
                               ("value", "InfoScreenAttribute1"), ("extra", "InfoScreenAttribute2"),
                               ("boost", "BoostDamagePercentage"), ("speed", "SpeedBoost"),
                               ("chains", "ChainAttackDepth"), ("chainRange", "ChainAttackDistance")):
                if field in fields:
                    stats[key] = int(fields[field])
            powers[name, fields["Level"]] = stats
    return powers


def local_stats(data):
    """Resolve sparse level overrides before passing numeric values to local trials."""
    result = {}
    fields = {}
    for row in data["rows"]:
        fields.update({key: value for key, value in row["raw_fields"].items() if value})
        level = next(iter(row["explicit_level_markers"].values()))
        if "Radius" in fields:
            result[level] = {"radius": int(fields["Radius"]) / 100, "damage": int(fields.get("Damage", 0)),
                             "waves": int(fields.get("CapitalAttackCount", 0)),
                             "interval": int(fields.get("TimeBetweenHitsMS", 0)),
                             "freeze": int(fields.get("FreezeTimeMS", 0)),
                             "slow": int(fields.get("FreezePercent", 0)),
                             "boostDuration": int(fields.get("BoostTimeMS", 0)),
                             "groundSummon": fields.get("GraveyardGroundUnit"),
                             "airSummon": fields.get("GraveyardAirUnit"),
                             "housing": int(fields.get("GraveyardHousing", 0)),
                             "cost": int(fields.get("GraveyardUnitHousing", 1)),
                             "boost": int(fields.get("DamageBoostPercent", 0)), "haste": int(fields.get("SpeedBoost", 0))}
        else:
            result[level] = {"hp": int(fields["Hitpoints"]), "dps": int(fields.get("DPS", 0)),
                             "range": int(fields.get("AttackRange", 100)) / 100,
                             "speed": int(fields["Speed"]) / 100, "flying": fields.get("IsFlying") == "TRUE"}
            result[level].update(attack_stats(fields))
            if fields.get("UnitsInCamp"):
                result[level]["campSize"] = int(fields["UnitsInCamp"])
            result[level].update(space=int(fields.get("HousingSpace", 1)),
                                 triggers=fields.get("TriggersTraps") != "FALSE",
                                 jumps=fields.get("IsJumper") == "TRUE",
                                 prefers=fields.get("PreferedTargetBuildingClass", "").lower(),
                                 wallFactor=(int(fields["DamageMultiplierPercent"]) / 100
                                             if fields.get("DamageMultiplierTarget") == "Wall"
                                             else int(fields.get("PreferedTargetDamageMod", 1))))
            if fields.get("SecondaryTroop"):
                result[level].update(secondary=fields["SecondaryTroop"], spawn=int(fields.get("SecondaryTroopCnt", 1)))
            if "AbilityExtraPowerMaxLevel" in fields:
                result[level]["charges"] = []
            if fields.get("SpecialAbilities"):
                names = fields["SpecialAbilities"].split(";")
                levels = fields["SpecialAbilitiesLevel"].split(";")
                powers = [builder_powers()[name, rank] for name, rank in zip(names, levels, strict=True)
                          if name in BUILDER_POWERS]
                result[level]["powers"] = [power for power in powers if power["id"] != "hero"]
                if any(power["id"] == "hero" for power in powers):
                    result[level]["charges"] = powers
                if fields.get("SummonCooldown"):
                    result[level]["summon"] = int(fields["SummonCooldown"])
                    result[level]["summonCount"] = int(fields.get("SummonTroopCount", 1))
                    result[level]["summonLimit"] = int(fields.get("SummonLimit", 0))
    return result


@lru_cache(maxsize=1)
def summoned_units():
    """Keep the stat blocks of spawned units separate from selectable cards."""
    result = {}
    for kind, table in (("capital", "capital_troops"), ("builder", "troops")):
        for path in (DATABASE / table).glob("*.json"):
            data = json.loads(path.read_bytes())
            fields = data["rows"][0]["raw_fields"]
            if (fields.get("IsSecondaryTroop") != "TRUE" or not fields.get("Hitpoints")
                    or fields["Name"].startswith("Unused")):
                continue
            if kind == "builder" and fields.get("VillageType") != "1":
                continue
            result[kind + ":" + data["identity"]["name"]] = local_stats(data)
    return result


def local_catalogues(sprites):
    """Keep non-Home units, heroes and spells separate from the native replay registry."""
    groups = {kind: {"units": {}, "heroes": {}, "spells": {}} for kind in ("builder", "capital")}
    squads = {}
    for path in (DATABASE / "capital_squads").glob("*.json"):
        fields = json.loads(path.read_bytes())["rows"][0]["raw_fields"]
        squads[fields["Name"]] = list(zip(fields["Characters"].split(";"), map(int, fields["Counts"].split(";")), strict=True))
    for village, table, marker in (("builder", "troops", "VisualLevel"), ("capital", "capital_troops", "TroopLevel")):
        entries = [json.loads(p.read_bytes()) for p in sorted((DATABASE / table).glob("*.json"))]
        by_name = {d["identity"]["name"]: d for d in entries}
        for data in entries:
            name = data["identity"]["name"]
            f = data["rows"][0]["raw_fields"]
            if village == "builder" and f["VillageType"] != "1":
                continue
            if not f["ProductionBuilding"] or f["DisableProduction"] == "TRUE" or f.get("Deprecated") == "TRUE":
                continue
            key = village + ":" + name
            squad = f.get("Squad")
            members = [{"count": count, "actor": village + ":" + member, "stats": local_stats(by_name[member])}
                       for member, count in (squads[squad] if squad else [(name, 1)])]
            groups[village]["units"][key] = {
                "id": key, "name": name.removeprefix("BB "),
                "levels": sorted(row["explicit_level_markers"][marker] for row in data["rows"]),
                "images": sprites.composition_images("units", name, f),
                "space": int(f["HousingSpace"]), "seasonal": False,
                "members": members, "flying": next(iter(members[0]["stats"].values()))["flying"],
                "family": "squad" if squad else "regular",
            }
    for village, group, table in (("builder", "heroes", "heroes"), ("capital", "spells", "capital_spells")):
        for path in sorted((DATABASE / table).glob("*.json")):
            data = json.loads(path.read_bytes())
            fields = data["rows"][0]["raw_fields"]
            if group == "heroes" and fields.get("VillageType") != "1":
                continue
            if group == "spells" and (not fields["ProductionBuilding"] or fields["DisableProduction"] == "TRUE"):
                continue
            name = data["identity"]["name"]
            key = village + ":" + name
            stats = local_stats(data)
            groups[village][group][key] = {
                "id": key, "name": name.removeprefix("BB ").removeprefix("Capital "),
                "levels": sorted(stats), "stats": stats, "slots": 0,
                "space": int(fields["HousingSpace"]), "images": sprites.composition_images(group, name, fields),
            }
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


def with_troop_levels(document, library, levels):
    """Return a new army with display levels keyed by ordinary troop ID. A regular card sets the level of the same troop in every squad."""
    army = library.normalize(document)
    laboratory = army.setdefault("laboratory", {})
    laboratory.update({str(key): value for key, value in levels.items()})
    return library.normalize(army)


def normalize(document, groups, garrison_capacity):
    if not isinstance(document, dict) or type(document.get("format_version")) is not int or document["format_version"] != 2:
        raise MessageError("editor_invalid_selection")
    normalized = {"format_version": 2, **{
        group: selection(document.get(group, []), groups[group], counted=True) for group in COUNTED_GROUPS
    }}
    if "laboratory" in document:
        laboratory = document["laboratory"]
        eligible = {str(row["id"]): row["id"] for row in normalized["units"]}
        for squad in normalized["squads"]:
            eligible.update({str(key): key for key in groups["squads"][squad["id"]]["members"]})
        if not isinstance(laboratory, dict) or not laboratory.keys() <= eligible.keys():
            raise MessageError("editor_invalid_selection")
        selection([{"id": eligible[key], "level": level} for key, level in laboratory.items()], groups["units"])
        for row in normalized["units"]:
            row["level"] = laboratory.get(str(row["id"]), row["level"])
        if laboratory:
            normalized["laboratory"] = dict(laboratory)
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
    castle = document.get("castle")
    if castle is not None:
        # Clan castle without a siege machine, and castle spells: {"units": [...], "spells": [...]}, each row
        # {"id", "level", "count"} like the camp. Optional: a document without it is normalized as before.
        if not isinstance(castle, dict) or set(castle) - {"units", "spells"}:
            raise MessageError("editor_invalid_selection")
        units = selection(castle.get("units", []), groups["units"], counted=True)
        spells = selection(castle.get("spells", []), groups["spells"], counted=True)
        if sum(groups["units"][row["id"]]["space"] * row["count"] for row in units) > garrison_capacity:
            raise MessageError("editor_garrison_capacity", capacity=garrison_capacity)
        if units or spells:
            normalized["castle"] = {"units": units, "spells": spells}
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
        self.local = local_catalogues(sprites)
        castle = next((DATABASE / "buildings").glob("1000014-*.json"))
        rows = json.loads(castle.read_bytes())["rows"]
        self._castle_levels = [(int(row["raw_fields"]["TownHallLevel"]), index,
                                int(row["raw_fields"]["HousingSpace"])) for index, row in enumerate(rows)]
        self.garrison_capacity = max(int(row["raw_fields"]["HousingSpace"]) for row in rows)
        self.garrison_level = max(index for index, row in enumerate(rows)
                                  if int(row["raw_fields"]["HousingSpace"]) == self.garrison_capacity)
        # Castle spell housing by Town Hall (HousingSpaceAlt of the castle row the Town Hall allows).
        self._castle_spells = [(int(row["raw_fields"]["TownHallLevel"]), index,
                                int(row["raw_fields"]["HousingSpaceAlt"] or 0)) for index, row in enumerate(rows)]

    def garrison_limits(self, town_hall):
        if town_hall is None:
            return self.garrison_level, self.garrison_capacity
        _, level, capacity = max(row for row in self._castle_levels if row[0] <= town_hall)
        return level, capacity

    def castle_spell_limit(self, town_hall):
        """Castle spell housing at a Town Hall (the highest castle level it allows)."""
        if town_hall is None:
            return max(space for _, _, space in self._castle_spells)
        return max(row for row in self._castle_spells if row[0] <= town_hall)[2]

    def catalogue(self):
        return {"build": BUILD, "maxCount": MAX_UNITS, "garrisonCapacity": self.garrison_capacity,
                "trialSummons": summoned_units(),
                "villageUnits": {key: list(rows["units"].values()) for key, rows in self.local.items()},
                "builderHeroes": list(self.local["builder"]["heroes"].values()),
                "capitalSpells": list(self.local["capital"]["spells"].values()), "groups": {
            group: [{key: value for key, value in item.items()
                     if key not in ("nativeLevels", "progressionRequirements", "productionBuilding")} for item in rows.values()]
            for group, rows in self.groups.items()
        }}

    def normalize(self, document):
        return normalize(document, self.groups, self.garrison_capacity)

    def describe(self, record, village="home"):
        if village != "home":
            groups = {key: {} for key in self.groups}
            groups.update(self.local[village])
            document = normalize(record["document"], groups, 0)
            if not document["units"] and not document["heroes"]:
                raise MessageError("local_need_troops")
            if sum(row["count"] for group in ("units", "spells") for row in document[group]) > MAX_UNITS:
                raise MessageError("troop_count_limit", max_units=MAX_UNITS)
            return {**record, "village": village, "document": document, "replay": None, "hasExtras": False}
        document = self.normalize(record["document"])
        return {**record, "document": document, "replay": camp_replay(document, self.groups["units"]),
                "hasExtras": any(document[group] for group in ("spells", "heroes", "sieges", "squads"))}

    def directory(self, village):
        if village == "home":
            return self.path
        if not isinstance(village, str) or village not in self.local:
            raise MessageError("editor_invalid_selection")
        return self.path / village

    def list(self, village="home"):
        records = [self.describe(json.loads(path.read_bytes()), village) for path in self.directory(village).glob("*.json")
                   if ARMY_ID.fullmatch(path.stem)]
        return sorted(records, key=lambda record: (record["name"].casefold(), record["id"]))

    def save(self, request):
        village = request.get("village", "home")
        directory = self.directory(village)
        name, key = request.get("name"), request.get("id")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80 or not name.strip().isprintable():
            raise MessageError("editor_invalid_name")
        if key is not None and (not isinstance(key, str) or not ARMY_ID.fullmatch(key)
                                or not (directory / f"{key}.json").is_file()):
            raise MessageError("editor_unknown_army")
        key = key or uuid4().hex
        record = {"id": key, "name": name.strip(), "build": BUILD, "document": request.get("document")}
        response = self.describe(record, village)
        record["document"] = response["document"]
        directory.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with NamedTemporaryFile(dir=directory, suffix=".tmp", delete=False) as handle:
                temporary = Path(handle.name)
                handle.write((json.dumps(record, ensure_ascii=False, indent=2) + "\n").encode())
            os.replace(temporary, directory / f"{key}.json")
        finally:
            if temporary is not None:
                with suppress(FileNotFoundError):
                    temporary.unlink()
        return response
