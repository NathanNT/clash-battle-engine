#!/usr/bin/env python3
"""Build a version-pinned, lossless JSON Clash Layout (.jcl) document.

The original resolver record remains intact. Entity definitions are joined by
exact source table and GlobalID, not by a guessed level or link prefix.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator



ROOT = Path(__file__).resolve().parents[2]
DATABASE = ROOT / "game_database"
DATABASE_19 = ROOT / "extracts/derived/game-data-19.32.4/game_database"
RUNTIME_ALIASES_19 = Path(__file__).with_name("runtime-aliases-19.32.4.json")
RESOLVER_SCHEMA = ROOT / "analysis" / "schemas" / "village-layout.schema.json"
JCL_SCHEMA = ROOT / "analysis" / "schemas" / "jcl-layout.schema.json"


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _validate(value: dict[str, Any], schema_path: Path, label: str) -> None:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    errors = sorted(Draft202012Validator(schema).iter_errors(value), key=lambda error: str(error.path))
    if errors:
        raise ValueError(f"{label} failed schema validation: " + "; ".join(error.message for error in errors))


def _definition(table: str, global_id: int, name: str | None, database: Path,
                manifest: dict[str, Any], alias: dict[str, Any] | None) -> dict[str, Any]:
    folder = manifest["table_folders"].get(table + ".csv")
    if not isinstance(folder, str):
        raise ValueError(f"no database folder for source table {table!r}")
    candidates = sorted((database / folder).glob(f"{global_id}-*.json"))
    runtime_alias = None
    if not candidates and alias is not None and alias["source_table"] == table + ".csv" and alias["name"] == name:
        runtime_alias = alias
        candidates = [database / folder / Path(runtime_alias["entity_path"]).name]
    if len(candidates) != 1:
        raise ValueError(f"expected one definition for {table}:{global_id}; found {len(candidates)}")
    path = candidates[0]
    entity = json.loads(path.read_text(encoding="utf-8"))
    identity = entity.get("identity", {})
    expected_entity_id = None if runtime_alias is not None else global_id
    if identity.get("source_table") != table + ".csv" or identity.get("global_id") != expected_entity_id:
        raise ValueError(f"database identity disagrees with {table}:{global_id}")
    if identity.get("name") != name:
        raise ValueError(f"database name disagrees with resolver record for {table}:{global_id}")
    if entity.get("provenance", {}).get("apk_sha256") != manifest["provenance"]["apk_sha256"]:
        raise ValueError(f"database APK provenance disagrees for {table}:{global_id}")
    if runtime_alias is not None and entity["provenance"].get("decoded_table_sha256") != runtime_alias["evidence"]["decoded_table_sha256"]:
        raise ValueError(f"database table hash disagrees with runtime alias for {table}:{global_id}")
    result = {
        "source_path": path.relative_to(ROOT).as_posix(),
        "source_sha256": _sha256(path),
        "entity": entity,
    }
    if runtime_alias is not None:
        result["runtime_alias"] = runtime_alias
    return result


def _placement_with_alias(placement: dict[str, Any], alias: dict[str, Any]) -> dict[str, Any]:
    return {
        **placement,
        "kind": alias["kind"],
        "data": {**placement["data"], "table": alias["source_table"].removesuffix(".csv"), "name": alias["name"]},
    }


def database_for_record(record: dict[str, Any]) -> Path:
    return DATABASE_19 if record.get("provenance", {}).get("apk_version") == "19.32.4" else DATABASE


def build_jcl(record: dict[str, Any], database: Path = DATABASE) -> dict[str, Any]:
    """Enrich one validated resolver record without changing its evidence."""
    _validate(record, RESOLVER_SCHEMA, "resolver record")
    database = database.resolve()
    manifest_path = database / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    provenance = record["provenance"]
    db_provenance = manifest["provenance"]
    for field in ("apk_version", "apk_sha256", "content_version"):
        if str(provenance[field]).lower() != str(db_provenance[field]).lower():
            raise ValueError(f"resolver/database {field} mismatch")
    if str(provenance["apk_version_code"]) != str(db_provenance["apk_version_code"]):
        raise ValueError("resolver/database apk_version_code mismatch")
    aliases_path = database / "runtime_global_id_aliases.json"
    if provenance["apk_version"] == "19.32.4" and not aliases_path.is_file():
        aliases_path = RUNTIME_ALIASES_19
    catalog = json.loads(aliases_path.read_text(encoding="utf-8"))
    if catalog["apk_sha256"] != provenance["apk_sha256"] or catalog["content_version"] != provenance["content_version"]:
        raise ValueError("runtime aliases do not match the capture APK and content version")
    aliases = {alias["runtime_global_id"]: alias for alias in catalog["aliases"]}
    if len(aliases) != len(catalog["aliases"]):
        raise ValueError("runtime alias GlobalIDs must be unique")

    definitions: dict[str, Any] = {}
    layout = None
    if record["resolution"]["status"] == "resolved":
        village = record["village"]
        layout = {
            "width": village["layout"].get("width"),
            "height": village["layout"].get("height"),
            "town_hall_level": village.get("town_hall_level"),
            "objects": [],
        }
        for index, original in enumerate(village["layout"]["objects"]):
            placement = copy.deepcopy(original)
            alias = aliases.get(placement["data"]["global_id"])
            if placement["data"]["table"] == "runtime_unmapped" and alias is not None and "kind" in alias:
                placement = _placement_with_alias(placement, alias)
            data = placement["data"]
            table, global_id = data["table"], data["global_id"]
            key = f"{table}:{global_id}"
            if table == "runtime_unmapped":
                placement["record_index"] = index
                placement["definition_key"] = None
                layout["objects"].append(placement)
                continue
            if key not in definitions:
                definitions[key] = _definition(table, global_id, data.get("name"), database, manifest, alias)
            placement["record_index"] = index
            placement["definition_key"] = key
            layout["objects"].append(placement)

    result = {
        "jcl_version": "1.0",
        "format": "json-clash-layout",
        "provenance": {
            "source_apk_sha256": provenance["apk_sha256"],
            "source_content_version": provenance["content_version"],
            "database_manifest_sha256": _sha256(manifest_path),
            "database_runtime_aliases_sha256": _sha256(aliases_path),
        },
        "input": copy.deepcopy(record["input"]),
        "resolution": copy.deepcopy(record["resolution"]),
        "layout": layout,
        "definitions": definitions,
        "field_provenance": {
            "layout.objects[].data.global_id": "directly observed in official response plaintext; exact GlobalID join",
            "layout.objects[].data.name/table": "exact CSV GlobalID join or separately verified native-name runtime alias to a packaged no-GlobalID table",
            "layout.objects[].x/y": "observed native publication, cross-checked with plaintext position bytes",
            "layout.objects[].level/orientation/state": "unknown unless source resolver record independently proves a value",
            "definitions": "version-pinned packaged game data; rows are possible configurations, not observed placement levels",
            "source_resolution": "unaltered original resolver record including unknown fields and raw evidence",
        },
        "source_resolution": copy.deepcopy(record),
    }
    validate_jcl(result)
    return result


def validate_jcl(jcl: dict[str, Any]) -> None:
    _validate(jcl, JCL_SCHEMA, "JCL")
    _validate(jcl["source_resolution"], RESOLVER_SCHEMA, "resolver record")
    source = jcl["source_resolution"]
    if jcl["input"] != source["input"] or jcl["resolution"] != source["resolution"]:
        raise ValueError("JCL input/resolution differs from source record")
    if source["resolution"]["status"] != "resolved":
        if jcl["layout"] is not None or jcl["definitions"]:
            raise ValueError("unresolved JCL must not contain a layout or definitions")
        return
    source_objects = source["village"]["layout"]["objects"]
    if jcl["layout"] is None:
        raise ValueError("resolved JCL has no layout")
    objects = jcl["layout"]["objects"]
    if len(objects) != len(source_objects):
        raise ValueError("JCL placement count differs from source")
    for index, (placement, original) in enumerate(zip(objects, source_objects, strict=True)):
        if placement.get("record_index") != index:
            raise ValueError(f"JCL placement {index} is out of order")
        definition_key = placement.get("definition_key")
        definition = jcl["definitions"].get(definition_key, {})
        alias = definition.get("runtime_alias")
        expected = original
        if original["data"]["table"] == "runtime_unmapped" and alias is not None and "kind" in alias:
            expected = _placement_with_alias(original, alias)
        stripped = {key: value for key, value in placement.items() if key not in ("record_index", "definition_key")}
        if stripped != expected:
            raise ValueError(f"JCL placement {index} differs from source")
        data = expected["data"]
        key = f"{data['table']}:{data['global_id']}"
        if data["table"] == "runtime_unmapped":
            if definition_key is not None:
                raise ValueError(f"JCL unmapped placement {index} has a fabricated definition")
            continue
        if definition_key != key or not definition:
            raise ValueError(f"JCL placement {index} has no exact definition")
        identity = definition["entity"]["identity"]
        if identity.get("source_table") != data["table"] + ".csv" or identity.get("name") != data["name"]:
            raise ValueError(f"JCL definition {key} identity differs from placement")
        if alias is None and identity.get("global_id") != data["global_id"]:
            raise ValueError(f"JCL definition {key} GlobalID differs from placement")
        if alias is not None and (identity.get("global_id") is not None or alias["runtime_global_id"] != data["global_id"]
                                  or alias["source_table"] != identity["source_table"] or alias["name"] != identity["name"]):
            raise ValueError(f"JCL runtime alias {key} differs from placement")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("resolver_record", type=Path, help="schema-valid resolver JSON from the official process")
    destination = parser.add_mutually_exclusive_group(required=True)
    destination.add_argument("--output", type=Path, help="output .jcl file")
    destination.add_argument("--validate-input", action="store_true", help="check the import schema without game data")
    parser.add_argument("--database", type=Path)
    args = parser.parse_args()
    record = json.loads(args.resolver_record.read_text(encoding="utf-8"))
    if args.validate_input:
        _validate(record, RESOLVER_SCHEMA, "resolver record")
        print(f"Validated layout input: {args.resolver_record.name}")
        return 0
    if args.output.suffix.lower() != ".jcl":
        parser.error("--output must end in .jcl")
    jcl = build_jcl(record, args.database or database_for_record(record))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(jcl, indent=2, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
