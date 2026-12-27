# Clash Playground

[EN](README.md) · [FR](README.fr.md) · [简体中文](README.zh-CN.md)

Inspect layouts, design villages and test attacks in your browser. The full application supports Home Village, Builder Base and Clan Capital.

## Explore the villages

Run the preview from the checkout with Python 3.11 or later.

```sh
python3 tools/village-viewer/preview.py
```

Open [localhost:8788](http://127.0.0.1:8788/). The preview uses the same
renderer as the full application with 15 bundled layouts and geometric
markers. Use **Isometric** or **Top-down**, inspect a placement, drag to pan,
and use the wheel or the zoom buttons. On Windows, use `py -3` in place of
`python3`. The gear opens **Settings**. English and Dark are the defaults.
You can select French and switch between Dark, Light, Clash and Minimal.
The browser remembers your preferences. Editing and combat require the full application.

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

## Build and test a village

1. Open **Village editor → New**. Choose a village type, name it and pick a **Blank layout** or an **Example layout**. Set the starting level and select **Create and edit**.
2. Place buildings and traps, drag to move them and select a building to adjust its level. Choose **Walls** and drag across the board to draw a line of walls. Use **Undo** and **Redo** to revise it.
3. Choose **Save** to keep the layout in this browser under **Play → My villages**. Use **Export JSON** to take it to another device.
4. In **Army editor**, select the same village type and build your army. Return to the layout and choose **Test**.

Click the layout name to browse 15 Home Villages, 15 Builder Bases (BH3–10) and 30 Clan Capital layouts. The first nine Capital cards show one layout per district. Filter by district and level to browse five Capital Peaks (levels 6–10) and 25 layouts across the other eight districts. Use the stage controls to switch between the two boards of a Builder Base. **My villages** only lists your own saves.

The updated 19.32.4 bridge runs all three modes with `libg.so`. Follow the [engine quickstart](../clash-replay/README.md#first-combat) to upgrade an existing installation.

For editing without a worker, follow the [editor setup](../../README.md#editors-and-battles) to install `jsonschema` and start `serve.py` with the prepared database. The two experimental modes then use a simplified preview in the browser.

The share-link resolver cannot yet recover the full state of a district or a Builder Base. The [45 layouts](web/public-plans.json) were reconstructed from public images and include their source URLs. Check terrain, levels, traps, walls, orientations and previous damage before comparing a simulation with a real attack.

### Builder Base

Set **Starting camps** when creating the base. Use **Both villages** to see the two stages side by side, or use the arrows to switch between the Builder village and O.T.T.O’s Outpost.

Choose the Battle Machine or the Battle Copter for each stage. Select a deployed card and choose **Activate ability** in **Live** mode. In **Planned** mode, set the time and choose **Schedule ability**. Unscheduled cards keep their automatic behaviour. Passive abilities need no input. Clear the first stage and select **To the outpost** to carry surviving troops into the second stage.

### Battle display

Use **Settings → Troops below the village** to move deployment cards from
the attack panel to a scrollable row under the map in all three villages.
The sidebar is the default. Hover, focus or long-press a card for details.
The score below the village selector shows damage, stars and time remaining.

### Featured armies

Choose **Featured armies** in the attack panel or the army editor. Edits
are saved as a personal copy. The templates use the highest available levels
in the local catalogue. Each Builder lineup uses six camps and one machine.
The raid armies use 240–250 troop spaces and six or seven spell spaces.

The Builder lineups follow [P.E.K.K.A & Bombers](https://coc.tools/attack?bh=10&s=pekka-spam),
[Night Witches & Baby Dragons](https://coc.tools/attack?bh=10&s=night-witch-baby-dragon),
[Baby Dragons & Cannon Cart](https://coc.tools/attack?bh=10&s=baby-dragon-spam),
[Drop Ship & Baby Dragons](https://coc.tools/attack?bh=9&s=baby-dragon-drop-ship)
and a [player's Electrofire Wizard lineup](https://www.reddit.com/r/ClashOfClans/comments/15dtil2/)
paired here with the Battle Machine.

Clan Capital templates use community lineups for
[Super Miners](https://www.reddit.com/r/ClashOfClans/comments/1nr0gid/),
[Mountain Golem](https://www.reddit.com/r/ClashOfClans/comments/1cufvw0/),
[Mega Sparky](https://www.reddit.com/r/ClashOfClans/comments/1jlqv0i/),
[Hogs](https://www.reddit.com/r/ClashOfClans/comments/1dvcz72/) and
[Battle Rams](https://www.reddit.com/r/ClashOfClans/comments/1984pun/).

### Clan Capital

Choose a **District** in the editor and build around its terrain. Rivers and bridges affect the routes ground troops can take. During a raid, turn on **Deployment** to see the green zone expand as buildings fall. If the district is still standing, choose **Next wave** to continue with the damage from the previous attack.

### Battle animations

In all three modes, switch to **Isometric** and turn on **Animations** in the map toolbar to see troop movement, defensive fire, impacts and building destruction. The toggle changes the visuals during combat and replay without affecting the simulation.

Local scenery and button textures load from `extracts/derived/village-viewer/reference-sprites/landscapes/`. Animation sheets load from `extracts/derived/village-viewer/battle-clips/`. These optional folders are ignored by Git. Without them the interface uses standard controls and colored placement markers.

## Set up an attack

The steps below cover the Home Village with the native worker running.

1. Pick a Town Hall and a catalog layout, or import a resolved JSON, JCL or
   synthetic CJSON layout. Choose a Town Hall range and adjust building and
   wall progression separately. Supercharge is available from Town Hall 18.
2. Select a building to inspect it. Configurable defenses expose targeting,
   orientation, ammo, defending heroes, Clan Castle troops or crafted
   defenses where those settings exist. **Adjustable** highlights buildings
   with estimated, supplied or edited settings.
3. Open **Attack**. Import an army link or JSON, choose a saved army, or
   open the **Army composition editor**. Format 2 supports spells,
   heroes, equipment, pets and siege garrisons. Format 1 contains camp troops.
4. In **Battle rules**, choose a modifier or set **Army progression** to
   adjust troops, heroes, spells, hero equipment and siege machines.
   The selected attacking Town Hall can differ from the village's.
   Progression uses the caps at the previous and selected Town Halls.
   The siege levels follow the Workshop's requirements.

**What a layout does not say.** A layout drawn before the Hero Hall gets one, with a banner for each of its
hero altars; from Town Hall 17, one without a Crafting Station gets a station. They take the free place
nearest the center. An empty station holds a seasonal defense drawn at random, which you can change.
Without them the village would be easier than the real one. A complete Town Hall 18 or 19 has no
Supercharge until you ask for it. The Grand Warden flies when more than half of the army flies.

In **Planned**, add an attack order by selecting a card, second and tile.
After deploying a hero or siege machine, add its ability or release command.
Choose independent display layers for buildings, actors, orders, projectiles,
spells and defense states. Playback speed and refresh rate are separate.
Use **Instant** with an empty layer selection for a score-only run.

Each server accepts one live attack at a time. With two or more workers, you can run a replay while a live attack is open.

In **Live**, choose **Prepare attack**. The first accepted deployment
starts the combat clock, or the engine starts when the 30-second scouting
window expires. Play at ×1, ×2, ×4 or a custom speed, and pause or resume
at any time. The engine validates placements. Select **Recalled units**
after a Recall spell to redeploy the original group.

Download a completed attack as JSON and open it again with **Open replay
file**. The replay uses the recorded village, army and action ticks.
The application is available in English and French.

### Replay Studio

Open **Replay Studio** in the **Attack** panel or below the score after a
Home Village battle. Start with one attack. Use the timeline to scrub through
the replay or select an event under **Analysis** to jump to it. Select an
order to change its time or position, then undo or redo edits on that track.

Select **+ Compare** on the left to load a second recording or duplicate
the first one. Both attacks follow the same clock. Export an edited attack
as JSON or save a clip as GIF or WebM. The original file stays intact.

The Studio requires a running worker with actor visuals. Links only work
on the same local server. They expire after 24 hours at most and disappear
when the server stops.

## API

The local API accepts JSON. Use `Accept-Language: en` or `fr` to choose
the language of messages and catalog labels.

| Endpoint | Use |
| --- | --- |
| `GET /api/layouts` | Read the indexed layouts. |
| `GET /api/village-catalogue` | Read the editor palettes and district terrain. |
| `GET /api/layout-preview?layout=…` | Read thumbnail placements for a Home Village in the active catalog. |
| `GET /api/trial-engine` | Check for native support (`libg`), browser preview or an outdated worker. |
| `POST /api/trial` | Simulate a Builder Base or Clan Capital attack with a compatible native worker. |
| `GET /api/landscapes` | List optional local scenery and interface artwork. |
| `POST /api/scene` | Generate a scene and get its `layoutRevision`. |
| `GET /api/army-catalogue` | List army entities, levels and compatibility data. |
| `GET`, `POST /api/army-library` | List and save compositions. |
| `POST /api/army` | Import a link, validate a composition or preview army progression. |
| `POST /api/inference` | Schedule orders and calculate a replay. |
| `POST /api/live` | Open an interactive battle. |
| `POST /api/live/{id}/step` | Read state, apply an action, change speed or control the battle. |
| `GET /api/live/{id}/recording` | Download a completed native document. |
| `POST /api/studio` | Read, edit or compare temporary replay revisions and export a recording. |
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
python3 -m pip install jsonschema==4.25.1
python3 -B -m unittest discover -s tools/village-viewer -p 'test_*.py'
node --test --test-isolation=none 'tools/village-viewer/test-*.mjs'
```

Use Node.js 24 or later. Tests that require local data skip automatically on a fresh checkout. See the [native guide](../clash-replay/README.md)
to verify the reference replay. The locally hosted Papicons, Lucide star
and fonts carry their notices under [`web/`](web/).
