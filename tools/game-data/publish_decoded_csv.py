#!/usr/bin/env python3
"""Publish byte-identical decoded CSVs without interpreting their contents.

The input manifests are produced by decode_logic.py. The command-line
defaults publish the verified 18.600.5 export. Existing output is never
replaced if its bytes differ.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[2]
SOURCE_GROUPS = {
    "logic": (PROJECT_ROOT / "extracts/derived/game-data-18.600.5", 88),
    "client": (PROJECT_ROOT / "extracts/derived/client-data-18.600.5", 24),
}
DEFAULT_OUTPUT = PROJECT_ROOT / "game_database/raw_csv"
BASELINE_PROVENANCE = {
    "apk_version": "18.600.5",
    "apk_version_code": "180600006",
    "apk_sha256": "429d82950dedfe67aec1bcca170c00b91a885898874aeeb009204cf9f426575e",
    "content_version": "18.600.3",
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def publish(
    groups: dict[str, tuple[Path, int]], output: Path, *, provenance: dict[str, str] = BASELINE_PROVENANCE
) -> dict:
    records = []
    planned = []
    for group, (source_dir, expected_count) in groups.items():
        entries = json.loads((source_dir / "manifest.json").read_text(encoding="utf-8"))
        if len(entries) != expected_count:
            raise ValueError(f"{group}: expected {expected_count} decoded files, found {len(entries)}")
        seen = set()
        for entry in entries:
            name = Path(entry["decoded"].replace("\\", "/")).name
            if not name.endswith(".csv.decoded") or name in seen:
                raise ValueError(f"{group}: duplicate or unexpected decoded file {name!r}")
            seen.add(name)
            source = source_dir / name
            destination = output / group / name.removesuffix(".decoded")
            if not source.is_file() or source.stat().st_size != entry["decoded_size"]:
                raise ValueError(f"{group}: missing or wrong-size source {source}")
            digest = sha256(source)
            if destination.exists() and sha256(destination) != digest:
                raise FileExistsError(f"refusing to replace modified CSV: {destination}")
            planned.append((source, destination))
            records.append({
                "group": group,
                "path": (Path(group) / destination.name).as_posix(),
                "decoded_source": name,
                "source_container": Path(entry["source"].replace("\\", "/")).name,
                "bytes": entry["decoded_size"],
                "sha256": digest,
                "signature_present_in_container": entry["signature_present"],
            })

    manifest = {
        "format": "decoded-csv-byte-copy-v1",
        **provenance,
        "groups": {group: count for group, (_, count) in groups.items()},
        "files": sorted(records, key=lambda record: record["path"]),
    }
    rendered = json.dumps(manifest, indent=2) + "\n"
    manifest_path = output / "manifest.json"
    if manifest_path.exists() and manifest_path.read_text(encoding="utf-8") != rendered:
        raise FileExistsError(f"refusing to replace different manifest: {manifest_path}")

    for source, destination in planned:
        destination.parent.mkdir(parents=True, exist_ok=True)
        if not destination.exists():
            shutil.copyfile(source, destination)
        if sha256(destination) != sha256(source):
            raise ValueError(f"copy verification failed: {destination}")
    output.mkdir(parents=True, exist_ok=True)
    if not manifest_path.exists():
        manifest_path.write_text(rendered, encoding="utf-8")
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    manifest = publish(SOURCE_GROUPS, args.output_dir)
    print(f"Verified {len(manifest['files'])} byte-identical CSVs in {args.output_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
