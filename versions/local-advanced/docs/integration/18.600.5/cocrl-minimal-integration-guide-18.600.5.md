# Minimal source-to-simulator integration guide

Target: Clash of Clans Android **18.600.5** (`180600006`, APK SHA-256
`429D82950DEDFE67AEC1BCCA170C00B91A885898874AEEB009204CF9F426575E`),
with the separately identified **18.600.3** decoded logic content. Consumer:
cocRL's 16 ms engine; verify its current tick constant before implementation.
This is an implement-now contract for ordinary combat entities, **not** a
claim of tick-for-tick parity with the client or a complete catalogue of
every special ability. The broader evidence and exception catalogue remain
in `analysis/cocrl-16ms-integration-contract-18.600.5.md`.

## Data path

Use `game_database/` as the version-pinned source, not cocRL's former public
stat catalogue. Read an entity's raw source rows, its table schema, and its
exact named dependencies. The generated `state/*.md` inventories in cocRL
are progress reports, **not** another source of values. In particular:

| Simulated content | Source and dependency path |
| --- | --- |
| Buildings | `buildings/` → optional exact `Weapon` in `weapons/` → projectile or spell records; do not infer a weapon link solely because a weapon row exists. |
| Troops and siege machines | `troops/` (`characters.csv`) → explicit `Projectile`, `Animation`, spawn, spell, and ability references. Siege machines remain character records with a separate inventory category. |
| Heroes, pets, equipment | `heroes/`, `pets/`, `character_items/` → exact character/ability/spell links where present. An equipment modifier is not a whole actor. |
| Spells and traps | `spells/`, `traps/` → their own timed effects and exact projectile, spell, or spawned-character references. |
| Animation actions | `game_database/raw_csv/client/animations.csv`, grouped by the actor's explicit `Animation` key. `ActionFrame` belongs to an action within that group, not to the character's stat row. |

Keep `(source table, entity key or GlobalID, physical CSV row, explicit level,
raw cell)` with every imported value. A physical continuation row is not
automatically a gameplay level. Resolve names in their source-table context;
ambiguous candidates must not be selected by English-name similarity. The
native type-1 integer getter trims trailing blanks, clamps a later level
request to the last concrete integer, and yields zero for a selected
interior blank. **Do not apply that rule to strings, floats, booleans, or
every table accessor by default.** Preserve the raw blank and tag any
effective-value policy separately.

## Small conversion contract

`SRC` means an exact source cell, `NS` a static native branch, `NV` a static
branch corroborated in a bounded runtime observation, and `POLICY` a
replaceable simulator choice. The source value and converted value should
both survive import. Use wide integer intermediates and truncate only where
the identified native rule truncates.

| Input | Import or ordinary-branch rule | Status / limit |
| --- | --- | --- |
| `Hitpoints` | Keep the source HP. Fixed-100 combat storage can start from `Hitpoints * 100`. | `SRC` plus `NV` fixed-100 HP mutation on sampled actors; this is an implementation policy for other actor initializers, not universal live proof. |
| `AttackRange`, `MinAttackRange`, `DamageRadius` | `native_distance = trunc(raw * 512 / 100)`; one tile is 512 native distance units. | `NV` for sampled ordinary attack materializers and `NS` range comparison. Trap-specific geometry is not included in this assertion. |
| Ordinary actor `Speed` | Keep raw; use `raw / 100` tiles/s as the initial actor movement value. Candidate native speed is `trunc(raw * 512 / 100)` units/s. | Source plus official unit cross-check and one `NS` materializer; exact actor path integration is still a `POLICY`. |
| `AttackSpeed` | Keep integer milliseconds. Never permanently round it to a multiple of 16 on import. | `NS` unscaled store and source/official unit cross-check. First attack and phase timing are separate decisions. |
| Positive ordinary `DPS`, no burst | `damage_fixed100 = trunc(DPS * AttackSpeed / 10)` before impact modifiers. | `NS` materializer, corroborated by `NV` sampled damage/HP paths. Do not use for burst, direct `Damage`, healing, or special attacks. |
| Ordinary projectile `Speed`, `FixedTravelTime=0` | `native_speed = trunc(raw * 512 / 100)` units/s; in the observed unmodified branch, each 16 ms world step moves `trunc(native_speed * 16 / 1000)` visible units, or eight times that in its simulation-position representation. | `NV` for ordinary Minion and arrow-like shots. Ballistic, retarget, modifier, and timed-area branches remain separate. |
| `FixedTravelTime`, `DamageDelay`, `NumberOfHits`, other durations | Preserve each raw integer in milliseconds or as an unscaled count; schedule by the selected behavior family, not a universal rounded cooldown. | `SRC`/`NS` for named stores. A field name alone does not prove first-pulse timing or hit eligibility. |
| Client `animations.ActionFrame` | Retain the integer action-frame index alongside the animation group/action/export. Use it as the launch/action marker **within a started animation**. | `SRC` for the marker; its frame-to-16-ms mapping and animation-start alignment are a named `POLICY` until connected to the native action callback. `ActionFrame=5` is not `5 * 16 ms` by itself. |

