# Clash Playground

[EN](README.md) · [FR](README.fr.md)

Use the browser to inspect layouts and run battles with the local resident engine.

## Explore the villages

Run the preview from the checkout with Python 3.11 or later.

```sh
python3 tools/village-viewer/preview.py
```

Open [localhost:8788](http://127.0.0.1:8788/). The preview uses the same
renderer as the full application with 15 bundled layouts and geometric
markers. Use **Isometric** or **Top-down**, inspect a placement, drag to pan,
and use the wheel or the zoom buttons. The **EN** and **FR** links select the
language. On Windows, use `py -3` in place of `python3`.

## Start the full application

Use Python 3.11 or later and the [universal APK 19.32.4 (190032005)](https://www.apkmirror.com/apk/supercell/clash-of-clans/clash-of-clans-19-32-4-release/clash-of-clans-19-32-4-2-android-apk-download/), with the following SHA-256.

```text
99b5441d2a85602801d3eedb14f37240641716f6e295c1c8a8dac5809d210bb0
```

Follow the [engine quickstart](../clash-replay/README.md#first-combat) to compile the bridge and prepare the local game database and bundle. If you already built the compatible bridge separately, place it in [the worker directory](../clash-replay/bin/android-x86_64/) and pass `--apk` to prepare the same cache. The app reads the [15 included villages](../../examples/villages/) from disk. Both the worker in Docker and the Android VM run offline. The browser server listens on [localhost:8788](http://127.0.0.1:8788/).

### Linux x86-64 or WSL2

Install Docker and start its daemon. With an already exported Android 14 x86-64 Bionic archive, run the launcher from the checkout.

```sh
bash tools/village-viewer/run_linux.sh --apk /path/to/Clash.apk --resident-runtime /path/to/android-api34-x86_64.tar
```

To create the archive once, boot an Android 14 (API 34) Google APIs x86-64 userdebug emulator. Enable airplane mode in the VM and keep Wi-Fi off. Use `adb devices` to identify its serial. The exporter reads the system libraries from that VM through its standard `su 0` shell. The default destination is `.tools/game-runtime/android-api34-x86_64.tar`, which the launcher discovers automatically. Subsequent Linux launches can run with the VM shut down.

```sh
python3 tools/clash-replay/export_bionic.py --android-serial emulator-5554
bash tools/village-viewer/run_linux.sh --apk /path/to/Clash.apk
```

### Android x86-64 VM

Keep the same VM offline with Wi-Fi off. The host serves the web application and sends battle inputs to its worker over ADB.

```sh
bash tools/village-viewer/run_linux.sh --apk /path/to/Clash.apk --android-serial emulator-5554
```

From Windows or another compatible host with Python and Android platform tools, run the equivalent commands from the checkout.

```sh
python -m pip install jsonschema==4.25.1
python tools/village-viewer/serve.py --apk /path/to/Clash.apk --android-serial emulator-5554
```

| Option | Use |
| --- | --- |
| `--prefetch-layouts` | Read and check each bundled JSON document at startup. |
| `--offline-layouts` | Use the bundled selection, also the default on a fresh checkout. |
| `--no-public-layouts` and `--layouts` | Select a local layout directory. |
| `--port 8789` | Choose a different browser port. |
| `--resident-workers 4` | Select the size of the worker pool. A live attack reserves one worker. |
| `--replay-adb /path/to/adb` | Use an explicit ADB executable for the VM. |
| `--sprite-archive` and `--rendered-sprites` | Supply local sprites. The renderer uses shapes where sprites are unavailable. |
| `--resident-data` | Restore data from an existing compatible RL workspace archive. |

The launcher can also reuse an existing Bionic installation or the previous `rootfs.tar` and `workspace.tar.gz` pair. See the [runtime guide](../clash-replay/README.md#local-runtime) for the layouts of those files and the reference replay check.

## Set up an attack

1. Pick a Town Hall and a catalog layout, or import a resolved JSON, JCL or
   synthetic CJSON layout. Choose **Minimum**, **Progress** or
   **Supercharge**. Progress controls for buildings and walls are independent.
2. Select a building to inspect it. Configurable defenses expose targeting,
   orientation, ammo, defending heroes, Clan Castle troops or crafted
   defenses where those settings exist. **Settings** highlights layouts
   with estimated, supplied or edited settings.
3. Open **Attack**. Import an army link or JSON, choose a saved army, or
   open the **Army composition editor**. Format 2 supports spells,
   heroes, equipment, pets and siege garrisons. Format 1 contains camp troops.
4. In **Battle rules**, choose a modifier or set **Army progression** to
   adjust troops, heroes, spells, hero equipment and siege machines.
   The selected attacking Town Hall can differ from the village's.
   Progression uses the caps at the previous and selected Town Halls.
   The siege levels follow the Workshop's requirements.

In **Planned**, add an attack order by selecting a card, second and tile.
After deploying a hero or siege machine, add its ability or release command.
Choose independent display layers for buildings, actors, orders, projectiles,
spells and defense states. Playback speed and refresh rate are separate.
Use **Instant** with an empty layer selection for a score-only run.

In **Live**, choose **Prepare attack**. The first accepted deployment
starts the combat clock, or the engine starts when the 30-second scouting
window expires. Play at ×1, ×2, ×4 or a custom speed, and pause or resume
at any time. The engine validates placements. Select **Recalled units**
after a Recall spell to redeploy the original group.

Download a completed attack as JSON and open it again with **Open replay
file**. The replay uses the recorded village, army and action ticks.
The application is available in English and French.

## API

The local API accepts JSON. Use `Accept-Language: en` or `fr` to choose
the language of messages and catalog labels.

| Endpoint | Use |
| --- | --- |
| `GET /api/layouts` | Read the indexed layouts. |
| `POST /api/scene` | Generate a scene and get its `layoutRevision`. |
| `GET /api/army-catalogue` | List army entities, levels and compatibility data. |
| `GET`, `POST /api/army-library` | List and save compositions. |
| `POST /api/army` | Import a link, validate a composition or preview army progression. |
| `POST /api/inference` | Schedule orders and calculate a replay. |
| `POST /api/live` | Open an interactive battle. |
| `POST /api/live/{id}/step` | Read state, apply an action, change speed or control the battle. |
| `GET /api/live/{id}/recording` | Download a completed native document. |
| `POST /api/replay` | Import and replay a native document or a `clash-playground-replay` envelope. |

Pass the same scene selection and `layoutRevision` when starting an attack
from the catalog. Use `"recording": true` in a planned attack to include
a replay file with its expected stars, destruction and final tick.
See the [catalog replay example](../../docs/catalog-replay.md). Add these settings to the
preview, planned or live request to derive reproducible attacker levels.

```json
{"armyProgression":{"townHall":12,"method":"grouped","percent":50,"seed":24}}
```

The available methods are `uniform`, `random` and `grouped`.
`troopProgression` remains available for integrations that adjust camp
troops alone. Python callers can use `apply_army_progression` from
`troop_progression.py` and pass the returned Town Hall to
`build_replay(..., army_town_hall=town_hall)`.

## Test

```sh
node tools/village-viewer/test-village-depth.mjs
node tools/village-viewer/test-live-mode.mjs
node tools/village-viewer/test-replay-clock.mjs
```

The frontend checks cover wall drawing order, replay timing and live
command serialization. See the [native guide](../clash-replay/README.md)
to verify the reference replay. The locally hosted Papicons, Lucide star
and fonts carry their notices under [`web/`](web/).
