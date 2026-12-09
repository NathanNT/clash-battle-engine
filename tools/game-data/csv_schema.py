"""Shared parser for decoded Supercell CSV tables with optional title preambles."""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path


SOURCE_TYPES = {"String", "int", "boolean", "float", ""}


@dataclass
class DecodedTable:
    path: Path
    preamble: list[list[str]]
    columns: list[str]
    source_types: list[str]
    rows: list[list[str]]
    key_index: int

    @property
    def key_column(self) -> str:
        return self.columns[self.key_index]


def read_decoded_table(path: Path) -> DecodedTable:
    with path.open("r", encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.reader(stream))
    if len(rows) < 2:
        raise ValueError(f"table lacks schema rows: {path}")

    for type_index in range(1, len(rows)):
        columns, source_types = rows[type_index - 1], rows[type_index]
        if len(columns) != len(source_types):
            continue
        if "Name" not in columns or not all(value in SOURCE_TYPES for value in source_types):
            continue
        key_index = columns.index("Name")
        if source_types[key_index] != "String":
            continue
        data = rows[type_index + 1 :]
        malformed = [
            row_number
            for row_number, row in enumerate(data, start=type_index + 2)
            if len(row) != len(columns)
        ]
        if malformed:
            raise ValueError(f"row width mismatch in {path}: {malformed[:5]}")
        return DecodedTable(
            path=path,
            preamble=rows[: type_index - 1],
            columns=columns,
            source_types=source_types,
            rows=data,
            key_index=key_index,
        )
    raise ValueError(f"could not locate typed Name schema in {path}")
