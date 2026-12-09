# Clash Battle Engine

Clash Playground lets you play and replay Clash of Clans attacks locally. Load a village layout, choose building levels and defense settings, then build or import an army. Play the attack live or schedule the commands and run it at full speed.

![Clash Playground in isometric view with Town Hall 18 Defense #1 and an army ready to deploy](docs/images/clash-playground-isometric.png)

![The same village in top-down view with its grid, walls and buildings](docs/images/clash-playground-top-down.png)

## Run locally

Explore a sample village in the browser with Python 3.11 or later.

```sh
python3 tools/village-viewer/preview.py
```

For combat, supply the [universal APK 19.32.4 (190032005)](https://www.apkmirror.com/apk/supercell/clash-of-clans/clash-of-clans-19-32-4-release/clash-of-clans-19-32-4-2-android-apk-download/) and a matching local `libclash_sim.so` bridge. The launcher verifies the files and builds the game tables and worker bundle locally. The app fetches the public catalog from [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) and caches Town Hall packs as you open them.

```sh
# Linux x86-64 or WSL2 with Docker and a local Android userland archive
bash tools/village-viewer/run_linux.sh --apk /path/to/Clash.apk --resident-runtime /path/to/android-api34-x86_64.tar

# Run the worker in an offline Android x86-64 VM through ADB
bash tools/village-viewer/run_linux.sh --apk /path/to/Clash.apk --android-serial emulator-5554
```

Open [Clash Playground](http://127.0.0.1:8788/). See the [Playground guide](tools/village-viewer/README.md#start-the-full-application) for exporting the Linux userland, starting from a Windows host and playing offline after caching the catalog.

## Simulation and replays

The worker loads the native combat engine once and advances each battle tick by tick. Live and scheduled attacks share the same simulation code. Export a completed attack to inspect the village and replay its commands. The Python and C interfaces also support headless batch runs, stepping and optional state capture for strategy search and reinforcement learning. [Resident engine guide](tools/clash-replay/README.md)

This checkout contains the bridge sources and worker executable. The full runtime uses a locally supplied `libclash_sim.so`, `libg.so`, Android libraries and matching game data.

## Related projects

| Project | Access | Role |
| --- | --- | --- |
| [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) | Public | Catalog of village layouts and share links. |
| [Clash Layout Resolver](https://github.com/NathanNT/clash-layout-resolver) | Private | Exports share links as structured layouts. |
| [Clash of Clans](https://github.com/NathanNT/clash-of-clans) | Private | Versioned research and reference data for the game mechanics, assets and formats. |

We started with a deterministic C++ simulator. Each new unit or defense added rules to reimplement and validate, and small timing differences could change the result of an attack. The C++ engine, viewer and screenshot are available in the [archive branch](https://github.com/NathanNT/clash-battle-engine/tree/archive).

The original code is [MIT licensed](LICENSE). Clash Playground and the screenshots are unofficial fan content. [Supercell Fan Content Policy](https://supercell.com/en/fan-content-policy/)

[EN](README.md) · [FR](README.fr.md)
