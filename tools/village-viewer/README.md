# Clash Playground

[EN](README.md) · [FR](README.fr.md)

Use the browser to inspect layouts and run battles with the local resident engine.

## Explore a sample

Run the preview from the checkout with Python 3.11 or later.

```sh
python3 tools/village-viewer/preview.py
```

Open [localhost:8788](http://127.0.0.1:8788/). The preview uses the same
renderer as the full application with an original sample layout and geometric
markers. Use **Isometric** or **Top-down**, inspect a placement, drag to pan,
and use the wheel or the zoom buttons. The **EN** and **FR** links select the
language. On Windows, use `py -3` in place of `python3`.

## Start the full application

Use Linux x86-64 or WSL2, Python 3.11 or later, and a compatible
**Clash of Clans 19.32.4 Android x86-64** runtime. With a local
`rootfs.tar` and its matching `workspace.tar.gz`, run the Docker-backed launcher.

```sh
bash tools/village-viewer/run_linux.sh --resident-runtime /path/to/rootfs.tar
```

The launcher installs `jsonschema` in a checkout-local virtual environment
if needed. It imports the runtime into Docker once, restores the required
data under `extracts/derived/`, then starts two native workers and the
web server on loopback. The worker containers have networking disabled.
Open [localhost:8788](http://127.0.0.1:8788/).

| Option | Use |
| --- | --- |
| `--resident-data /path/to/workspace.tar.gz` | Select the data archive explicitly. The launcher normally looks next to the runtime. |
| `--port 8789` | Choose another port if one is in use. |
| `--resident-workers 4` | Set the size of the worker pool. A live attack reserves one worker. |
| `--layouts /path/to/layouts` | Load an additional or replacement folder of resolved OpenLayout files. |
| `--army-library /path/to/armies` | Read and save editable armies in another directory. |
| `--sprite-archive /path/to/assets` | Load local viewer artwork. |
| `--rendered-sprites /path/to/renders` | Prefer local renders organized by asset container and export name. |

`CLASH_PLAYGROUND_PYTHON` selects an existing environment. With Bionic
already installed on Linux and the data already restored, the launcher can
start without Docker. Pass `--resident-bundle /path/to/bundle` when the
installed runtime uses a nondefault bundle directory. The [runtime
contract](../clash-replay/README.md#local-runtime) lists the required files.
On WSL2, a checkout in the Linux home directory speeds up the first restore
of the large layout and game-data catalog.

The full mode needs game files supplied locally. A release or search index
snapshot from another game version is incompatible with the pinned worker.
If Docker cannot start, confirm the daemon is running and accessible to the
current user. If game data are missing, check the archive and entry paths.
Without matching local artwork, the map uses geometric markers. The root
README screenshots show the full application with local artwork.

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
from the catalog. A saved replay envelope can carry expected stars,
destruction and final tick for comparison. Add these settings to the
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
