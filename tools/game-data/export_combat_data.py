#!/usr/bin/env python3
"""Export decoded logic tables without inventing native game semantics.

The exporter is intentionally lossless at the CSV-cell level.  It records raw
continuation rows and conservative exact-name reference candidates, but never
applies inheritance, chooses an ambiguous target table, or coerces source
values into simulator units.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from collections import defaultdict
from pathlib import Path
from typing import Iterable

from csv_schema import DecodedTable, read_decoded_table


NUMERIC_TOKEN = re.compile(r"^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$")


def table_name(path: Path) -> str:
    return path.name.removesuffix(".decoded")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def dump_jsonl(path: Path, records: Iterable[dict[str, object]]) -> int:
    count = 0
    with path.open("w", encoding="utf-8", newline="\n") as stream:
        for record in records:
            stream.write(json.dumps(record, separators=(",", ":"), ensure_ascii=False))
            stream.write("\n")
            count += 1
    return count


def require_unique_columns(table: DecodedTable) -> None:
    duplicates = sorted({name for name in table.columns if table.columns.count(name) > 1})
    if duplicates:
        raise ValueError(f"duplicate columns in {table.path}: {duplicates}")


def row_fields(table: DecodedTable, row: list[str]) -> dict[str, str]:
    return dict(zip(table.columns, row, strict=True))


def relation_candidate(raw: str, key_index: dict[str, set[str]]) -> dict[str, object] | None:
    value = raw.strip()
    if not value:
        return None
    if value in key_index:
        return {
            "representation": "exact-scalar",
            "tokens": [value],
            "candidate_target_tables": {value: sorted(key_index[value])},
        }
    for delimiter, representation in ((",", "complete-comma-list"), (";", "complete-semicolon-list")):
        if delimiter not in value:
            continue
        tokens = [token.strip() for token in value.split(delimiter) if token.strip()]
        if tokens and all(token in key_index for token in tokens):
            return {
                "representation": representation,
                "tokens": tokens,
                "candidate_target_tables": {
                    token: sorted(key_index[token]) for token in tokens
                },
            }
    return None


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Export raw Combat/RL data and conservative reference candidates"
    )
    parser.add_argument("inputs", nargs="+", type=Path, help="*.csv.decoded files")
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--apk-version", required=True)
    parser.add_argument("--apk-version-code", required=True)
    parser.add_argument("--apk-sha256", required=True)
    parser.add_argument("--content-version", required=True)
    parser.add_argument("--content-root-sha1", required=True)
    args = parser.parse_args()

    tables: list[tuple[str, DecodedTable]] = []
    for path in sorted(args.inputs):
        table = read_decoded_table(path)
        require_unique_columns(table)
        tables.append((table_name(path), table))
    if not tables:
        raise ValueError("at least one decoded table is required")

    key_index: dict[str, set[str]] = defaultdict(set)
    for name, table in tables:
        for row in table.rows:
            key = row[table.key_index]
            if key and not NUMERIC_TOKEN.fullmatch(key):
                key_index[key].add(name)

    output_dir: Path = args.output_dir
    output_dir.mkdir(parents=True, exist_ok=True)

    schema_records: list[dict[str, object]] = []
    entity_records: list[dict[str, object]] = []
    relation_records: list[dict[str, object]] = []
    for name, table in tables:
        schema_records.append(
            {
                "table": name,
                "decoded_sha256": sha256(table.path),
                "preamble_rows": table.preamble,
                "key_column": table.key_column,
                "key_column_index": table.key_index,
                "columns": [
                    {"name": column, "source_type": source_type}
                    for column, source_type in zip(table.columns, table.source_types, strict=True)
                ],
            }
        )

        previous_record_name: str | None = None
        first_data_csv_row = len(table.preamble) + 3
        for data_index, row in enumerate(table.rows):
            raw_name = row[table.key_index]
            role = "record-start" if raw_name else "continuation"
            if raw_name:
                previous_record_name = raw_name
            source_row = first_data_csv_row + data_index
            fields = row_fields(table, row)
            entity_records.append(
                {
                    "source": {
                        "table": name,
                        "decoded_file": table.path.name,
                        "csv_row": source_row,
                        "key_column": table.key_column,
                        "raw_name": raw_name,
                        "row_role": role,
                        "preceding_record_name": previous_record_name if not raw_name else None,
                    },
                    "raw_fields": fields,
                }
            )
            for column_index, (column, source_type) in enumerate(
                zip(table.columns, table.source_types, strict=True)
            ):
                if column_index == table.key_index or source_type != "String":
                    continue
                candidate = relation_candidate(row[column_index], key_index)
                if candidate is None:
                    continue
                relation_records.append(
                    {
                        "source": {
                            "table": name,
                            "csv_row": source_row,
                            "raw_name": raw_name,
                            "row_role": role,
                            "source_column": column,
                        },
                        "raw_value": row[column_index],
                        **candidate,
                        "status": "exact-key-candidate",
                    }
                )

    entity_count = dump_jsonl(output_dir / "entities.jsonl", entity_records)
    relation_count = dump_jsonl(output_dir / "reference-candidates.jsonl", relation_records)
    (output_dir / "schemas.json").write_text(
        json.dumps(schema_records, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    manifest = {
        "format": "coc-combat-raw-export-v1",
        "provenance": {
            "apk_version": args.apk_version,
            "apk_version_code": args.apk_version_code,
            "apk_sha256": args.apk_sha256.lower(),
            "content_version": args.content_version,
            "content_root_sha1": args.content_root_sha1.lower(),
        },
        "input_table_count": len(tables),
        "entity_row_count": entity_count,
        "reference_candidate_count": relation_count,
        "semantics": {
            "continuation_handling": "raw cells retained; preceding_record_name is structural context only",
            "reference_handling": "exact scalar or complete comma-list candidates only; ambiguous targets retained",
            "value_coercion": "none",
            "native_rules": "not represented",
        },
    }
    (output_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"exported {entity_count} raw rows and {relation_count} reference candidates "
        f"from {len(tables)} tables"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
