#!/usr/bin/env python3
"""Build a local Playground runtime from the supported universal APK."""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4
from zipfile import ZipFile

from run_standalone import DATA, LIBRARIES, ROOT, verified_bytes, write_engine_assets
from clash_sim import build_worker

GAME_TOOLS = ROOT / "tools/game-data"
WORKER = Path(__file__).resolve().parent / "bin/android-x86_64"
sys.path.insert(0, str(GAME_TOOLS))
sys.path.insert(0, str(ROOT / "tools/village-viewer"))
from build_game_database import build
from game_version import PROVENANCE
from inspect_scindex import inspect_index
from prepare_release import extract

DEFAULT_BUNDLE = ROOT / ".tools/game-runtime" / PROVENANCE["apk_version"]


def matching_database(path):
    manifest = path / "game_database/manifest.json"
    if not manifest.is_file():
        return False
    source = json.loads(manifest.read_bytes())["provenance"]
    return (source["apk_sha256"] == PROVENANCE["apk_sha256"]
            and source["content_version"] == PROVENANCE["content_version"])


def prepare_database(stage):
    raw = stage / "combat-raw-export"
    subprocess.run([sys.executable, "-B", str(GAME_TOOLS / "export_combat_data.py"),
                    "--output-dir", str(raw), "--apk-version", PROVENANCE["apk_version"],
                    "--apk-version-code", str(PROVENANCE["apk_version_code"]),
                    "--apk-sha256", PROVENANCE["apk_sha256"],
                    "--content-version", PROVENANCE["content_version"],
                    "--content-root-sha1", PROVENANCE["fingerprint_sha"],
                    *map(str, sorted((stage / "decoded/logic").glob("*.csv.decoded")))], check=True)
    fingerprint = json.loads((stage / "assets/fingerprint.json").read_bytes())
    mapping = stage / "asset-catalog"
    mapping.mkdir()
    with (mapping / "fingerprint-assets.jsonl").open("w", encoding="utf-8", newline="\n") as out:
        for record in sorted(fingerprint["files"], key=lambda row: row["file"]):
            out.write(json.dumps({"fingerprint_path": record["file"], "fingerprint_sha1": record["sha"],
                                  "defer": record.get("defer", False)}) + "\n")
    (mapping / "manifest.json").write_text(json.dumps({"fingerprint": {"file_count": len(fingerprint["files"])}},
                                                      ensure_ascii=False), encoding="utf-8")
    build(raw, mapping, stage / "game_database")


def prepare_bundle(apk, stage, bundle, *, ndk=None):
    lib = bundle / "lib"
    lib.mkdir(parents=True)
    for name, expected in LIBRARIES.items():
        data = apk.read("lib/x86_64/" + name)
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(f"Unexpected Android library: {name}")
        (lib / name).write_bytes(data)
    worker = bundle / "replay-worker"
    if ndk is not None:
        build_worker(bundle, ndk=ndk, library_dir=lib)
    else:
        checksums = dict(line.split()[::-1] for line in (WORKER / "SHA256SUMS").read_text().splitlines())
        (lib / "libclash_sim.so").write_bytes(verified_bytes(WORKER / "libclash_sim.so", checksums["libclash_sim.so"]))
        worker.write_bytes(verified_bytes(WORKER / "replay-worker", checksums["replay-worker"]))
    worker.chmod(0o755)
    _, effects = inspect_index(stage / "assets/logic/effects_logic.scindex", {}, set())
    raw = stage / "raw_csv"
    native = json.loads((raw / "manifest.json").read_bytes())
    write_engine_assets(bundle / "assets", raw, native, effects)
    (bundle / "apk-sha256").write_text(PROVENANCE["apk_sha256"] + "\n", encoding="utf-8")


def ready_bundle(bundle):
    marker = bundle / "apk-sha256"
    return (marker.is_file() and marker.read_text(encoding="utf-8").strip() == PROVENANCE["apk_sha256"]
            and all((bundle / name).is_file() for name in
                    ("replay-worker", "lib/libclash_sim.so", "lib/libg.so", "assets/logic/buildings.csv")))


def rebuild_bridge(bundle, ndk):
    """Keep the prepared APK data and upgrade the worker and its matching library together."""
    with TemporaryDirectory(dir=bundle) as tmp:
        stage = Path(tmp)
        build_worker(stage, ndk=ndk)
        worker = stage / "replay-worker"
        worker.chmod(0o755)
        library = bundle / "lib/libclash_sim.so"
        backup = stage / "previous.so"
        shutil.copy2(library, backup)
        (stage / "libclash_sim.so").replace(library)
        try:
            worker.replace(bundle / worker.name)
        except OSError:
            backup.replace(library)
            raise


def prepare(apk_path, *, bundle=DEFAULT_BUNDLE, ndk=None):
    if ndk is not None and ready_bundle(bundle):
        rebuild_bridge(bundle, ndk)
    if matching_database(DATA) and ready_bundle(bundle):
        return bundle
    if DATA.exists() and not matching_database(DATA):
        raise ValueError(f"Game-data directory exists with incomplete or mismatched content: {DATA}")
    if bundle.exists() and not ready_bundle(bundle):
        raise ValueError(f"Runtime directory exists with incomplete or mismatched content: {bundle}")
    with apk_path.open("rb") as stream:
        identity = hashlib.file_digest(stream, "sha256").hexdigest()
    if identity != PROVENANCE["apk_sha256"]:
        raise ValueError(f"Expected the universal Clash of Clans {PROVENANCE['apk_version']} APK. SHA-256: "
                         f"{PROVENANCE['apk_sha256']}. Observed: {identity}")
    staging = ROOT / ".tools" / f"prepare-game-{uuid4().hex}"
    data_stage, bundle_stage = staging / "game", staging / "runtime"
    data_stage.mkdir(parents=True)
    try:
        with ZipFile(apk_path) as apk:
            release = extract(apk, data_stage, apk_path.name, PROVENANCE["apk_version"],
                              str(PROVENANCE["apk_version_code"]), identity)
            if (release["content_version"], release["content_root_sha1"]) != (
                    PROVENANCE["content_version"], PROVENANCE["fingerprint_sha"]):
                raise ValueError("APK content fingerprint differs from the supported game data.")
            if not ready_bundle(bundle):
                prepare_bundle(apk, data_stage, bundle_stage, ndk=ndk)
        if not matching_database(DATA):
            prepare_database(data_stage)
            DATA.parent.mkdir(parents=True, exist_ok=True)
            data_stage.rename(DATA)
        if bundle_stage.exists():
            bundle.parent.mkdir(parents=True, exist_ok=True)
            bundle_stage.rename(bundle)
    finally:
        shutil.rmtree(staging)
    return bundle


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apk", required=True, type=Path)
    parser.add_argument("--ndk", type=Path, help="compile the worker and bridge locally with Android NDK r30")
    args = parser.parse_args()
    try:
        path = prepare(args.apk, ndk=args.ndk)
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Could not prepare the game runtime: {error}\n")
    print(f"Game data and worker bundle ready at {path}")


if __name__ == "__main__":
    main()
