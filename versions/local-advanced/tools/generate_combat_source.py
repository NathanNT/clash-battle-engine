"""Pin the scoped combat source rows from the immutable 18.600.3 archive.

The output is raw source data and typed links, not a behavior catalogue.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import zipfile


ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "data/game_database-18.600.3.zip"
OUTPUT = ROOT / "src/core/generated_combat_source.inc"
PINNED_SHA256 = "c17690c29f843905605d86530bf86a2b94b6fa3afac2b457556574ff6dee85e7"
ENTITIES = {
    4000000: ("troops", "Barbarian"),
    4000001: ("troops", "Archer"),
    4000006: ("troops", "Wizard"),
    4000003: ("troops", "Giant"),
    4000005: ("troops", "Balloon"),
    1000008: ("buildings", "Cannon"),
    1000009: ("buildings", "Archer Tower"),
    1000001: ("buildings", "Town Hall"),
    1000010: ("buildings", "Wall"),
}
TOWN_HALL_WEAPONS = tuple(f"Townhall{level}" for level in range(12, 18))
TOWN_HALL_SPELLS = ("TH13 Frost", "TH14 Poison", "TH15 Poison", "TH17WeaponAreaDamage")
TOWN_HALL_CLASSES = ("Resource", "Defense")
RAW_FIELDS = (
    "Hitpoints", "HousingSpace", "DPS", "Speed", "AttackRange", "AttackSpeed", "DamageRadius",
    "Projectile", "IsFlying", "GroundTargets", "AirTargets",
    "SelfAsAoeCenter",
    "PreferedTargetBuildingClass", "DieDamage", "DieDamageRadius", "DieDamageDelay",
    "NewTargetAttackDelay", "Width", "Height", "BuildingClass",
    "SecondaryTargetingClass", "ActivatedCombatAddBuildingClass", "AltDPS",
    "AltAttackSpeed", "AltAttackRange", "GearUpBuilding", "Weapon",
    "AttackMultipleBuildings", "TargetedEffectOffset", "MovementOffsetSpeed",
    "AltProjectile", "DefenderCharacter", "DefenderCount", "DefenderZ", "AltDefenderZ",
    "ActivateCombatOnDamageTaken", "CombatActivationDelay",
    "ActivateAfterSeconds", "HousesGuardians", "WallCornerPieces",
)
PROJECTILE_FIELDS = (
    "Speed", "FixedTravelTime", "DamageDelay", "IsBallistic", "DontTrackTarget",
    "StartHeight", "StartOffset", "HitSpell", "DamageRadius", "BallisticHeight",
    "TrajectoryStyle", "MaxTravelTime", "MaxBounceDistance", "SlowdownDefencePercent",
    "RetargetRadius", "RetargetTimer", "HitSpellLevel",
)


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def build() -> bytes:
    if sha(ARCHIVE.read_bytes()) != PINNED_SHA256:
        raise ValueError("Combat source archive SHA-256 changed")
    with zipfile.ZipFile(ARCHIVE) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        if manifest["provenance"]["apk_version"] != "18.600.5" or manifest["provenance"]["content_version"] != "18.600.3":
            raise ValueError("Unexpected APK or logic-data version")
        by_id = {}
        by_named = {}
        by_projectile_name = {}
        for name in archive.namelist():
            if name.count("/") != 1 or not name.endswith(".json"):
                continue
            folder = name.split("/")[0]
            if folder not in {"troops", "buildings", "building_classes", "projectiles", "weapons", "spells"}:
                continue
            raw = archive.read(name)
            entity = json.loads(raw)
            if folder == "projectiles":
                if entity["identity"]["name"] in by_projectile_name:
                    raise ValueError("Duplicate projectile name")
                by_projectile_name[entity["identity"]["name"]] = (name, entity, sha(raw))
            elif folder in {"building_classes", "weapons", "spells"}:
                key = (folder, entity["identity"]["name"])
                if key in by_named:
                    raise ValueError(f"Duplicate named source record {key}")
                by_named[key] = (name, entity, sha(raw))
            elif entity["identity"].get("global_id") in ENTITIES:
                source_id = entity["identity"]["global_id"]
                if source_id in by_id:
                    raise ValueError("Duplicate source ID")
                by_id[source_id] = (name, entity, sha(raw))
        if set(by_id) != set(ENTITIES):
            raise ValueError("Missing scoped entity source ID")
        rows = []
        projectiles = {}
        named_rows = []
        def exact_link(row: dict, column: str, target_name: str, target_table: str) -> None:
            references = [ref for ref in row["reference_candidates"]
                          if ref["source"]["source_column"] == column and ref["raw_value"] == target_name]
            if len(references) != 1 or references[0]["candidate_target_tables"].get(target_name) != [target_table]:
                raise ValueError(f"Missing exact {column} -> {target_table} link at row {row['csv_row']}")
        for source_id, (folder, expected_name) in ENTITIES.items():
            path, entity, entity_sha = by_id[source_id]
            identity = entity["identity"]
            table = "characters.csv" if folder == "troops" else "buildings.csv"
            marker = "VisualLevel" if folder == "troops" else "BuildingLevel"
            if identity["source_table"] != table or identity["name"] != expected_name or not path.startswith(folder + "/"):
                raise ValueError(f"Source identity mismatch for {source_id}")
            for row in entity["rows"]:
                level = row["explicit_level_markers"][marker]
                fields = row["raw_fields"]
                if source_id == 1000001 and level == 1:
                    for column, target_name in (("SecondaryTargetingClass", "Resource"),
                                                ("ActivatedCombatAddBuildingClass", "Defense")):
                        if fields.get(column) != target_name or ("building_classes", target_name) not in by_named:
                            raise ValueError(f"Unexpected Town Hall {column} at buildings.csv:{row['csv_row']}")
                        exact_link(row, column, target_name, "building_classes.csv")
                if source_id == 1000001 and 12 <= level <= 17:
                    weapon_name = fields.get("Weapon", "")
                    if weapon_name != f"Townhall{level}":
                        raise ValueError(f"Unexpected Town Hall weapon at buildings.csv:{row['csv_row']}")
                    exact_link(row, "Weapon", weapon_name, "weapons.csv")
                projectile_name = fields.get("Projectile", "")
                join = "none"
                if projectile_name:
                    references = [r for r in row["reference_candidates"] if r["source"]["source_column"] == "Projectile" and r["raw_value"] == projectile_name]
                    if len(references) != 1:
                        raise ValueError(f"Missing exact projectile reference at {table}:{row['csv_row']}")
                    candidates = references[0]["candidate_target_tables"].get(projectile_name, [])
                    if candidates == ["projectiles.csv"]:
                        join = "exact-projectiles"
                    elif source_id == 1000008 and candidates == ["capital_projectiles.csv", "projectiles.csv"]:
                        # Reviewed, scoped override: a Home Village buildings.csv Cannon uses
                        # Home Village projectiles.csv. Capital remains a distinct unsupported mode.
                        join = "policy-home-village-projectiles"
                    else:
                        raise ValueError(f"Ambiguous projectile target at {table}:{row['csv_row']}: {candidates}")
                    if projectile_name not in by_projectile_name:
                        raise ValueError(f"Missing projectile record {projectile_name}")
                    projectile_path, projectile, projectile_sha = by_projectile_name[projectile_name]
                    if projectile["identity"]["source_table"] != "projectiles.csv" or len(projectile["rows"]) != 1:
                        raise ValueError(f"Unexpected projectile shape: {projectile_name}")
                    projectile_row = projectile["rows"][0]
                    projectiles[projectile_name] = {
                        "name": projectile_name, "source_table": "projectiles.csv",
                        "source_record": projectile_path, "source_sha256": projectile_sha,
                        "csv_row": projectile_row["csv_row"],
                        "raw": {field: projectile_row["raw_fields"].get(field, "") for field in PROJECTILE_FIELDS},
                    }
                rows.append({
                    "source_table": table, "source_id": source_id, "name": expected_name,
                    "level": level, "csv_row": row["csv_row"], "source_record": path,
                    "source_sha256": entity_sha, "projectile_join": join,
                    "raw": {field: fields.get(field, "") for field in RAW_FIELDS},
                })
        for folder, names in (("weapons", TOWN_HALL_WEAPONS), ("spells", TOWN_HALL_SPELLS)):
            table = f"{folder}.csv"
            for expected_name in names:
                key = (folder, expected_name)
                if key not in by_named:
                    raise ValueError(f"Missing named combat source {key}")
                path, entity, entity_sha = by_named[key]
                identity = entity["identity"]
                if identity["source_table"] != table or not path.startswith(folder + "/"):
                    raise ValueError(f"Named source identity mismatch for {key}")
                for row in entity["rows"]:
                    fields = row["raw_fields"]
                    links = {}
                    for column, target_table in (("Projectile", "projectiles.csv"),
                                                 ("DieDamageSpell", "spells.csv"),
                                                 ("HitSpell", "spells.csv")):
                        target_name = fields.get(column, "")
                        if target_name:
                            exact_link(row, column, target_name, target_table)
                            if target_table == "projectiles.csv" and target_name not in by_projectile_name:
                                raise ValueError(f"Missing linked projectile {target_name}")
                            if target_table == "spells.csv" and ("spells", target_name) not in by_named:
                                raise ValueError(f"Missing linked spell {target_name}")
                            links[column] = target_name
                    named_rows.append({
                        "source_table": table,
                        "source_id": identity.get("global_id") or 0,
                        "name": expected_name,
                        "level": row["explicit_level_markers"]["Level"],
                        "csv_row": row["csv_row"],
                        "source_record": path,
                        "source_sha256": entity_sha,
                        "raw": fields,
                        "typed_links": links,
                    })
        for expected_name in TOWN_HALL_CLASSES:
            key = ("building_classes", expected_name)
            path, entity, entity_sha = by_named[key]
            if entity["identity"]["source_table"] != "building_classes.csv" or len(entity["rows"]) != 1:
                raise ValueError(f"Unexpected Town Hall class source {key}")
            row = entity["rows"][0]
            named_rows.append({
                "source_table": "building_classes.csv", "source_id": 0,
                "name": expected_name, "level": 0, "csv_row": row["csv_row"],
                "source_record": path, "source_sha256": entity_sha,
                "raw": row["raw_fields"], "typed_links": {},
            })
        th17_projectile_name = "TH17CannonProjectile"
        if th17_projectile_name not in by_projectile_name:
            raise ValueError("Missing TH17 projectile source")
        projectile_path, projectile, projectile_sha = by_projectile_name[th17_projectile_name]
        projectile_row = projectile["rows"][0]
        exact_link(projectile_row, "HitSpell", "TH17WeaponAreaDamage", "spells.csv")
        projectiles[th17_projectile_name] = {
            "name": th17_projectile_name, "source_table": "projectiles.csv",
            "source_record": projectile_path, "source_sha256": projectile_sha,
            "csv_row": projectile_row["csv_row"],
            "raw": projectile_row["raw_fields"],
        }
    payload = {
        "format": "clash-battle-engine-combat-source-v2",
        "apk_version": "18.600.5", "logic_data_version": "18.600.3",
        "archive_sha256": PINNED_SHA256,
        "rows": rows,
        "named_rows": named_rows,
        "projectiles": [projectiles[name] for name in sorted(projectiles)],
    }
    encoded = json.dumps(payload, separators=(",", ":"), ensure_ascii=True)
    chunks = [encoded[i:i + 12000] for i in range(0, len(encoded), 12000)]
    literals = ['R"CBE_SOURCE(' + chunk + ')CBE_SOURCE"' for chunk in chunks]
    return ("// Generated by tools/generate_combat_source.py from the pinned archive.\n"
            "static const std::string kGeneratedCombatSource = std::string(" + literals[0] + ")"
            + "".join(" +\n" + literal for literal in literals[1:]) + ";\n").encode("utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    expected = build()
    if args.check:
        if not OUTPUT.is_file() or OUTPUT.read_bytes() != expected:
            raise SystemExit("generated combat source is missing or stale")
        print("Pinned combat source rows verified")
    else:
        OUTPUT.write_bytes(expected)
        print(f"Wrote {OUTPUT.relative_to(ROOT)} ({len(expected)} bytes)")


if __name__ == "__main__":
    main()
