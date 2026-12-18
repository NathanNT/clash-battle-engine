#!/usr/bin/env python3
"""Prepare and verify the checked-in replay on Linux or an offline Android VM."""

import argparse
from copy import deepcopy
import json
import subprocess
from pathlib import Path

from clash_sim import ReplayPool
from export_bionic import DEFAULT_BIONIC
from linux_runtime import linux_worker_command
from prepare_game import DEFAULT_BUNDLE, prepare, ready_bundle


REFERENCE = Path(__file__).resolve().parents[2] / "examples/reference-19.32.4"


def verify_archer_town_hall(pool, reference):
    """Exercise native TH19 spawns and the ordinary replay path on the same worker."""
    doc = deepcopy(reference)
    (hall,) = doc["level"]["buildings"]
    hall.update(lvl=18, building_variant={"0": 119000001})
    # The defender needs a level 17 Laboratory and level 15 Archers (zero-based indices).
    doc["level"]["buildings"].append(dict(id=500000001, data=1000007, lvl=16, x=40, y=40))
    doc["defender"].update(town_hall_lvl=18, lab_lvl=16, unit_upgrades=[dict(id=4000001, cnt=14)])
    # One P.E.K.K.A can clear the two buildings without the defending archers.
    doc["attacker"].update(town_hall_lvl=18, lab_lvl=16, units=[dict(id=4000009, cnt=1)],
                           unit_upgrades=[dict(id=4000009, cnt=9)])
    doc["cmd"][0]["c"].update(d=4000009, x=9000, y=13568)
    doc["end_tick"] = 4000

    for expected, score in ((15, (0, 0)), (0, (3, 100))):
        if expected == 0:
            del hall["building_variant"]
        result = pool.run(doc, actor_ticks=(150,), actor_visuals=True)
        archers = {row[0] for row in result["actorFrames"][0][1] if row[1] == 4000001}
        defenders = {row[0]: row[2] for row in result["actorVisualFrames"][0][1] if row[1] == 1}
        if len(archers) != expected or defenders != dict.fromkeys(archers, 15):
            raise SystemExit(f"TH19 expected {expected} defending level 15 archers at tick 150, "
                             f"observed {len(archers)} archers and defender levels {list(defenders.values())}. "
                             "Rebuild the bridge with --apk and --ndk.")
        replay = pool.run(doc)
        for run in (result, replay):
            if (run["stars"], run["destruction"]) != score:
                raise SystemExit(f"TH19 expected {score} with {expected} archers, "
                                 f"observed {(run['stars'], run['destruction'])}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--resident-runtime", type=Path)
    parser.add_argument("--resident-bundle", type=Path)
    parser.add_argument("--android-serial")
    parser.add_argument("--adb", default="adb")
    parser.add_argument("--apk", type=Path, help="prepare the local game database and runtime from the supported APK")
    parser.add_argument("--ndk", type=Path, help="build or refresh the worker and bridge with Android NDK r30")
    parser.add_argument("--check-variants", action="store_true",
                        help="also verify TH19 archer spawns on an existing runtime (automatic with --ndk)")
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
        check_variants = bool(args.ndk or args.check_variants)
        if check_variants:
            verify_archer_town_hall(pool, document)
    report = {"reference": actual, "repeatRuns": 3, "noDeploymentStars": control["stars"],
              "noDeploymentDestruction": control["destruction"]}
    if check_variants:
        report["archerTownHallVerified"] = True
    print(json.dumps(report))


if __name__ == "__main__":
    main()
