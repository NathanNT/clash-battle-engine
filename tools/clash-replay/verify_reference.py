#!/usr/bin/env python3
"""Prepare and verify the checked-in replay on Linux or an offline Android VM."""

import argparse
import json
import subprocess
from pathlib import Path

from clash_sim import ReplayPool
from export_bionic import DEFAULT_BIONIC
from linux_runtime import linux_worker_command
from prepare_game import DEFAULT_BUNDLE, prepare, ready_bundle


REFERENCE = Path(__file__).resolve().parents[2] / "examples/reference-19.32.4"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--resident-runtime", type=Path)
    parser.add_argument("--resident-bundle", type=Path)
    parser.add_argument("--android-serial")
    parser.add_argument("--adb", default="adb")
    parser.add_argument("--apk", type=Path, help="prepare the local game database and runtime from the supported APK")
    parser.add_argument("--ndk", type=Path, help="compile the worker and bridge with Android NDK r30 on first setup")
    args = parser.parse_args()
    archive = args.resident_runtime
    bundle = args.resident_bundle
    if args.android_serial and archive:
        parser.error("Choose Linux or an Android VM.")
    if args.ndk and not args.apk:
        parser.error("--ndk requires --apk.")
    if args.apk:
        if not (args.android_serial or archive or DEFAULT_BIONIC.is_file()):
            parser.error("Supply --resident-runtime for Linux or --android-serial for an offline Android VM.")
        if args.ndk is not None and not (args.ndk / "source.properties").is_file():
            parser.error("--ndk must point to an unpacked Android NDK.")
        try:
            bundle = prepare(args.apk, bundle=bundle or DEFAULT_BUNDLE, ndk=args.ndk)
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
            parser.exit(1, f"Could not prepare the game runtime: {error}\n")
        if not args.android_serial:
            archive = archive or DEFAULT_BIONIC
    if args.android_serial:
        pool = ReplayPool(1, adb=args.adb, bundle=bundle or DEFAULT_BUNDLE, android_serial=args.android_serial)
    else:
        if bundle is None and ready_bundle(DEFAULT_BUNDLE) and (archive or DEFAULT_BIONIC.is_file()):
            bundle = DEFAULT_BUNDLE
            archive = archive or DEFAULT_BIONIC
        pool = ReplayPool(1, worker_command=linux_worker_command(archive=archive, bundle=bundle))
    document = json.loads((REFERENCE / "attack.json").read_bytes())
    expected = json.loads((REFERENCE / "result.json").read_bytes())
    with pool:
        for _ in range(3):
            result = pool.run(document)
            actual = {key: result[key] for key in expected}
            if actual != expected:
                raise SystemExit(f"Reference differs. Expected {expected}, observed {actual}.")
        control = pool.run({**document, "cmd": []})
        if control["stars"] or control["destruction"]:
            raise SystemExit("The no-deployment control damaged the village.")
    print(json.dumps({"reference": actual, "repeatRuns": 3, "noDeploymentStars": control["stars"],
                      "noDeploymentDestruction": control["destruction"]}))


if __name__ == "__main__":
    main()
