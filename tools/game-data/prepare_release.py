#!/usr/bin/env python3
"""Stage native libraries and lossless combat tables from a pinned, verified APK."""

import argparse
import json
import shutil
from pathlib import Path, PurePosixPath
from uuid import uuid4
from zipfile import ZipFile

from decode_logic import decode_file
from publish_decoded_csv import publish, sha256


ABIS = ("arm64-v8a", "armeabi-v7a", "x86_64")
NATIVE_LIBRARIES = ("libg.so", "libsupercell_clashofclans.so")
TABLE_GROUPS = {"logic": "assets/logic/", "client": "assets/csv/"}


def copy_entry(apk: ZipFile, name: str, root: Path) -> Path:
    relative = PurePosixPath(name)
    if relative.is_absolute() or ".." in relative.parts or "\\" in name:
        raise ValueError(f"Invalid APK member path: {name}")
    destination = root.joinpath(*relative.parts)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with apk.open(name) as source, destination.open("xb") as output:
        shutil.copyfileobj(source, output, length=1024 * 1024)
    return destination


def write_json(path: Path, value: object) -> None:
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def stage(apk_path: Path, output: Path, apk_version: str, version_code: str, expected_hash: str) -> dict:
    digest = sha256(apk_path)
    if digest != expected_hash.lower():
        raise ValueError(f"APK SHA-256 mismatch: {digest}")
    if output.exists():
        raise FileExistsError(f"Choose a new release output directory: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)

    root = output.with_name(f".{output.name}-{uuid4().hex}.tmp")
    root.mkdir()
    try:
        with ZipFile(apk_path) as apk:
            manifest = extract(apk, root, apk_path.name, apk_version, version_code, digest)
        root.rename(output)
    finally:
        if root.exists():
            shutil.rmtree(root)
    return manifest


def extract(apk: ZipFile, root: Path, apk_file: str, apk_version: str, version_code: str, digest: str) -> dict:
    entries = apk.namelist()
    if len(entries) != len(set(entries)):
        raise ValueError("Duplicate APK member names")

    fingerprint_path = copy_entry(apk, "assets/fingerprint.json", root)
    fingerprint = json.loads(fingerprint_path.read_text(encoding="utf-8"))
    provenance = {"apk_version": apk_version, "apk_version_code": version_code,
                  "apk_sha256": digest, "content_version": fingerprint["version"],
                  "content_root_sha1": fingerprint["sha"]}

    groups = {}
    for group, prefix in TABLE_GROUPS.items():
        names = sorted(name for name in entries if name.startswith(prefix)
                       and name.endswith(".csv") and "/" not in name[len(prefix):])
        if not names:
            raise ValueError(f"No table entries in {prefix}")
        decoded = root / "decoded" / group
        manifest = []
        for name in names:
            entry = decode_file(copy_entry(apk, name, root), decoded)
            entry["source"] = name
            entry["decoded"] = (Path("decoded") / group / PurePosixPath(name).name).as_posix() + ".decoded"
            manifest.append(entry)
        write_json(decoded / "manifest.json", manifest)
        groups[group] = (decoded, len(names))

    raw_csv = publish(groups, root / "raw_csv", provenance=provenance)
    libraries = {}
    for abi in ABIS:
        for library in NATIVE_LIBRARIES:
            name = f"lib/{abi}/{library}"
            if name in entries:
                path = copy_entry(apk, name, root / "native")
                libraries[name] = {"bytes": path.stat().st_size, "sha256": sha256(path)}
    if "lib/arm64-v8a/libg.so" not in libraries:
        raise ValueError("APK does not contain the Android ARM64 battle library")

    asset_indexes = sorted(name for name in entries if name.startswith("assets/") and name.endswith(".scindex"))
    for name in ["assets/assets.scdb", *asset_indexes]:
        copy_entry(apk, name, root)

    manifest = {"format": "coc-release-extract-v1", "apk_file": apk_file,
                **provenance, "csv_counts": raw_csv["groups"], "native_libraries": libraries,
                "asset_indexes": asset_indexes}
    write_json(root / "release.json", manifest)
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apk", required=True, type=Path)
    parser.add_argument("--apk-version", required=True)
    parser.add_argument("--apk-version-code", required=True)
    parser.add_argument("--apk-sha256", required=True)
    parser.add_argument("--output-dir", required=True, type=Path)
    args = parser.parse_args()
    manifest = stage(args.apk, args.output_dir, args.apk_version, args.apk_version_code, args.apk_sha256)
    print(json.dumps(manifest, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
