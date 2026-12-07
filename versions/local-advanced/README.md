# Clash Battle Engine

A deterministic C++20 Home Village simulator. Core advances in fixed 16 ms ticks on a 50×50 board with a 44×44 build area and 3-tile outer margin. The pinned standard attack length is 180 seconds. Commands, observations, events, snapshots, replays, and state hashes all use the same Core implementation.

Finished battles expose a structured [Core battle outcome](docs/battle-outcome.md): stars, destruction, surviving troops and camp space, HP-weighted army value, and exact time remaining on full destruction. The Viewer speed slider doubles through 64× and ends at **Instant**, which runs fixed ticks as fast as possible without frame pacing.

The infrastructure ruleset supports board geometry and scheduling. A separate [scoped Home Village combat ruleset](docs/integration/18.600.5/shared-combat-rules.md) enables five troops, Cannon, Archer Tower, Wall levels 1–19, and passive Town Hall levels 1–11 and 18 at the [supported source levels](state/current.md). Town Hall weapon levels 12–17 remain gated, and the Town Hall 18 Guardian is excluded. It uses exact pinned source rows and documents simulator policies; native parity is not claimed. Each working entity has an [integration sheet](state/integration/coverage.json).

On Windows with Visual Studio 2022:

```powershell
.\tools\dev.ps1 build
.\tools\dev.ps1 test
.\tools\dev.ps1 viewer
.\tools\dev.ps1 headless
```

Create and run a scenario:

```powershell
.\build\engine\Debug\clash_battle_engine.exe init-scenario scenario.json
.\build\engine\Debug\clash_battle_engine.exe simulate scenario.json --until 1600 --save-replay replay.json --save-snapshot snapshot.json
.\build\engine\Debug\clash_battle_engine.exe replay replay.json
.\build\engine\Debug\clash_battle_engine.exe resume scenario.json snapshot.json
```

Run the combat slice with a future 16 ms deployment command:

```powershell
.\build\engine\Debug\clash_battle_engine.exe simulate scenarios/combat-smoke.json --deploy 4000000:1:1:20:16 --until 1600
.\build\engine\Debug\clash_battle_engine_viewer.exe --scenario scenarios/combat-smoke.json
```

Load a Village, Composition, and Actions bundle and write a standard replay:

```powershell
.\build\engine\Debug\clash_battle_engine.exe replay-inputs tests/fixtures/replay-inputs/village.json tests/fixtures/replay-inputs/composition.json tests/fixtures/replay-inputs/actions.json --save-replay build/engine/imported-replay.json
```

The [three-input format](docs/replay-inputs.md) is versioned and accepts only content already supported by Core.

The Viewer restores the last successfully loaded Village and Composition, falling back to the defaults in [config/viewer-files.json](config/viewer-files.json). Its validated dropdowns scan configurable local directories, while **Browse...** opens the system file picker; Actions JSON still has a file selector. The left troop panel switches between Composition and [Unlimited Troops mode](docs/viewer-files.md), which offers every currently runnable Core troop and level without quantity limits. The right panel's [Building Test Mode](docs/replay-inputs.md#viewer) creates a centered one-building scenario from supported Core levels without a Village JSON. Supported buildings, troops, and projectiles appear on the board. Click **Load sample battle** to play the supplied replay, or select a troop and left-click any allowed square to deploy it on the next 16 ms tick. See the [Viewer input guide](docs/replay-inputs.md#viewer) for the controls and asset limits.

See the [integration handoff](docs/integration/README.md), [game data inventory](state/README.md), [format specification](docs/format.md), and [architecture](docs/architecture/overview.md).
