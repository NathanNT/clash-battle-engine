# Clash Battle Engine

Clash Playground lets you play and replay Clash of Clans attacks locally. Load a village layout, choose building levels and defense settings, then build or import an army. Play the attack live or schedule the commands and run it at full speed.

![Clash Playground replaying a Town Hall 17 RC Walk Root Riders attack played by a strategy script, from the first deployments to three stars and 100%](docs/images/clash-playground-attack.gif)

![The same attack in top-down view, with Invisibility and Overgrowth spells over the village core](docs/images/clash-playground-top-down.png)

## Run locally

Explore a sample village in the browser with Python 3.11 or later.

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

Open [Clash Playground](http://127.0.0.1:8788/). See the [Playground guide](tools/village-viewer/README.md#start-the-full-application) for exporting the Linux userland, starting from a Windows host and playing offline after caching the catalog.

## Simulation and replays

The worker loads the native combat engine once and advances each battle tick by tick. Live and scheduled attacks share the same simulation code. Export a completed attack to inspect the village and replay its commands. The Python and C interfaces also support headless batch runs, stepping and optional state capture for strategy search and reinforcement learning. [Resident engine guide](tools/clash-replay/README.md)

This checkout contains the bridge sources and worker executable. The full runtime uses a locally supplied `libclash_sim.so`, `libg.so`, Android libraries and matching game data.

[Run a catalog layout through the API and open its replay](docs/catalog-replay.md). See the [reproducible benchmarks](docs/performance.md) for cold start, warm latency, throughput and worker memory.

## Related projects

| Project | Access | Role |
| --- | --- | --- |
| [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) | Public | Catalog of village layouts and share links. |
| [Clash Layout Resolver](https://github.com/NathanNT/clash-layout-resolver) | Private | Exports share links as structured layouts. |
| [Clash of Clans](https://github.com/NathanNT/clash-of-clans) | Private | Versioned research and reference data for the game mechanics, assets and formats. |
| Clash RL | Coming soon | Reinforcement learning model that plays attacks on this engine. Work in progress. |

We started with a deterministic C++ simulator. Each new unit or defense added rules to reimplement and validate, and small timing differences could change the result of an attack. The C++ engine, viewer and screenshot are available in the [archive branch](https://github.com/NathanNT/clash-battle-engine/tree/archive).

The original code is [MIT licensed](LICENSE). Clash Playground and the screenshots are unofficial fan content. [Supercell Fan Content Policy](https://supercell.com/en/fan-content-policy/)

[EN](README.md) · [FR](README.fr.md)
