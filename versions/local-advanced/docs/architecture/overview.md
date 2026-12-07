# Architecture

`clash_battle_engine_core` is the only logical rules owner. It has a fixed 16 ms integer clock, a 50×50 Home Village board with deterministic path search, immutable `GameData`, a value-only scenario codec, a future tick command queue with sequence ordering, events, observations, state hashes, snapshots, and replay reconstruction.

`clash_battle_engine` is the Headless CLI. `clash_battle_engine_viewer` renders the board on the main canvas and exposes cell selection, play, pause, step, speed, reset, commands, and replay controls. The optional `_clash_battle_engine` binding and Gymnasium adapter expose Core observations and commands. Viewer wall time only determines how many 16 ms ticks Core executes before a frame; it never affects a combat decision.

The infrastructure ruleset remains content-free. The separate scoped combat ruleset uses the pinned logic-data 18.600.3 archive through generated raw rows and exact projectile links. `combat.cpp` owns the shared targeting, movement, attack, impact, death, and destruction families. `GameData::pinned()` is immutable during battle; unsupported levels or branches are rejected. [Shared rules](../integration/18.600.5/shared-combat-rules.md) distinguish native conversions from deterministic simulator policies, and [coverage](../../state/current.md) lists runnable levels.
