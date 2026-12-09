#!/usr/bin/env python3
"""Verify the checked-in replay against its recorded result on Linux."""

import argparse
import json
from pathlib import Path

from clash_sim import ReplayPool
from export_bionic import DEFAULT_BIONIC
from linux_runtime import linux_worker_command
from prepare_game import DEFAULT_BUNDLE, ready_bundle


REFERENCE = Path(__file__).resolve().parents[2] / "examples/reference-19.32.4"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--resident-runtime", type=Path)
    parser.add_argument("--resident-bundle", type=Path)
    parser.add_argument("--android-serial")
    parser.add_argument("--adb", default="adb")
    args = parser.parse_args()
    archive = args.resident_runtime
    bundle = args.resident_bundle
    if args.android_serial:
        if archive:
            parser.error("Choose Linux or an Android VM.")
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
