#!/usr/bin/env python3
"""Materialize the verified raw logic export as one lossless JSON per entity.

This is an offline, mechanical projection. It does not infer continuation-row
inheritance, select an ambiguous reference, or implement native combat rules.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import shutil
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_RAW = PROJECT_ROOT / "extracts/derived/game-data-18.600.5/combat-raw-export"
DEFAULT_ASSETS = PROJECT_ROOT / "extracts/derived/game-data-18.600.5/asset-catalog"
DEFAULT_OUTPUT = PROJECT_ROOT / "game_database"
FOLDER_ALIASES = {"characters": "troops", "capital_characters": "capital_troops"}
LEVEL_MARKERS = {
    "BuildingLevel", "VisualLevel", "Level", "TroopLevel", "SpellLevel",
    "HeroLevel", "PetLevel",
}
ASSET_SYMBOL_COLUMN = re.compile(r"SWF|ExportName|Icon|Effect|Sound|Image|Texture|Animation", re.I)


def load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def read_jsonl(path: Path):
    with path.open(encoding="utf-8") as stream:
        for line_number, line in enumerate(stream, 1):
            if line.strip():
                try:
                    yield json.loads(line)
                except json.JSONDecodeError as error:
                    raise ValueError(f"{path}:{line_number}: {error}") from error


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")


def folder_for(table: str) -> str:
    if not table.endswith(".csv") or not re.fullmatch(r"[a-z0-9_]+\.csv", table):
        raise ValueError(f"unexpected table name: {table!r}")
    stem = table.removesuffix(".csv")
    return FOLDER_ALIASES.get(stem, stem)


def filename_for(table: str, name: str, global_id: int | None) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")[:72] or "entity"
    discriminator = hashlib.sha256(f"{table}\0{name}".encode()).hexdigest()[:10]
    prefix = f"{global_id}-" if global_id is not None else ""
    return f"{prefix}{slug}-{discriminator}.json"


def parse_scalar(raw: str, source_type: str) -> Any:
    if source_type == "int":
        return int(raw)
    if source_type == "float":
        value = float(raw)
        if not math.isfinite(value):
            raise ValueError(f"non-finite float: {raw!r}")
        return value
    if source_type == "boolean":
        if raw not in ("TRUE", "FALSE"):
            raise ValueError(f"unexpected boolean: {raw!r}")
        return raw == "TRUE"
    raise ValueError(f"not a mechanically typed scalar: {source_type!r}")


def exact_asset_tokens(raw: str, assets: dict[str, dict[str, Any]]) -> list[str]:
    if raw in assets:
        return [raw]
    tokens = [part.strip() for part in raw.split(",")]
    if len(tokens) > 1 and all(token in assets for token in tokens):
        return tokens
    return []


def materialize_row(
    row: dict[str, Any],
    column_types: dict[str, str],
    assets: dict[str, dict[str, Any]],
    references: list[dict[str, Any]],
) -> dict[str, Any]:
    source = row["source"]
    fields = row["raw_fields"]
    if set(fields) != set(column_types):
        raise ValueError(f"schema/row fields disagree at {source['table']}:{source['csv_row']}")
    parsed: dict[str, Any] = {}
    markers: dict[str, Any] = {}
    asset_paths: list[dict[str, Any]] = []
    asset_symbols: list[dict[str, str]] = []
    for column, raw in fields.items():
        if not raw:
            continue
        source_type = column_types[column]
        if source_type in ("int", "float", "boolean"):
            parsed[column] = parse_scalar(raw, source_type)
        if column in LEVEL_MARKERS:
            markers[column] = parsed.get(column, raw)
        for path in exact_asset_tokens(raw, assets):
            catalogue = assets[path]
            asset_paths.append({
                "source_column": column,
                "path": path,
                "fingerprint_sha1": catalogue["fingerprint_sha1"],
                "deferred": catalogue["defer"],
                "join_basis": "exact value in fingerprint asset catalogue",
            })
        if ASSET_SYMBOL_COLUMN.search(column):
            asset_symbols.append({"source_column": column, "raw_value": raw})
    return {
        "csv_row": source["csv_row"],
        "row_role": source["row_role"],
        "explicit_level_markers": markers,
        "raw_fields": fields,
        "parsed_scalar_fields": parsed,
        "exact_asset_paths": asset_paths,
        "asset_symbols_unresolved": asset_symbols,
        "reference_candidates": references,
    }


def build(raw_dir: Path, asset_dir: Path, output: Path) -> dict[str, Any]:
    if (output / "manifest.json").exists():
        raise FileExistsError(f"{output / 'manifest.json'} exists; use a fresh output directory")
    raw_manifest = load_json(raw_dir / "manifest.json")
    asset_manifest = load_json(asset_dir / "manifest.json")
    schemas = load_json(raw_dir / "schemas.json")
    schema_by_table = {schema["table"]: schema for schema in schemas}
    if len(schema_by_table) != len(schemas):
        raise ValueError("duplicate table schema")
    assets = {record["fingerprint_path"]: record for record in read_jsonl(asset_dir / "fingerprint-assets.jsonl")}
    if len(assets) != asset_manifest["fingerprint"]["file_count"]:
        raise ValueError("fingerprint asset count mismatch")
    reference_index: dict[tuple[str, int], list[dict[str, Any]]] = defaultdict(list)
    for reference in read_jsonl(raw_dir / "reference-candidates.jsonl"):
        source = reference["source"]
        reference_index[(source["table"], source["csv_row"])].append(reference)
    if sum(map(len, reference_index.values())) != raw_manifest["reference_candidate_count"]:
        raise ValueError("reference candidate count mismatch")

    output.mkdir(parents=True, exist_ok=True)
    schema_dir = output / "schemas" / "tables"
    for table, schema in schema_by_table.items():
        write_json(schema_dir / f"{table.removesuffix('.csv')}.json", schema)
        (output / folder_for(table)).mkdir(parents=True, exist_ok=True)
    asset_output = output / "assets" / "fingerprint-catalogue.jsonl"
    asset_output.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(asset_dir / "fingerprint-assets.jsonl", asset_output)

    counts: Counter[str] = Counter()
    row_count = 0
    ref_count = 0
    exact_asset_count = 0
    seen_paths: set[Path] = set()
    current: dict[str, Any] | None = None
    digest = hashlib.sha256()

    def flush(entity: dict[str, Any] | None) -> None:
        nonlocal exact_asset_count
        if entity is None:
            return
        table = entity["identity"]["source_table"]
        folder = folder_for(table)
        identity = entity["identity"]
        path = output / folder / filename_for(table, identity["name"], identity["global_id"])
        if path in seen_paths:
            raise ValueError(f"entity filename collision: {path}")
        seen_paths.add(path)
        exact_asset_count += sum(len(row["exact_asset_paths"]) for row in entity["rows"])
        write_json(path, entity)
        digest.update(path.relative_to(output).as_posix().encode() + b"\0")
        digest.update(bytes.fromhex(sha256(path)))
        counts[table] += 1

    for source_row in read_jsonl(raw_dir / "entities.jsonl"):
        source = source_row["source"]
        table = source["table"]
        schema = schema_by_table.get(table)
        if schema is None:
            raise ValueError(f"row has no table schema: {table}")
        if source["row_role"] == "record-start":
            flush(current)
            name = source["raw_name"]
            if not name:
                raise ValueError(f"record start has no name: {table}:{source['csv_row']}")
            raw_id = source_row["raw_fields"].get("GlobalID", "")
            global_id = int(raw_id) if raw_id else None
            current = {
                "schema_version": "game-database-entity-v1",
                "identity": {
                    "source_table": table,
                    "name": name,
                    "global_id": global_id,
                    "record_start_csv_row": source["csv_row"],
                },
                "provenance": {
                    **raw_manifest["provenance"],
                    "decoded_table_sha256": schema["decoded_sha256"],
                    "table_schema": f"../schemas/tables/{table.removesuffix('.csv')}.json",
                    "raw_export_format": raw_manifest["format"],
                },
                "rows": [],
                "interpretation": {
                    "raw_fields": "direct decoded CSV cells; blanks preserved",
                    "parsed_scalar_fields": "mechanical parsing using declared CSV source types only",
                    "continuation_rows": "structural grouping only; no inheritance or defaults applied",
                    "reference_candidates": "exact string/list matches, not confirmed native foreign keys",
                    "exact_asset_paths": "direct equality to fingerprint path; native lookup not established",
                    "asset_symbols_unresolved": "raw named symbols, not resolved file paths",
                    "native_combat_semantics": "not established by this database",
                },
            }
        elif source["row_role"] == "continuation":
            if current is None or current["identity"]["source_table"] != table or current["identity"]["name"] != source["preceding_record_name"]:
                raise ValueError(f"orphan or misgrouped continuation at {table}:{source['csv_row']}")
        else:
            raise ValueError(f"unknown row role: {source['row_role']}")
        assert current is not None
        row_references = reference_index.pop((table, source["csv_row"]), [])
        ref_count += len(row_references)
        column_types = {column["name"]: column["source_type"] for column in schema["columns"]}
        current["rows"].append(materialize_row(source_row, column_types, assets, row_references))
        row_count += 1
    flush(current)
    if reference_index:
        raise ValueError(f"{sum(map(len, reference_index.values()))} unassigned reference candidates")
    if row_count != raw_manifest["entity_row_count"] or ref_count != raw_manifest["reference_candidate_count"]:
        raise ValueError("materialized row or reference count mismatch")
    if len(schema_by_table) != raw_manifest["input_table_count"]:
        raise ValueError("source table count mismatch")

    manifest = {
        "format": "game-database-v1",
        "provenance": raw_manifest["provenance"],
        "source_files": {
            "entities_jsonl_sha256": sha256(raw_dir / "entities.jsonl"),
            "references_jsonl_sha256": sha256(raw_dir / "reference-candidates.jsonl"),
            "schemas_json_sha256": sha256(raw_dir / "schemas.json"),
            "fingerprint_catalogue_sha256": sha256(asset_output),
        },
        "counts": {
            "tables": len(schema_by_table),
            "tables_with_entities": len(counts),
            "empty_tables": sorted(set(schema_by_table) - set(counts)),
            "entities": sum(counts.values()),
            "physical_rows": row_count,
            "reference_candidates": ref_count,
            "exact_asset_path_occurrences": exact_asset_count,
            "fingerprint_assets": len(assets),
        },
        "table_folders": {table: folder_for(table) for table in sorted(schema_by_table)},
        "entities_sha256": digest.hexdigest(),
        "semantics": {
            "no_inherited_blank_values": True,
            "no_speculative_reference_resolution": True,
            "no_speculative_asset_lookup": True,
            "no_native_combat_rule_claim": True,
        },
    }
    write_json(output / "manifest.json", manifest)
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW)
    parser.add_argument("--asset-dir", type=Path, default=DEFAULT_ASSETS)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    result = build(args.raw_dir, args.asset_dir, args.output_dir)
    print(json.dumps({"output": str(args.output_dir), "counts": result["counts"], "entities_sha256": result["entities_sha256"]}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
