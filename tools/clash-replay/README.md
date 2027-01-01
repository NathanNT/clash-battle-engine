# Resident simulation library

[EN](README.md) · [FR](README.fr.md) · [简体中文](README.zh-CN.md)

The bridge runs the pinned Clash of Clans 19.32.4 or 19.32.21 Android
x86-64 combat library in local resident workers. The library version is
recognised from its own signature when `libg.so` is loaded, so the same
worker serves both builds. Each worker loads its tables once and holds one
battle context at a time. The web application and Python clients use the
same workers.

## First combat

Use Python 3.11 or later, Android NDK r30 and the
[supported universal APK](../village-viewer/README.md#start-the-full-application).
For Linux x86-64 or WSL2, supply the local Android userland archive and
start Docker. See [how to export the userland](../village-viewer/README.md#linux-x86-64-or-wsl2).

```sh
python3 -B tools/clash-replay/verify_reference.py \
  --apk /path/to/Clash.apk --ndk /path/to/android-ndk-r30 \
  --resident-runtime /path/to/android-api34-x86_64.tar
```

For an offline Android x86-64 VM, use `--android-serial emulator-5554`
instead of `--resident-runtime`. On Windows, run the command with
`py -3` and Windows paths. Set `--adb /path/to/adb` if needed.

The first run compiles the worker and bridge and prepares the game tables
from the APK. It stores the binaries under `.tools/game-runtime/` and
checks the reference combat three times, plus a no-deployment control.
To upgrade an existing runtime, stop the server and repeat the command with `--ndk`. This rebuilds the worker and bridge while keeping the local tables. Without `--ndk`, the launcher reuses the prepared files.

## TH19 building variants

For the default Home Village layout (slot `0`), the Town Hall entry in
`level.buildings` uses `"lvl": 18` and `"building_variant": {"0": 119000001}`
for the Archer Town Hall. The native loader expects a per-layout object.
A bare numeric ID is ignored. Preserve the layout keys in recorded replays.

The defender must also qualify for the variant. For a synthetic replay, include
a level 17 Laboratory (`data: 1000007`, `lvl: 16`) in the village and level 15
Archers (`{"id": 4000001, "cnt": 14}`) in `defender.unit_upgrades`.
An eligible attacker entering range triggers the native spawn.

Rebuild cached bridges with the first command above, including both `--apk`
and `--ndk`. It now checks a TH19 replay with and without the variant.
To repeat this check on a prepared runtime, pass `--check-variants` to
`verify_reference.py` with your usual runtime arguments.

## Builder Base and Clan Capital

Start with `simulate` in [native_trial.py](../village-viewer/native_trial.py) for the board, army and orders. [replay_document.c](replay_document.c) loads that state into the engine. Compatible workers advertise `districtReplayVersion: 1`.

To test the 45 catalog layouts after setup, set `CLASH_TRIAL_RUNTIME` to the Android userland archive path on Linux or `CLASH_TRIAL_SERIAL` to the offline Android VM serial. Then run `python3 -B -m unittest discover -s tools/village-viewer -p test_native_trial.py`.

## Local runtime

The checkout ships the worker executable in [`bin/android-x86_64/`](bin/android-x86_64/).
Place a matching local copy of `libclash_sim.so` in the same directory.
The [Playground launcher](../village-viewer/README.md#start-the-full-application)
uses that bridge and the pinned universal APK to prepare the runtime and game tables.

```sh
python3 tools/clash-replay/prepare_game.py --apk /path/to/Clash.apk
python3 tools/clash-replay/verify_reference.py --android-serial emulator-5554
```

For Linux, use the local Android userland archive described in the launcher guide.

```sh
python3 tools/clash-replay/verify_reference.py --resident-runtime /path/to/android-api34-x86_64.tar
```

The previous RL archives are also supported.

- A bundled `rootfs.tar` provides the Android x86-64 Bionic linker and system
  libraries, the matching game library at
  `/data/local/tmp/clash-bundle/lib/libg.so`, its native dependencies
  alongside it and the battle tables under
  `/data/local/tmp/clash-bundle/assets/`.
- `workspace.tar.gz` supplies files with these paths relative to its root.
  The launcher restores the allowlisted data entries from the archive.

| Path | Contents |
| --- | --- |
| `extracts/derived/game-data-19.32.4/game_database/` and `release.json` | Game entities and build metadata. |
| `extracts/derived/game-data-19.32.4/decoded/` | Decoded game tables used by the viewer’s configuration and progression tools. |
| `extracts/derived/offline-replay-19.32.4/th19-yeti9-local.json` | Same-build native template for constructing attacks. |
| `extracts/derived/layout-resolution-catalog/layouts/` | Resolved villages for the catalog. Optional if you import individual layouts. |
| `extracts/derived/clash-layout-db/data/` | Optional catalog metadata. |
| `extracts/derived/village-viewer/compositions/` | Optional saved compositions. |

Use the 19.32.4 or 19.32.21 x86-64 library with content from the same
version. The tables and libraries are not part of this repository and must
come from your own copy of the game. When supplied a
prepared bundle, Docker uses its worker and bridge. With legacy archives
and bundles, Docker can use a compatible worker and bridge from the checkout.
Use a bundle built from this checkout for all current features.
The Python process and containers can operate offline once the local assets
and Python package are installed.

## Verify the archived runtime

```sh
python3 -B tools/clash-replay/verify_reference.py --resident-runtime /path/to/rootfs.tar
```

The command runs the checked-in native replay three times on a resident worker
and checks its stars, destruction and final tick against the recorded result.
It also runs the scenario with deployments removed and checks the score.

## Python

Add `tools/clash-replay/` to your Python import path. The runtime command
loads a Bionic environment or runs the supplied image with Docker.

```python
import json
from pathlib import Path

from clash_sim import ReplayPool
from linux_runtime import linux_worker_command

command = linux_worker_command(archive=Path("/path/to/rootfs.tar"))
document = json.loads(Path("examples/reference-19.32.4/attack.json").read_bytes())
first_tick = document["cmd"][0]["c"]["base"]["t"]

with ReplayPool(2, worker_command=command) as pool:
    score = pool.run(document)
    batch = pool.run_many([document, {**document, "cmd": []}])
    with pool.session({**document, "cmd": []}) as battle:
        battle.live_step(first_tick, buildings=False, actors=False)
        observation = battle.live_step(first_tick + 1, document["cmd"], actor_health=True)
        battle.reset()
```

`run` and `run_many` accept a native document or its UTF-8 bytes.
`ticks` and `actor_ticks` independently sample buildings and actors at
absolute ticks. Each accepts up to 512 sorted, unique ticks.
`actor_health`, `projectiles`, `spells` and `defenses` add optional
observations when supported by the worker.

A session leases one worker. `step_to` advances the session and can deploy
a camp troop. `live_step` queues native commands at the current tick and
advances toward the requested tick. `commandApplied` reports the observed
status of a single command. `null` indicates an immediate confirmation
was unavailable. Use `recalls=True` to observe Recall groups with a compatible worker.

One tick is 16 ms. Coordinates use 512 native units per tile.
Omit visual observations to measure score-only speed. A reset reloads the
scenario into the same worker while keeping its game tables in memory.
`pool.memory()` reports worker RSS and CPU time.

## Build the bridge

Android NDK r30 builds both released binaries from the checked-in sources.

```sh
python3 -B tools/clash-replay/clash_sim.py \
  --worker-dir tools/clash-replay/bin/android-x86_64 --ndk /path/to/android-ndk-r30
```

The C entry points are declared in [`clash_sim.h`](clash_sim.h). Call
`clash_initialize` with the game library and data paths. Use `clash_run`
for a whole replay, or `clash_load`, `clash_live_step`, `clash_state` and
`clash_close` to drive a session. Use the corresponding release functions
for observation buffers.

The earlier ARM64 client-assisted reference runner remains available with
its own build profile in [`build.ps1`](build.ps1) and
[`inspect_document.py`](inspect_document.py).

## Benchmark and training example

Once the launcher has restored the matching data, run the benchmark or learning example.

```sh
python3 -B tools/clash-replay/benchmark.py --resident-runtime /path/to/rootfs.tar --workers 1 2 4
python3 -B tools/clash-replay/rl_example.py --resident-runtime /path/to/rootfs.tar
```

The benchmark checks repeat results while collecting cold setup time,
resident p50/p95/p99 latency, parallel throughput and memory.
See the [published measurements](../../docs/performance.md) for the command
with a separately prepared bundle and Android userland archive.
The [training example](rl_example.py) runs two native environments and
computes a reward from building health and stars.
