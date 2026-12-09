#!/usr/bin/env python3
"""Validate and catalogue Clash of Clans ``.scindex`` files.

The indexes contain a shared UUID table, optional filename aliases, and named
groups of records. A record can carry a name block and one or more FlatBuffers.
The 19.32.4 indexes encode per-buffer padding in the length word. This tool
validates boundaries without assigning semantics to unknown fields.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import struct
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO


class FormatError(ValueError):
    """Raised when an index violates the measured container grammar."""


@dataclass
class Reader:
    stream: BinaryIO
    size: int

    @property
    def offset(self) -> int:
        return self.stream.tell()

    def read(self, size: int) -> bytes:
        if size > self.size - self.offset:
            raise FormatError(
                f"truncated at 0x{self.offset:x}: needed {size} bytes, "
                f"got {self.size - self.offset}"
            )
        data = self.stream.read(size)
        if len(data) != size:
            raise FormatError(
                f"truncated at 0x{self.offset - len(data):x}: "
                f"needed {size} bytes, got {len(data)}"
            )
        return data

    def u8(self) -> int:
        return self.read(1)[0]

    def u32(self) -> int:
        return struct.unpack("<I", self.read(4))[0]

    def u64(self) -> int:
        return struct.unpack("<Q", self.read(8))[0]

    def text(self, size: int) -> str:
        try:
            return self.read(size).decode("utf-8")
        except UnicodeDecodeError as error:
            raise FormatError(f"invalid UTF-8 at 0x{self.offset - size:x}") from error


def inspect_flatbuffer(data: bytes) -> dict[str, object]:
    """Validate the root table of a non-size-prefixed FlatBuffer."""

    if len(data) < 8:
        raise FormatError("FlatBuffer is shorter than its root header")
    root_offset = struct.unpack_from("<I", data, 0)[0]
    if root_offset + 4 > len(data):
        raise FormatError(f"FlatBuffer root offset {root_offset} is out of range")

    vtable_distance = struct.unpack_from("<i", data, root_offset)[0]
    if vtable_distance <= 0 or vtable_distance > root_offset:
        raise FormatError(f"invalid FlatBuffer vtable distance {vtable_distance}")
    vtable_offset = root_offset - vtable_distance
    if vtable_offset + 4 > len(data):
        raise FormatError("truncated FlatBuffer vtable header")

    vtable_size, object_size = struct.unpack_from("<HH", data, vtable_offset)
    if vtable_size < 4 or vtable_size % 2:
        raise FormatError(f"invalid FlatBuffer vtable size {vtable_size}")
    if vtable_offset + vtable_size > len(data):
        raise FormatError("FlatBuffer vtable exceeds record boundary")
    if root_offset + object_size > len(data):
        raise FormatError("FlatBuffer root object exceeds record boundary")

    field_offsets = list(
        struct.unpack_from(
            f"<{(vtable_size - 4) // 2}H", data, vtable_offset + 4
        )
    )
    if any(offset >= object_size for offset in field_offsets if offset):
        raise FormatError("FlatBuffer field offset exceeds root object")

    field_details: list[dict[str, object]] = []
    for index, field_offset in enumerate(field_offsets):
        if not field_offset:
            continue
        location = root_offset + field_offset
        available = root_offset + object_size - location
        detail: dict[str, object] = {
            "index": index,
            "object_offset": field_offset,
            "raw_hex": data[location : location + min(available, 8)].hex(),
        }
        if available >= 4:
            raw_u32 = struct.unpack_from("<I", data, location)[0]
            detail["raw_u32"] = raw_u32
            target = location + raw_u32
            if raw_u32 >= 4 and target + 4 <= len(data):
                vector_size = struct.unpack_from("<I", data, target)[0]
                vector_end = target + 4 + vector_size
                if vector_end <= len(data):
                    vector = data[target + 4 : vector_end]
                    candidate: dict[str, object] = {
                        "target_offset": target,
                        "length": vector_size,
                        "data_prefix_hex": vector[:64].hex(),
                    }
                    if vector_end < len(data) and data[vector_end] == 0:
                        try:
                            text = vector.decode("utf-8")
                        except UnicodeDecodeError:
                            pass
                        else:
                            if text.isprintable():
                                candidate["utf8"] = text
                    detail["forward_vector_candidate"] = candidate
        field_details.append(detail)

    return {
        "size": len(data),
        "root_offset": root_offset,
        "vtable_offset": vtable_offset,
        "vtable_size": vtable_size,
        "object_size": object_size,
        "field_count": len(field_offsets),
        "present_field_count": sum(bool(offset) for offset in field_offsets),
        "field_offsets": field_offsets,
        "present_fields": field_details,
        "vtable_hex": data[vtable_offset : vtable_offset + vtable_size].hex(),
        "root_object_hex": data[root_offset : root_offset + object_size].hex(),
    }


def load_scdb(
    database: Path | None,
) -> tuple[dict[str, set[tuple[str, str]]], set[str]]:
    if database is None:
        return {}, set()
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
    rows = connection.execute(
        "SELECT assetFilename, uuid, path FROM meta WHERE assetFilename IS NOT NULL"
    ).fetchall()
    connection.close()
    result: dict[str, set[tuple[str, str]]] = {}
    for filename, uuid_text, logical_path in rows:
        result.setdefault(filename, set()).add((uuid_text.lower(), logical_path))
    return result, {uuid_text for values in result.values() for uuid_text, _ in values}


def read_payload(reader: Reader, end: int) -> tuple[str | None, bytes, list[dict[str, object]]]:
    if end - reader.offset < 4:
        raise FormatError(f"missing section header at 0x{reader.offset:x}")
    header = reader.u32()
    name = None
    name_tail = b""
    if header >> 28 == 0 and reader.offset + header < end:
        if header < 12:
            raise FormatError(f"short name block at 0x{reader.offset:x}")
        name_size = reader.u32()
        if name_size > header - 12:
            raise FormatError(f"name exceeds its block at 0x{reader.offset:x}")
        name = reader.text(name_size)
        name_tail = reader.read(header - 4 - name_size)
        if end - reader.offset < 4:
            raise FormatError(f"missing FlatBuffer header at 0x{reader.offset:x}")
        header = reader.u32()

    buffers = []
    while True:
        size = header & 0x0FFFFFFF
        padding_size = header >> 28
        if padding_size > 7 or reader.offset + padding_size + size > end:
            raise FormatError(f"invalid FlatBuffer boundary at 0x{reader.offset:x}")
        if any(reader.read(padding_size)):
            raise FormatError(f"non-zero FlatBuffer padding at 0x{reader.offset:x}")
        buffers.append(inspect_flatbuffer(reader.read(size)))
        if reader.offset == end:
            return name, name_tail, buffers
        if end - reader.offset < 4:
            raise FormatError(f"trailing payload bytes at 0x{reader.offset:x}")
        header = reader.u32()


def inspect_index(
    path: Path,
    scdb_by_filename: dict[str, set[tuple[str, str]]],
    scdb_uuids: set[str],
) -> tuple[dict[str, object], list[dict[str, object]]]:
    with path.open("rb") as stream:
        reader = Reader(stream, path.stat().st_size)
        version = reader.u32()
        index_uuid = str(uuid.UUID(bytes=reader.read(16)))
        declared_record_count = reader.u32()
        uuid_count = reader.u32()
        uuids = [str(uuid.UUID(bytes=reader.read(16))) for _ in range(uuid_count)]

        aliases: list[str | None] = []
        for _ in range(uuid_count):
            present = reader.u8()
            if present not in (0, 1):
                raise FormatError(
                    f"invalid alias presence byte {present} at 0x{reader.offset - 1:x}"
                )
            aliases.append(reader.text(reader.u32()) if present else None)

        group_count = reader.u32()
        groups: list[dict[str, object]] = []
        records: list[dict[str, object]] = []
        scdb_path_matches = 0
        scdb_uuid_matches = 0

        for _ in range(group_count):
            group_name = reader.text(reader.u32())
            group_record_count = reader.u32()
            group_padding_sizes: dict[int, int] = {}
            group_flatbuffer_shapes: dict[str, int] = {}
            group_payload_kinds: dict[str, int] = {}

            for _ in range(group_record_count):
                record_offset = reader.offset
                uuid_index = reader.u32()
                if uuid_index >= uuid_count:
                    raise FormatError(
                        f"UUID index {uuid_index} out of range at 0x{record_offset:x}"
                    )
                content_hash = reader.u64()
                payload_size = reader.u32()
                payload_end = reader.offset + payload_size
                if payload_end > reader.size:
                    raise FormatError(
                        f"record at 0x{record_offset:x} exceeds the file boundary"
                    )

                padding_size = reader.u8()
                padding = reader.read(padding_size)
                if any(padding):
                    raise FormatError(
                        f"non-zero alignment padding at 0x{record_offset:x}"
                    )
                if reader.offset % 8:
                    raise FormatError(
                        f"record payload is not 8-byte aligned at 0x{record_offset:x}"
                    )
                name, reserved, flatbuffers = read_payload(reader, payload_end)
                payload_kind = "named-flatbuffer" if name is not None else "flatbuffer"
                flatbuffer_info = flatbuffers[0]
                shape = (
                    f"{flatbuffer_info['vtable_size']}:"
                    f"{flatbuffer_info['object_size']}:"
                    f"{flatbuffer_info['field_count']}"
                )
                group_padding_sizes[padding_size] = group_padding_sizes.get(padding_size, 0) + 1
                group_flatbuffer_shapes[shape] = group_flatbuffer_shapes.get(shape, 0) + 1
                group_payload_kinds[payload_kind] = group_payload_kinds.get(payload_kind, 0) + 1

                uuid_text = uuids[uuid_index]
                alias = aliases[uuid_index]
                candidates = scdb_by_filename.get(name, set()) if name else set()
                scdb_path_match = bool(candidates)
                scdb_uuid_match = uuid_text in scdb_uuids
                scdb_path_matches += scdb_path_match
                scdb_uuid_matches += scdb_uuid_match

                records.append(
                    {
                        "source": str(path),
                        "group": group_name,
                        "record_offset": record_offset,
                        "key_index": uuid_index,
                        "key_uuid": uuid_text,
                        "uuid_alias": alias,
                        "record_hash_u64": f"{content_hash:016x}",
                        "payload_size": payload_size,
                        "alignment_padding_size": padding_size,
                        "payload_kind": payload_kind,
                        "name": name,
                        "reserved_hex": reserved.hex(),
                        "flatbuffer": flatbuffer_info,
                        **({"additional_flatbuffers": flatbuffers[1:]} if len(flatbuffers) > 1 else {}),
                        "scdb_filename_match": scdb_path_match,
                        "key_uuid_present_in_scdb": scdb_uuid_match,
                    }
                )

            groups.append(
                {
                    "name": group_name,
                    "record_count": group_record_count,
                    "alignment_padding_sizes": group_padding_sizes,
                    "payload_kinds": group_payload_kinds,
                    "flatbuffer_shapes": group_flatbuffer_shapes,
                }
            )

        if reader.offset != reader.size:
            raise FormatError(
                f"unparsed tail: 0x{reader.offset:x} of 0x{reader.size:x}"
            )
        if len(records) != declared_record_count:
            raise FormatError(
                f"record count mismatch: {len(records)} != {declared_record_count}"
            )

    summary: dict[str, object] = {
        "source": str(path),
        "size": path.stat().st_size,
        "version": version,
        "index_uuid": index_uuid,
        "declared_record_count": declared_record_count,
        "uuid_count": uuid_count,
        "alias_count": sum(alias is not None for alias in aliases),
        "uuid_table_scdb_match_count": sum(uuid_text in scdb_uuids for uuid_text in uuids),
        "alias_scdb_match_count": sum(
            bool(alias and any(candidate[0] == uuid_text for candidate in scdb_by_filename.get(alias, set())))
            for alias, uuid_text in zip(aliases, uuids)
        ),
        "group_count": group_count,
        "groups": groups,
        "named_reserved_nonzero_count": sum(
            record["payload_kind"] == "named-flatbuffer"
            and record["reserved_hex"] != "0000000000000000"
            for record in records
        ),
        "scdb_filename_match_count": scdb_path_matches,
        "record_key_uuid_scdb_present_count": scdb_uuid_matches,
        "unique_record_key_count": len({record["key_index"] for record in records}),
    }
    return summary, records


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("inputs", nargs="+", type=Path)
    parser.add_argument("--scdb", type=Path)
    parser.add_argument("--summary", type=Path)
    parser.add_argument("--records", type=Path, help="write all records as JSON Lines")
    args = parser.parse_args()

    scdb_by_filename, scdb_uuids = load_scdb(args.scdb)
    summaries: list[dict[str, object]] = []
    all_records: list[dict[str, object]] = []
    for path in args.inputs:
        summary, records = inspect_index(path, scdb_by_filename, scdb_uuids)
        summaries.append(summary)
        all_records.extend(records)

    rendered = json.dumps(summaries, indent=2)
    if args.summary:
        args.summary.parent.mkdir(parents=True, exist_ok=True)
        args.summary.write_text(rendered + "\n", encoding="utf-8")
    if args.records:
        args.records.parent.mkdir(parents=True, exist_ok=True)
        with args.records.open("w", encoding="utf-8", newline="\n") as stream:
            for record in all_records:
                stream.write(json.dumps(record, separators=(",", ":")) + "\n")
    print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
