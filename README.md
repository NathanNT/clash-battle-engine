# Clash Battle Engine

Clash Playground lets you play and replay Clash of Clans attacks locally. Load a village layout, choose building levels and defense settings, then build or import an army. Play the attack live or schedule the commands and run it at full speed.

![Clash Playground in isometric view with Town Hall 18 Defense #1 and an army ready to deploy](docs/images/clash-playground-isometric.png)

![The same village in top-down view with its grid, walls and buildings](docs/images/clash-playground-top-down.png)

## Run locally

Explore a sample village in the browser with Python 3.11 or later.

```sh
python3 tools/village-viewer/preview.py
```

For live battles, scheduled attacks and replay import, use the local Android x86-64 19.32.4 runtime and matching data on Linux or WSL2. Put `rootfs.tar` and `workspace.tar.gz` in the same directory and run the launcher.

```sh
bash tools/village-viewer/run_linux.sh --resident-runtime /path/to/rootfs.tar
```

Open [Clash Playground](http://127.0.0.1:8788/). The launcher prepares the Python dependency, restores the local data and loads the bundled bridge into the runtime. See the [Playground guide](tools/village-viewer/README.md) for requirements, alternate paths and troubleshooting.

## Simulation and replays

The worker loads the native combat engine once and advances each battle tick by tick. Live and scheduled attacks share the same simulation code. Export a completed attack to inspect the village and replay its commands. The Python and C interfaces also support headless batch runs, stepping and optional state capture for strategy search and reinforcement learning. [Resident engine guide](tools/clash-replay/README.md)

This checkout contains the original bridge `libclash_sim.so`, its worker executable and sources. The full runtime uses a locally supplied copy of `libg.so`, Android libraries and matching game data.

## Related projects

| Project | Access | Role |
| --- | --- | --- |
| [Clash Layout DB](https://github.com/NathanNT/clash-layout-db) | Public | Catalog of village layouts and share links. |
| [Clash Layout Resolver](https://github.com/NathanNT/clash-layout-resolver) | Private | Exports share links as structured layouts. |
| [Clash of Clans](https://github.com/NathanNT/clash-of-clans) | Private | Versioned research and reference data for the game mechanics, assets and formats. |

We started with a deterministic C++ simulator. Each new unit or defense added rules to reimplement and validate, and small timing differences could change the result of an attack. The C++ engine, viewer and screenshot are available in the [archive branch](https://github.com/NathanNT/clash-battle-engine/tree/archive).

The original code is [MIT licensed](LICENSE). Clash Playground and the screenshots are unofficial fan content. [Supercell Fan Content Policy](https://supercell.com/en/fan-content-policy/)

[EN](README.md) · [FR](README.fr.md)
