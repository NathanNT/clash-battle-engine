# Resident engine performance

[Français](performance.fr.md) · [简体中文](performance.zh-CN.md)

Measured on an Intel Core i5-14600K with 15 logical CPUs visible to
Ubuntu 24.04 under WSL2. Docker 29.1.3 ran one offline Android x86-64 worker
per container. The game bundle was prepared locally with Android NDK r30.

| Workers | Pool startup (ms) | Warm request p50 (ms) | Warm request p95 (ms) | Native p50 (ms) | Parallel simulations/s | Total worker RSS (MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1,593.0 | 2.510 | 3.123 | 1.366 | 377.1 | 138.0 |
| 2 | 1,565.7 | 2.946 | 3.788 | 1.617 | 702.2 | 276.0 |
| 4 | 1,874.5 | 3.441 | 3.914 | 1.982 | 1,042.1 | 552.1 |

Pool startup includes creating the containers and initializing the workers
with a cached Docker image and prepared bundle. Warm requests include Python
and IPC. Native time includes parsing, world setup and combat ticks.
RSS sums the worker processes after load.

The warm latency samples use the [1,316-tick reference attack](../examples/reference-19.32.4/attack.json).
The throughput batch alternates that attack with its no-deployment control.
The benchmark checks repeated scores and runs without state snapshots.
These measurements describe this small scenario. Larger villages, longer
battles and state capture can change the timings.

## Reproduce

Follow the [engine quickstart](../tools/clash-replay/README.md#first-combat).
From the engine checkout, run the benchmark with the archive used for the
quickstart.

```sh
python3 -B tools/clash-replay/benchmark.py \
  --resident-runtime /path/to/android-api34-x86_64.tar \
  --bundle .tools/game-runtime/19.32.4 \
  --workers 1 2 4 --samples 128 --warmup 24 --stress 512 \
  --output .tools/benchmark-docker.json
```

The JSON also reports latency percentiles, native stages, interactive reset
and step timings, parallel request latency, CPU time and per-worker RSS.
Use `--frames` to measure the cost of collecting four building snapshots.
