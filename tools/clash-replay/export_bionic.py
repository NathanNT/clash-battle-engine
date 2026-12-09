#!/usr/bin/env python3
"""Export a local Bionic userland from an offline Android API 34 x86-64 VM."""

import argparse
import shlex
import subprocess
import tarfile
from pathlib import Path
from uuid import uuid4

from run_standalone import ROOT, adb_at, check_guest


DEFAULT_BIONIC = ROOT / ".tools/game-runtime/android-api34-x86_64.tar"
FILE_LIST = Path(__file__).with_name("bionic-files.txt")


def export(adb, serial, destination):
    check_guest(adb, serial)
    sdk = adb_at(adb, "shell", "getprop", "ro.build.version.sdk", serial=serial).stdout.strip()
    if sdk != "34":
        raise ValueError(f"Expected an Android 14 (API 34) VM, observed API {sdk}.")
    if destination.exists():
        raise FileExistsError(f"Android userland already exists: {destination}")
    if adb_at(adb, "shell", "su", "0", "id", "-u", check=False, serial=serial).stdout.strip() != "0":
        raise RuntimeError("Export requires an Android userdebug VM with su 0 available.")

    paths = [line for line in FILE_LIST.read_text(encoding="utf-8").splitlines() if line and not line.startswith("#")]
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(f".{destination.name}-{uuid4().hex}")
    shell = "su 0 sh -c " + shlex.quote(shlex.join(["tar", "-C", "/", "-cf", "-", *paths]))
    try:
        with temporary.open("xb") as target:
            result = subprocess.run([str(adb), "-s", serial, "exec-out", shell], stdout=target,
                                    stderr=subprocess.PIPE, timeout=180)
        if result.returncode:
            raise OSError(result.stderr.decode("utf-8", "replace").strip())
        with tarfile.open(temporary, "r:") as archive:
            members = set(archive.getnames())
        if set(paths) - members:
            raise ValueError("The Android archive is incomplete. Use the supported API 34 x86-64 VM image.")
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)
    return destination


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--adb", default="adb")
    parser.add_argument("--android-serial", required=True)
    parser.add_argument("--output", type=Path, default=DEFAULT_BIONIC)
    args = parser.parse_args()
    try:
        print(export(args.adb, args.android_serial, args.output))
    except (OSError, ValueError, RuntimeError, tarfile.TarError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Could not export the Android userland: {error}\n")


if __name__ == "__main__":
    main()
