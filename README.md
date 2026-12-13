<h1 align="center">
  <img src="tools/village-viewer/web/playground-logo.svg" width="56" height="56" align="absmiddle" alt="">
  Clash Battle Engine
</h1>

<p align="center">
  <picture>
    <source media="(max-width: 720px)" srcset="docs/images/clash-playground-attack-mobile.gif">
    <img src="docs/images/clash-playground-attack.gif" width="100%" alt="Clash Playground replaying a three-star RC Walk Root Riders attack on a Town Hall 17 village">
  </picture>
</p>

<p align="center">
  <a href="docs/media/clash-playground-v1-demo.gif"><strong>Full tour (GIF)</strong></a>
  · <a href="docs/media/clash-playground-v1-en.mp4" title="Full tour with sound, 1 min, 21 MB">1080p MP4</a>
  · <a href="#run-locally">Quick start</a>
  · <a href="docs/README.fr.md">Français</a>
</p>

Build a base in the **Clash Playground** [village editor](tools/village-viewer/README.md#build-and-test-a-village), test it with a live or planned attack, then watch the [animated replay](tools/village-viewer/README.md#battle-animations) to see where troops broke through. All three modes use the native game engine with the updated 19.32.4 bridge. [Builder Base](tools/village-viewer/README.md#builder-base) and [Clan Capital](tools/village-viewer/README.md#clan-capital) support is experimental.

## Run locally

### Offline preview

Use the [preview](tools/village-viewer/README.md#explore-the-villages) to explore the 15 bundled Home Village layouts from Town Hall 7 through 19. It only requires Python 3.11 or later.

```sh
python3 tools/village-viewer/preview.py
```

### Editors and battles

Follow the [full app setup](tools/village-viewer/README.md#start-the-full-application) for Linux or Windows. Once the local game database is ready, you can start the editors, Builder Base and Clan Capital with `python3 tools/village-viewer/serve.py`.

To simulate a battle, follow the [engine quickstart](tools/clash-replay/README.md#first-combat). It uses the supported APK and Android NDK r30 to compile the bridge locally and verify a reference combat. Start the interface with the prepared runtime.

```sh
# Linux x86-64 or WSL2 with Docker and a local Android userland archive
bash tools/village-viewer/run_linux.sh --resident-runtime /path/to/android-api34-x86_64.tar

# Run the worker in an offline Android x86-64 VM through ADB
bash tools/village-viewer/run_linux.sh --android-serial emulator-5554
```

Open [Clash Playground](http://127.0.0.1:8788/). The offline gallery includes [15 Home Villages](examples/villages/), 15 Builder Bases and 30 Clan Capital layouts across all nine districts. Filter by district and level to find a base. Builder Base and Clan Capital layouts were reconstructed from public images. Terrain, traps, walls and building levels are estimates. The demo uses optional local artwork. Game assets and extracted tables stay on your machine.

## Simulation and replays

For the Home Village, the worker loads the native combat engine once and advances each battle tick by tick. Live and scheduled attacks share the same simulation code. Export a completed attack to inspect the village and replay its commands. The Python and C interfaces also support headless batch runs, stepping and optional state capture for strategy search and reinforcement learning. [Resident engine guide](tools/clash-replay/README.md)

This checkout contains the bridge sources and worker executable. The full runtime uses a locally supplied `libclash_sim.so`, `libg.so`, Android libraries and matching game data.

[Run a catalog layout through the API and open its replay](docs/catalog-replay.md). See the [reproducible benchmarks](docs/performance.md) for cold start, warm latency, throughput and worker memory.

<details>
<summary>Internal projects and history</summary>

| Project | Role |
| --- | --- |
| Clash Layout DB | Our catalog holds about 5,000 village layouts, organized by Town Hall level and base type. The 15 villages in Clash Playground come from this collection. |
| Clash Layout Resolver | Converts a share link into a structured layout. It can also export the opponent’s village as the game loads it for a multiplayer attack, including the actual building positions and levels. |
| Attack strategy scripts | We’re developing attack scripts for about 80 army compositions. Each strategy chooses where to deploy troops and when to cast spells. See the RC Walk Root Riders script in action at Town Hall 17 in [isometric view](docs/images/clash-playground-attack.gif) or [top-down view](docs/images/clash-playground-top-down.png). |
| Clash of Clans | Our research project documents combat mechanics, file formats and game assets. We keep reference data for each client version we study. |
| Clash RL | A reinforcement learning model plays attacks on the engine and uses battle outcomes to learn which actions to take. We plan to release the model. |

We started with a deterministic C++ simulator. Each new unit or defense added rules to reimplement and validate, and small timing differences could change the result of an attack. The C++ engine, viewer and screenshot are available in the [archive branch](https://github.com/NathanNT/clash-battle-engine/tree/archive).

</details>

The original code is [MIT licensed](LICENSE). Clash Playground, the video and the screenshots are unofficial fan content. [Supercell Fan Content Policy](https://supercell.com/en/fan-content-policy/)
