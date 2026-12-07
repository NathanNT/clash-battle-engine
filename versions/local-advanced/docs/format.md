# Scenario, replay, and snapshot format

The infrastructure ruleset identifier is `clash-battle-engine-16ms-v1`; the scoped combat identifier is `clash-battle-engine-home-village-18.600.3-policy-v1`. All logical times are integer milliseconds aligned to the fixed 16 ms tick.

The infrastructure scenario has exactly these fields: `format_version` (1), `ruleset`, `width` (50), `height` (50), `seed`, and `duration_ms` (a positive multiple of 16). Combat format 2 adds `structures`, an array of exact `entity_id`, `source_id`, `level`, `x`, and `y` placements. A placement may also carry `wp_lvl`, the zero-based index into the exact source-linked `Weapon` rows. Absent means zero, matching the statically traced native building parse path. Core rejects negative, out-of-range, or unlinked nonzero indices rather than clamping them. The codec emits `wp_lvl` only when nonzero, preserving existing format-2 files. Only the enabled [source levels](../state/current.md) are accepted; TH12–17 remain gated even with a valid index. Unknown fields, overlaps, and unsupported identifiers are rejected.

A replay has matching `format_version` (1 or 2), `tick_ms` (16), the scenario values, and accepted commands. Each command has a type (`wait`, `end_battle`, or format-2 `deploy_troop`), a request time, a future tick-aligned effective time, and a sequence number. A deployment also stores exact source ID, level, and board cell. Core rejects cells on or within one tile of every placed structure. Commands with the same effective time execute in sequence order.

Combat scenario format 2 accepts an optional `army` array of `{source_id, level, count}` entries. The three-file Village/Composition/Actions flow fills this array from Composition; newly saved replays and snapshots preserve it. Existing combat scenarios without `army` remain valid. Core uses it to cap deployments and as the initial camp-space denominator for the [final outcome](battle-outcome.md).

A saved replay deployment from Viewer Unlimited Troops mode adds `"ignore_army_limit": 1` to that command. Core validates its source ID and level but does not consume or enforce the scenario army count for that command. The field is absent on ordinary Composition deployments and on older replays. It is included in state hashes and snapshot replay values.

A snapshot has the matching version/kind (`clash-battle-engine-snapshot-v1` or `clash-battle-engine-combat-snapshot-v2`), logical time, replay values, and event values. Combat snapshots also store a logical state hash; restoration replays values and checks that hash. Files with other identifiers or schemas fail validation; there is no content fallback.

Headless and native Python entity observations include `wp_lvl` for structures, including zero, so clients can inspect the selected source weapon index. This field reports state only; it does not imply that a weapon level is runnable.

For separate Village, Composition, and Actions files, see the [versioned three-input format](replay-inputs.md). It loads into the same combat `Scenario` and `BattleState` command path and can produce a standard replay.