The ordinary native attack counter was observed on a local four-world-frame
cadence (64 units) with preserved overshoot. That is useful for the default
ordinary attack scheduler, but it is **not** a universal rule for every
spell, ability, actor status, or first shot. Keep attack eligibility,
animation start/action frame, projectile launch/travel, impact, and cooldown
as separate events in a trace.

## Tick and event contract

The current cocRL checkout (inspected 2026-09-23) has `kTickMs=16` in
`include/clash_battle_engine/core.hpp`. `BattleState::advance_ticks` in
`src/core/core.cpp` advances this integer clock, executes future aligned
commands in their stable submission order, and then checks battle timeout.
It currently has **no combat event update**. Retain that deterministic clock,
command order, replay, and state-hash contract when adding combat; the order
below is an implementation proposal, not a discovered native global order.

1. Store source durations in their original integer milliseconds and state
   deadlines/counters in integer time. The 16 ms tick is an execution grid,
   **not** a conversion to apply once at import. For a deadline that falls
   between ticks, a generic cocRL event may fire at the first tick whose time
   reaches it; label this `POLICY` unless its native branch was measured.
2. Give each behavior family its own update gate. On the sampled ordinary
   attack path, a world update occurs every 16 units but its local attack
   update occurs every fourth world frame and adds 64. Preserve threshold
   overshoot and actor phase. Do not run that local gate for every spell,
   status, trap, or projectile by default. The projectile branch below
   advances each observed 16-unit world frame.
3. Represent `eligible → prepare/animate → launch → travel → impact →
   cooldown/reacquire` as distinct state transitions. A source
   `animations.ActionFrame` selects a marker within its action; the animation
   frame duration and its alignment with attack preparation remain explicit
   policies until connected to the native action callback. Never collapse
   `AttackSpeed`, action frame, and projectile travel into one hit timer.
4. Resolve same-tick events deterministically with a documented phase order
   and stable entity-ID tie-break, and include that order in replay/state
   hashing. A starting proposal is commands, statuses/eligibility, target
   selection and movement, attack preparation/launch, projectile movement,
   impacts/deaths/spawns, then expiry. This is `POLICY`: native cross-phase
   order is not established. Record source/target IDs, clock, local counter,
   phase, target point, launch and impact in an event trace.

Arithmetic-only regression: for an already-running ordinary local counter
starting at zero, threshold 1,000 and `+64` at each local update, crossings
occur after 16, 32, then 47 updates (residues 24, 48, then 8 after
subtracting the threshold). The gaps are 16, 16, then 15 local updates,
equivalently 1,024, 1,024, then 960 nominal ms between such update counts.
This tests residue preservation; it is **not** a first-shot prediction or a
claim that all 1,000-ms actors take this exact branch.

## Movement, pathfinding, and targeting contract

The current cocRL `Board::shortest_path` is a four-neighbor breadth-first
search on the 50×50 grid with rectangular blocked cells. It supplies a
deterministic ground-route primitive, not yet a moving actor, occupancy
model, wall-attack policy, flying route, or native pathfinding match. Do not
mistake the board route for the game's full movement behavior.

| Boundary | Implementable rule now | Evidence and limit |
| --- | --- | --- |
| Placement | Preserve raw layout `x/y`, orientation, and footprint. An adapter maps these to an actor position, obstacle rectangle, and attack target point. | `SRC` for raw placement; center/edge/footprint-origin choice is `POLICY`, not a universal `+0.5`, half-footprint, or `+0.75` import offset. |
| Movement speed | Preserve `Speed` raw and candidate `trunc(raw * 512 / 100)` native units/s. Advance an actor with a documented integer residual/fixed-point scheme rather than repeated floating rounding. | `SRC` plus one `NS` speed materializer; exact actor displacement, cornering, and collision remain unmeasured. The fixed-point scheme is `POLICY`. |
| Route and obstacle class | Use the existing grid route only for an explicitly chosen ordinary ground policy. Keep source movement flags (`IsFlying`, `IsJumper`, `NoClipping`, `WallMovementCost`, where present) attached to the actor and select a named route strategy; do not flatten them into a single obstacle rule. | Source flags are `SRC`; route costs, wall decisions, air route, and dynamic replanning are `POLICY` until their consumers are connected. |
| Target selection and stopping | Convert ordinary attack range with `trunc(raw * 512 / 100)` and compare squared native-distance values to a candidate target point; keep minimum range separately. Stop to attack only after this geometry and eligibility check. | `NS` selector chain `libg+E414CC → E3B480 → D774EC` proves squared-distance comparison with a materialized range; candidate-point construction, tie-break, mode guards, and footprint semantics are unresolved. |
| Change during combat | Invalidate or recompute a route when the target or relevant obstacles change, according to an explicit deterministic policy; trace the reason. | `POLICY`; no claim of native reroute frequency or path algorithm. |

