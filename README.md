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
  · <a href="#contributing">Contributing</a>
  · <a href="docs/README.fr.md">Français</a>
  · <a href="docs/README.zh-CN.md">简体中文</a>
</p>

Build a base in the **Clash Playground** [village editor](tools/village-viewer/README.md#build-and-test-a-village), test it with a live or planned attack, then watch the [animated replay](tools/village-viewer/README.md#battle-animations) to see where troops broke through. All three modes use the native game engine with the updated 19.32.4 bridge, which also runs the 19.32.21 library. [Builder Base](tools/village-viewer/README.md#builder-base) and [Clan Capital](tools/village-viewer/README.md#clan-capital) support is experimental.

**A neural network learns to attack with this engine**, first by copying, then from its own battles. The paper, the results and the examination tools are in [AI play Clash](https://github.com/NathanNT/AI-play-clash).

## Run locally

### Offline preview

From the repository root, run the preview with Python 3.11 or later. On Windows, replace `python3` with `py -3`.

```sh
python3 tools/village-viewer/preview.py
```

With the server running, open [TH17 War #132 in isometric view](http://127.0.0.1:8788/?layout=th17-76f4e8ad7e7993e8) or [TH19 Defense #10 in top-down view](http://127.0.0.1:8788/?layout=th19-2f03efe41b696c5f&view=plan). Click a building to inspect it. Bookmark the page to return to the same village and view.

The [preview](tools/village-viewer/README.md#explore-the-villages) uses geometric markers for 15 Home Villages from TH7 to TH19. The [full demo](docs/media/clash-playground-v1-demo.gif) shows combat with optional local artwork.

### Editors and battles

1. Choose your [runtime](tools/village-viewer/README.md#start-the-full-application) and check the supported APK version. Use Docker with a local Android system archive on Linux or WSL2, or connect an offline Android x86-64 VM over ADB.
2. Follow the [engine quickstart](tools/clash-replay/README.md#first-combat) to build the bridge with Android NDK r30 and prepare the game database. The [reference battle](examples/reference-19.32.4/result.json) should give **3 stars, 100% destruction, final tick 1316** on three consecutive runs.
3. If the preview is running, stop it with `Ctrl+C` to free port 8788.

**Editors only.** With the database ready, run these commands in the same Python environment.

```sh
python3 -m pip install jsonschema==4.25.1
python3 tools/village-viewer/serve.py
```

**Editors and battles.** Use one of the Linux commands below or follow the [Windows instructions](tools/village-viewer/README.md#android-x86-64-vm). The Linux launcher installs `jsonschema` if needed.

```sh
# Linux x86-64 or WSL2 with Docker and a local Android userland archive
bash tools/village-viewer/run_linux.sh --resident-runtime /path/to/android-api34-x86_64.tar

# Run the worker in an offline Android x86-64 VM through ADB
bash tools/village-viewer/run_linux.sh --android-serial emulator-5554
```

Open [Clash Playground](http://127.0.0.1:8788/). The offline gallery includes [15 Home Villages](examples/villages/), 15 Builder Bases and 30 Clan Capital layouts across all nine districts. Filter by district and level to find a base. Builder Base and Clan Capital layouts were reconstructed from public images. Terrain, traps, walls and building levels are estimates. Game assets and extracted tables stay on your machine.

## Simulation and replays

For the Home Village, the worker loads the native combat engine once and advances each battle tick by tick. Live and scheduled attacks share the same simulation code. Export a completed attack to inspect the village and replay its commands. The Python and C interfaces also support headless batch runs, stepping and optional state capture for strategy search and reinforcement learning. [Resident engine guide](tools/clash-replay/README.md)

This checkout contains the bridge sources and worker executable. The full runtime uses a locally supplied `libclash_sim.so`, `libg.so`, Android libraries and matching game data.

[Run a catalog layout through the API and open its replay](docs/catalog-replay.md). See the [reproducible benchmarks](docs/performance.md) for cold start, warm latency, throughput and worker memory.

<details>
<summary>Internal projects and history</summary>

| Project | Role |
| --- | --- |
| [AI play Clash](https://github.com/NathanNT/AI-play-clash) | We train a reinforcement learning model on simulated battles to explore AI-assisted coaching. The paper, the results and the examination tools are public. The full training pipeline and model weights remain private. |
| Attack strategy scripts | Our scripts run only in offline simulations. We’re developing strategies for about 80 army compositions to test troop placement and spell timing. Watch RC Walk Root Riders at Town Hall 17 in [isometric view](docs/images/clash-playground-attack.gif) or [top-down view](docs/images/clash-playground-top-down.png). |
| video-to-sim | Early research. We use computer vision to rebuild a recorded attack in the offline simulator, with the village, the army and the order of deployments. It never connects to the game. |
| Clash of Clans | Our research project documents combat mechanics, file formats and game assets. We keep reference data for each client version we study. |
| Clash Layout DB | Our catalog holds about 5,000 layouts, organized by Town Hall level and base type. It supplied the [15 Home Village layouts](examples/villages/) bundled with Clash Playground. |
| Visual Layout Resolver | We use computer vision to reconstruct villages from screenshots without connecting to the game. This is how we built the [15 Builder Base and 30 Clan Capital layouts](tools/village-viewer/web/public-plans.json). |
| Clash Layout Resolver | This internal tool uses a signed-in game session to retrieve layouts from share links. The connected resolver is separate from the simulator. This repository includes only the [offline tools for processing saved layouts](tools/share-link-resolver/). |

We started with a deterministic C++ simulator. Each new unit or defense added rules to reimplement and validate, and small timing differences could change the result of an attack. The C++ engine, viewer and screenshot are available in the [archive branch](https://github.com/NathanNT/clash-battle-engine/tree/archive).

</details>

## Contributing

We welcome bug reports, translations, documentation fixes and improvements to the simulator or Playground.

1. **Report a bug or suggest a feature.** Check [existing issues](https://github.com/NathanNT/clash-battle-engine/issues) or [open a new one](https://github.com/NathanNT/clash-battle-engine/issues/new). For a bug, include your OS, the mode you used, steps to reproduce it and the expected and actual results.
2. **Propose a change.** [Fork the repository](https://github.com/NathanNT/clash-battle-engine/fork), create a branch in your fork and push your changes there. On GitHub, choose **Compare & pull request** and set the target to `NathanNT/clash-battle-engine:main`. Explain the change and link any related issue.
3. **Explain how you checked it.** For documentation, check the links in the languages you edited. For code, run the relevant [Playground tests](tools/village-viewer/README.md#test) or [reference battle](tools/clash-replay/README.md#first-combat) and mention anything you couldn't test.

Keep APKs, proprietary game libraries, extracted assets and personal data out of issues and pull requests. A small example using a [bundled village](examples/villages/) is ideal for reporting a battle discrepancy.

---

This material is unofficial and is not endorsed by Supercell. For more information, see [Supercell’s Fan Content Policy](https://supercell.com/en/fan-content-policy/).

[Full disclaimer](DISCLAIMER.md) · [MIT license for original code](LICENSE)
