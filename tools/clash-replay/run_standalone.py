#!/usr/bin/env python3
"""Build and validate the native 19.32.4 replay in the dedicated Android x86-64 VM."""

import argparse
from contextlib import contextmanager
import csv
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
TOOLS = ROOT / ".tools"
LAB = TOOLS / "android-x86-replay"
DATA = ROOT / "extracts/derived/game-data-19.32.4"
FIXTURES = ROOT / "extracts/derived/offline-replay-19.32.4"
SERIAL = "emulator-5588"
AVD = "clash_replay_x86_api34"
PACKAGE = "com.supercell.clashofclans"
LIBRARIES = {
    "libc++_shared.so": "db9609240e60ca18b816a5e95a6bbc784e799261efbd5b30c8e2e03b540b3fa8",
    "libfmod.so": "c35d05b0968c79b31e35903c64cd6e7172cbbb92a0f5e57fadf996ab9a0c2367",
    "libg.so": "580dbc3f0565e13624ef207a7c7e699fa33c4db5ea21a6520dc1582edd057e72",
    "libscid_sdk.so": "35990c188c275c9c46f9c73490c3545796b188b93c4dd7a304dd6efcad7e7b69",
    "libsentry-android.so": "d61162f6fae652fcc11546cb8d35d887d17d2f42d1241ace451625a8455aac98",
    "libsentry.so": "0cd1585c63978ae024e716b1352609280cb7f339efd6c19e783bfd81a400c048",
}
DOCUMENTS = {
    "th19-yeti9-local.json": "5a3c537e6b7f41ac055c9c150796b50530336da917095641701ef3dea90cd219",
    "th19-yeti9-no-actions.json": "72a09d6969a9f5a085beffe181406433e0cc92cfb34bc7ac0515ea1014e048dd",
}
SCORE = ("endTick", "finalTick", "commandCount", "stars", "destruction", "contextFinished", "scoreFinalized")


def verified_bytes(path: Path, expected: str) -> bytes:
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise RuntimeError(f"Unexpected SHA-256 for {path.name}.")
    return data


def stage_assets(destination: Path) -> None:
    raw = DATA / "raw_csv"
    manifest = json.loads(verified_bytes(
        raw / "manifest.json", "3f61b1baaab6658cae8363ebaea886aa82d421eb69b788b0c2a96757a0b58c2f",
    ))
    index = verified_bytes(
        DATA / "scindex-records.jsonl",
        "169b2c3bfda54cc45e287adbd783ff5c9086bf6a72723ead86b002cf2f16d8d5",
    )
    records = (json.loads(line) for line in index.splitlines() if b"effects_logic.scindex" in line)
    write_engine_assets(destination, raw, manifest, records)


