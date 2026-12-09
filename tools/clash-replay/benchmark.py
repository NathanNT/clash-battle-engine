#!/usr/bin/env python3
"""Measure cold pool setup, steady-state replay latency, parallel throughput and RSS."""

import argparse
import hashlib
import json
import math
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from statistics import median
from time import perf_counter_ns

from clash_sim import ReplayPool
from linux_runtime import linux_worker_command
from run_standalone import SCORE, adb_at
from verify_reference import REFERENCE as REFERENCE_DIR


REFERENCE = "reference"
CONTROL = "no-deployments"
TICKS = (0, 800, 2500, 3750)


def since(start):
    return (perf_counter_ns() - start) / 1_000_000


def distribution(values):
    values = sorted(values)
    return {key: round(value, 3) for key, value in {
        "p50": median(values), "p95": values[math.ceil(0.95 * len(values)) - 1],
        "p99": values[math.ceil(0.99 * len(values)) - 1], "max": values[-1],
    }.items()}


def signature(result):
    return {key: result[key] for key in (*SCORE, "frames")}


def measure(workers, samples, warmup, stress, documents, workload, ticks, bundle, command):
    reference = json.loads(documents[REFERENCE])
    deployment = reference["cmd"][0]["c"]
    expected_score = json.loads((REFERENCE_DIR / "result.json").read_bytes())
    start = perf_counter_ns()
    with ReplayPool(workers, bundle=bundle, worker_command=command) as pool:
        setup_ms = since(start)
        expected = {name: signature(pool.run(documents[name], ticks)) for name in workload}
        pool.run_many([documents[workload[0]]] * warmup, ticks)
        before = pool.memory()

        def replay(name):
            start = perf_counter_ns()
            result = pool.run(documents[name], ticks)
            wall_ms = since(start)
            if signature(result) != expected[name]:
                raise RuntimeError(f"Result changed for {name}.")
            stages = tuple(result[f"{stage}Microseconds"] / 1000 for stage in (
                "preparation", "load", "simulation",
            ))
            return (wall_ms, sum(stages), *stages)

        single = [replay(workload[0]) for _ in range(samples)]
        series = ("request", "native", "parseAndPrepare", "worldLoad", "nativeStep")
        reset_times, step_times = [], []
        with pool.session(documents[CONTROL]) as session:
            for _ in range(samples):
                started = perf_counter_ns()
                session.reset()
                reset_times.append(since(started))
                session.step_to(deployment["base"]["t"])
                started = perf_counter_ns()
                done = session.step_to(reference["end_tick"], (deployment["d"], deployment["x"], deployment["y"]))
                step_times.append(since(started))
                if any(done[key] != value for key, value in expected_score.items()):
                    raise RuntimeError("Interactive replay result changed.")

        stress_start = sum(row["cpuNs"] for row in pool.memory())
        start = perf_counter_ns()
        with ThreadPoolExecutor(max_workers=workers) as executor:
            names = [workload[index % len(workload)] for index in range(stress)]
            parallel = list(executor.map(replay, names))
        elapsed_ms = since(start)
        after = pool.memory()
        before.sort(key=lambda row: row["pid"])
        after.sort(key=lambda row: row["pid"])
        if [row["pid"] for row in before] != [row["pid"] for row in after]:
            raise RuntimeError("Worker pool changed during the benchmark.")
        cpu_ms = (sum(row["cpuNs"] for row in after) - stress_start) / 1_000_000
        guest = {"abi": "x86_64", "cpus": os.cpu_count()}
        if pool.adb is not None:
            guest = {"abi": adb_at(pool.adb, "shell", "getprop", "ro.product.cpu.abi").stdout.strip(),
                     "cpus": adb_at(pool.adb, "shell", "getconf", "_NPROCESSORS_ONLN").stdout.strip()}
        return {
            "workers": workers, "setupMs": round(setup_ms, 1),
            "sequentialMs": {key: distribution(values) for key, values in zip(series, zip(*single))},
            "interactiveMs": {"reset": distribution(reset_times), "step": distribution(step_times)},
            "stress": {"runs": stress, "elapsedMs": round(elapsed_ms, 1),
                       "simulationsPerSecond": round(stress * 1000 / elapsed_ms, 1),
                       "guestWorkerCpuMs": round(cpu_ms, 1),
                       "guestCpuCoresUsed": round(cpu_ms / elapsed_ms, 2),
                       "requestMs": distribution([row[0] for row in parallel])},
            "rssKiB": {"before": [row["rssKiB"] for row in before], "after": [row["rssKiB"] for row in after],
                       "peak": [row["peakRssKiB"] for row in after]},
            "guest": guest,
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, nargs="+", default=[1, 2, 4])
    parser.add_argument("--samples", type=int, default=128)
    parser.add_argument("--warmup", type=int, default=24)
    parser.add_argument("--stress", type=int, default=512)
    parser.add_argument("--frames", action="store_true", help="return four building state snapshots in every replay")
    parser.add_argument("--document", type=Path, help="benchmark a prepared replay instead of the two reference inputs")
    parser.add_argument("--bundle", type=Path, help="reuse a prebuilt payload to measure setup without compilation")
    parser.add_argument("--resident-runtime", type=Path, help="run a local Android rootfs.tar with Docker")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if any(not 1 <= count <= 64 for count in args.workers) or min(args.samples, args.warmup, args.stress) < 1:
        parser.error("Choose positive sample counts and 1–64 workers.")
    if args.resident_runtime and sys.platform != "linux":
        parser.error("--resident-runtime requires Linux.")
    command = linux_worker_command(archive=args.resident_runtime, bundle=args.bundle) if sys.platform == "linux" else None
    reference = (REFERENCE_DIR / "attack.json").read_bytes()
    parsed = json.loads(reference)
    documents = {REFERENCE: reference, CONTROL: {**parsed, "cmd": []}}
    end_tick, workload = parsed["end_tick"], [REFERENCE, CONTROL]
    if args.document:
        documents["custom"] = args.document.read_bytes()
        end_tick = json.loads(documents["custom"])["end_tick"]
        workload = ["custom"]
    ticks = tuple(dict.fromkeys(tick * end_tick // TICKS[-1] for tick in TICKS)) if args.frames else ()
    report = {
        "engine": "19.32.4 Android x86-64", "hostCpuThreads": os.cpu_count(),
        "workloadSha256": {name: hashlib.sha256(documents[name] if isinstance(documents[name], bytes) else
                                              json.dumps(documents[name], sort_keys=True).encode()).hexdigest()
                           for name in workload},
        "endTick": end_tick, "frameTicks": ticks, "samples": args.samples, "warmup": args.warmup,
        "prebuiltBundle": bool(args.bundle),
        "runs": [measure(count, args.samples, args.warmup, args.stress, documents, workload, ticks, args.bundle, command)
                 for count in args.workers],
    }
    data = json.dumps(report, indent=2) + "\n"
    if args.output:
        args.output.write_text(data, encoding="utf-8")
    print(data, end="")


if __name__ == "__main__":
    main()
