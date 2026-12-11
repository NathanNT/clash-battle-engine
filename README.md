# Clash Battle Engine

Clash Playground lets you play and replay Clash of Clans attacks locally. Load a village layout, choose building levels and defense settings, then build or import an army. Play the attack live or schedule the commands and run it at full speed.

![Clash Playground replaying a Town Hall 17 RC Walk Root Riders attack played by a strategy script, from the first deployments to three stars and 100%](docs/images/clash-playground-attack.gif)

![The same attack in top-down view, with Invisibility and Overgrowth spells over the village core](docs/images/clash-playground-top-down.png)

## Run locally

Explore 15 bundled villages from Town Hall 7 through 19 in the browser with Python 3.11 or later.

```sh
python3 tools/village-viewer/preview.py
```

For combat, follow the [engine quickstart](tools/clash-replay/README.md#first-combat). It uses the supported APK and Android NDK r30 to compile the bridge locally and verify a reference combat. Start the interface with the prepared runtime.

```sh
# Linux x86-64 or WSL2 with Docker and a local Android userland archive
bash tools/village-viewer/run_linux.sh --resident-runtime /path/to/android-api34-x86_64.tar

# Run the worker in an offline Android x86-64 VM through ADB
bash tools/village-viewer/run_linux.sh --android-serial emulator-5554
```

Open [Clash Playground](http://127.0.0.1:8788/). The full application uses the same [15 villages](examples/villages/) offline. See the [Playground guide](tools/village-viewer/README.md#start-the-full-application) for Linux and Windows setup.

## Simulation and replays

The worker loads the native combat engine once and advances each battle tick by tick. Live and scheduled attacks share the same simulation code. Export a completed attack to inspect the village and replay its commands. The Python and C interfaces also support headless batch runs, stepping and optional state capture for strategy search and reinforcement learning. [Resident engine guide](tools/clash-replay/README.md)

This checkout contains the bridge sources and worker executable. The full runtime uses a locally supplied `libclash_sim.so`, `libg.so`, Android libraries and matching game data.

[Run a catalog layout through the API and open its replay](docs/catalog-replay.md). See the [reproducible benchmarks](docs/performance.md) for cold start, warm latency, throughput and worker memory.

## Internal projects

| Project | Role |
| --- | --- |
| Clash Layout DB | Our catalog holds about 5,000 village layouts, organized by Town Hall level and base type. The 15 villages in Clash Playground come from this collection. |
| Clash Layout Resolver | Converts a share link into a structured layout. It can also export the opponent’s village as the game loads it for a multiplayer attack, including the actual building positions and levels. |
| Attack strategy scripts | We’re developing attack scripts for about 80 army compositions. Each strategy chooses where to deploy troops and when to cast spells. The RC Walk Root Riders script played the Town Hall 17 attack shown above. |
| Clash of Clans | Our research project documents combat mechanics, file formats and game assets. We keep reference data for each client version we study. |
| Clash RL | A reinforcement learning model plays attacks on the engine and uses battle outcomes to learn which actions to take. We plan to release the model. |

We started with a deterministic C++ simulator. Each new unit or defense added rules to reimplement and validate, and small timing differences could change the result of an attack. The C++ engine, viewer and screenshot are available in the [archive branch](https://github.com/NathanNT/clash-battle-engine/tree/archive).

The original code is [MIT licensed](LICENSE). Clash Playground and the screenshots are unofficial fan content. [Supercell Fan Content Policy](https://supercell.com/en/fan-content-policy/)

[EN](README.md) · [FR](README.fr.md)