def write_engine_assets(destination, raw, manifest, records):
    for folder in ("logic", "csv"):
        (destination / folder).mkdir(parents=True, exist_ok=True)
    for entry in manifest["files"]:
        original = Path(entry["path"])
        folder = "logic" if entry["group"] == "logic" else "csv"
        (destination / folder / original.name).write_bytes(verified_bytes(raw / original, entry["sha256"]))

    effects = {int.from_bytes(uuid.UUID(row["key_uuid"]).bytes[:4], "little"): row["name"]
               for row in records if row["group"] == "logic-effect-data" and row.get("name")}
    if len(effects) != 4027 or "XP Gain" not in effects.values():
        raise RuntimeError("The logic effect identities are incomplete.")

    # The reference village requires neither decoration placements nor particle assets.
    for path in (destination / "logic/decos.csv", destination / "csv/particle_emitters.csv"):
        path.write_bytes(b'"Name","GlobalID"\r\n"String","int"\r\n')
    with (destination / "logic/effects.csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(("Name", "GlobalID"))
        writer.writerow(("String", "int"))
        writer.writerows((name, identity) for identity, name in sorted(effects.items()))


def command(args, *, check=True, timeout=60) -> subprocess.CompletedProcess:
    result = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    if check and result.returncode:
        message = result.stderr.strip() or result.stdout.strip()
        raise RuntimeError(f"{Path(args[0]).name} exited with code {result.returncode}. {message[-1600:]}")
    return result


def adb_at(adb: Path, *args, check=True, serial=SERIAL, timeout=60) -> subprocess.CompletedProcess:
    return command([str(adb), "-s", serial, *args], check=check, timeout=timeout)


def check_guest(adb: Path, serial=SERIAL) -> None:
    if adb_at(adb, "shell", "getprop", "ro.product.cpu.abi", serial=serial).stdout.strip() != "x86_64":
        raise RuntimeError("The dedicated guest does not use native x86-64.")
    if adb_at(adb, "shell", "pidof", PACKAGE, check=False, serial=serial).stdout.strip():
        raise RuntimeError("The game process must be absent from the replay VM.")
    connectivity = adb_at(adb, "shell", "dumpsys", "connectivity", serial=serial).stdout
    if not re.search(r"^\s*Active default network:\s*(none|null)\s*$", connectivity, re.MULTILINE):
        raise RuntimeError("The dedicated replay VM must have no active default network.")


def prepare_guest(adb: Path) -> None:
    state = adb_at(adb, "get-state", check=False)
    if state.stdout.strip() not in ("device", "offline") and "device offline" not in state.stderr:
        print("Starting the Android replay VM…", file=sys.stderr)
        started = subprocess.run(
            ["powershell.exe", "-NoProfile", "-File", str(LAB / "start.ps1")],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30,
        )
        if started.returncode:
            raise RuntimeError(f"Unable to start {AVD}. See {LAB / 'emulator.stderr.log'}.")
    start = time.monotonic()
    while time.monotonic() - start < 90:
        boot = adb_at(adb, "shell", "getprop", "sys.boot_completed", check=False)
        if boot.stdout.strip() == "1":
            break
        time.sleep(2)
    else:
        raise RuntimeError(f"{AVD} did not finish booting.")

    name = adb_at(adb, "emu", "avd", "name").stdout.splitlines()[0].strip()
    if name != AVD:
        raise RuntimeError(f"Expected {AVD} on {SERIAL}, got {name}.")
    adb_at(adb, "shell", "cmd", "connectivity", "airplane-mode", "enable")
    adb_at(adb, "shell", "svc", "wifi", "disable")
    adb_at(adb, "shell", "svc", "data", "disable")
    check_guest(adb)


def run_reference(adb: Path, payload: Path) -> dict:
    reference = json.loads(verified_bytes(
        FIXTURES / "th19-yeti9-and-reference-snapshots.json",
        "8754b91c5671cdda296e353cee130dcf629b553e876f06b0cf388dc78390dca0",
    ))["results"]
    remote = adb_at(adb, "shell", "mktemp", "-d", "/data/local/tmp/replay-check-XXXXXX").stdout.strip()
    if not re.fullmatch(r"/data/local/tmp/replay-check-[A-Za-z0-9]{6}", remote):
        raise RuntimeError(f"Unexpected VM staging directory: {remote!r}.")
    try:
        adb_at(adb, "push", str(payload), remote)
        path = f"{remote}/{payload.name}"
        binary = f"{path}/standalone-replay"
        adb_at(adb, "shell", "chmod", "700", binary)
        reports = {}
        for filename in DOCUMENTS:
            check_guest(adb)
            run = adb_at(adb, "shell", "env", f"LD_LIBRARY_PATH={path}/lib", binary, "--run",
                         f"{path}/lib/libg.so", f"{path}/{filename}", f"{path}/assets")
            reports[filename] = actual = json.loads(run.stdout)
            expected = {key: reference[filename][0][key] for key in SCORE}
            expected["frames"] = [row["village"] for row in reference[filename]]
            if actual != expected:
                raise RuntimeError(f"{filename} differs from the native ARM64 reference: {actual}.")
        check_guest(adb)
        return {"architecture": "x86_64", "clientInstalled": False, "referenceMatched": True, "runs": reports}
    finally:
        adb_at(adb, "shell", "rm", "-r", remote)


@contextmanager
def staging_directory(parent: Path = LAB):
    root = parent.resolve()
    directory = root / f"coc-replay-{uuid.uuid4().hex}"
    directory.mkdir()
    try:
        yield directory
    finally:
        if directory.resolve().parent != root:
            raise RuntimeError(f"Staging directory moved outside {root}.")
        shutil.rmtree(directory)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--adb", type=Path, default=TOOLS / "layout-benchmark-platform-tools/platform-tools/adb.exe")
    parser.add_argument("--ndk", type=Path, default=TOOLS / "android-ndk-r30")
    parser.add_argument("--libraries", type=Path, default=LAB / "standalone-libs")
    args = parser.parse_args()
    clang = args.ndk / "toolchains/llvm/prebuilt/windows-x86_64/bin/clang.exe"
    source = Path(__file__).with_name("standalone_replay.c")

    try:
        with staging_directory() as directory:
            payload = directory / "payload"
            lib = payload / "lib"
            lib.mkdir(parents=True)
            for name, digest in LIBRARIES.items():
                (lib / name).write_bytes(verified_bytes(args.libraries / name, digest))
            for name, digest in DOCUMENTS.items():
                (payload / name).write_bytes(verified_bytes(FIXTURES / name, digest))
            stage_assets(payload / "assets")
            command([str(clang), "--target=x86_64-linux-android29", "-O2", "-Wall", "-Wextra", "-Werror",
                     "-fPIE", "-pie", str(source), "-ldl", "-o", str(payload / "standalone-replay")])
            prepare_guest(args.adb)
            report = run_reference(args.adb, payload)
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired) as error:
        print(error, file=sys.stderr)
        return 1
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
