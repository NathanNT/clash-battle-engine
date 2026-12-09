#!/usr/bin/env python3
"""Verify the checked-in replay against its recorded result on Linux."""

import argparse
import json
from pathlib import Path

from clash_sim import ReplayPool
from linux_runtime import linux_worker_command


REFERENCE = Path(__file__).resolve().parents[2] / "examples/reference-19.32.4"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    runtime = parser.add_mutually_exclusive_group()
    runtime.add_argument("--resident-runtime", type=Path)
    runtime.add_argument("--resident-bundle", type=Path)
    args = parser.parse_args()
    command = linux_worker_command(archive=args.resident_runtime, bundle=args.resident_bundle)
    document = json.loads((REFERENCE / "attack.json").read_bytes())
    expected = json.loads((REFERENCE / "result.json").read_bytes())
    with ReplayPool(1, worker_command=command) as pool:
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