Keep route cells, continuous/fixed-point position, candidate target point,
and attack range as **separate** data. A troop need not enter the target's
occupied cell: routing should seek a reachable attack position determined by
the chosen point/range adapter. Avoid adding an unexplained range margin to
make a route terminate. Minimum geometry tests: open route, blocked detour,
one-cell and multi-cell footprint, wall obstruction versus a flying route,
409-native-unit range and 2,048-native-unit minimum range, and deterministic
retargeting after obstacle removal. These verify the simulator's declared
policy; they do not certify client-identical pathfinding.

## Complete ordinary example: Archer level 1

The exact source chain is `characters.csv:16` (`GlobalID=4000001`,
`VisualLevel=1`) → `Projectile=Arrow_small` at `projectiles.csv:13` →
`Animation=Archer`, whose `attack` action at `client/animations.csv:243`
has `ActionFrame=5` and export `archer1_attack1`.

| Field | Source | Simulator input / derivation |
| --- | ---: | --- |
| `Hitpoints` | 22 | 22 HP; 2,200 fixed-100 storage units under the ordinary HP policy. |
| `Speed` | 300 | 3.00 tiles/s; candidate 1,536 native distance units/s. |
| `AttackRange` | 350 | 3.5 tiles displayed; exactly 1,792 native distance units. |
| `AttackSpeed` | 1,000 | Keep 1,000 ms; do not pre-round. |
| `DPS` | 8 | Ordinary pre-modifier shot: `8 * 1000 / 10 = 800` fixed-100 units = 8 HP. |
| `GroundTargets`, `AirTargets` | `TRUE`, `TRUE` | Both candidate classes are enabled, subject to generic targeting guards. |
| `Projectile` | `Arrow_small` | Exact projectile record, not a guessed visual asset. |
| Projectile `Speed` | 1,400 | Candidate 7,168 native units/s; observed-branch per-step values would be 114 visible / 912 simulation units. |
| `Animation` / `attack.ActionFrame` | `Archer` / 5 | Schedule the action at local animation frame 5 **after attack animation starts**; do not assert an absolute first-shot time from this cell alone. |

The Archer has explicit `Hitpoints`, `DPS`, `Projectile`, and `Animation`
entries on each of its 14 source rows. Its later blank `Speed`,
`AttackRange`, and `AttackSpeed` cells need the effective-value/accessor
policy above; do not silently copy arbitrary blank strings or booleans.
`Arrow_small` has `IsBallistic=TRUE`, `StartHeight=45`, and `StartOffset=50`.
Keep those fields even if cocRL initially uses its ordinary projectile
geometry; their exact branch effects are not established by their names.

## Implementation and validation boundary

Implement ordinary actors from source values now. A missing native proof of
every first-tick or target-point detail is **not** a reason to keep the
Archer or similarly simple actors absent. Instead, expose a per-entity
capability label: `source_imported`, `ordinary_policy_implemented`,
`client_trace_validated`, or `special_behavior_missing`. Do not call
`ordinary_policy_implemented` bit-exact.

Minimum offline regressions: the Archer source chain and values above;
Golem L2 `DPS=40`, `AttackSpeed=2400` → 9,600 fixed-100 units; PEKKA L3
`AttackRange=80` → 409 native units; Mortar L6 range/minimum/radius
`1100/400/150` → `5632/2048/768`; ordinary projectile Minion raw
`Speed=380` → `1945` native and `31/248` step; a fixed-time Eagle-family
projectile must **not** use the ordinary-speed branch. Separate these
source/derivation tests from 16 ms event-order tests. Compare a few
discriminating client and simulator event traces only when a meaningful
accuracy gap remains; do not require an in-game test for every level.

Source SHA-256: `characters.csv`
`7A075FD1FDFCC39EE683826DEA91D927A12EDCAC3FE84448084B0CE0AC452616`,
`projectiles.csv`
`2D90DB35C4D37F87D120A362DB7214B0A48A413EE7DA2F8797077C024DA00B13`,
and `client/animations.csv`
`FB560C5DEE01C74EB0AAF0CF2062A107FD99F0C63C616C1AA1BE64E52E250106`.
All are separately preserved under `game_database/raw_csv/`. The richer
rules, exceptions, and unresolved branches remain in the 16 ms contract
linked at the top; this minimal guide does not supersede it.
