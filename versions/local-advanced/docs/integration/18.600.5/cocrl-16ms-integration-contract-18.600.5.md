# cocRL integration contract — client 18.600.5, content 18.600.3

Status: **implementation draft, not a claim of bit-exact combat parity**.
This is the handoff for the cocRL agent's 16 ms simulator. It deliberately
uses a representative native check per rule family and reliable published
cross-checks; it does not require a new battle capture for every entity or
level. Where two plausible interpretations would materially alter a result,
the contract labels the rule as provisional instead of silently choosing one.

## Pinned inputs and evidence labels

- Official Android client 18.600.5, code 180600006, APK SHA-256
  `429D82950DEDFE67AEC1BCCA170C00B91A885898874AEEB009204CF9F426575E`.
- The locally decoded **content 18.600.3** is preserved byte-for-byte under
  `game_database/raw_csv/` and indexed losslessly under `game_database/`.
  Do not relabel its logic rows as an independently acquired 18.600.5 export.
  Use `game_database/raw_csv/manifest.json` to verify individual table hashes.
- Native offsets below are relative to the retained decrypted `libg` RX image,
  SHA-256 `7CB4FECA739F0984A59A26FE66BCB3997C6157E5D79098AC7C5F28D65CF20C42`;
  never reuse a recorded PID or ASLR base.
- Read-only cocRL snapshot: `include/cocsim/core.hpp` SHA-256
  `1C981AE0710276562FE9617AF0F14E36D20D9762001BEF65271ADF0142D96876`
  (`kTickMs=16`), `src/core/game_data.cpp` SHA-256
  `3BE921ACD10C8F1C750672A492D93AC7775AA1E943179E13376B5488A1DEC6B4`,
  `src/core/core.cpp` SHA-256
  `8D9B921D0CB3A18E3E6ED96979D542409A5B116FBCFE06C5C479B974072D8E65`.
  cocRL may change independently; recheck before applying this contract.

Evidence labels used here:

| Label | Meaning | Import stance |
| --- | --- | --- |
| `NV` | Version-pinned native instruction path **and** bounded live result agree | Implement for the stated branch/guards; regression-test its integer arithmetic. |
| `NS` | Version-pinned native static path, no relevant live branch proof | Implement only if branch preconditions are represented, otherwise retain the source field and mark the behavior provisional. |
| `PC` | Raw table plus independent official published statement agree | Suitable default for the supported family, but not a claim about native rounding or every mode. |
| `SRC` | Exact source row/name only | Preserve and expose; do not invent a consumer or schedule. |
| `APPROX` | Explicit simulator approximation | Keep isolated and replaceable; never present it as recovered client behavior. |

The technical evidence for `NV/NS` is in
`analysis/native-combat-geometry-conversion-checkpoint-18.600.5.md`,
`analysis/native-attack-scheduler-18.600.5.md`,
`analysis/native-golem-and-defense-cadence-18.600.5.md`,
`analysis/native-damage-to-hp-chain-18.600.5.md`, and the two
`analysis/native-projectile-*-18.600.5.md` notes. Source joins and their
collision limits are in `analysis/game-data-relationships.md`.

## Import architecture: exact values first, tick policy second

1. Load the pinned raw CSVs or their lossless entity JSON index, retaining
   `table`, physical `csv_row`, record `Name`, explicit level marker, exact
   string cell, decoded scalar, and the derivation applied. Do not make the
   old `data/catalogue.normalized.json` the authority for the same field.
2. Build an effective per-entity/per-level view **without changing the raw
   row**. `libg+0x1012864` (`NS`) provides a type-1 integer accessor rule:
   trailing missing cells in a bounded record are trimmed; a requested level
   beyond the last concrete cell clamps to that cell; a selected missing
   interior cell returns zero. The live Golem, PEKKA, Archer Tower, and
   Mortar tuples corroborate trailing reuse for their sampled integer
   fields (`NV`). This does **not** prove string/float/boolean inheritance,
   nor make every blank cell equal the preceding value. A field with no
   demonstrated accessor should remain `unknown` or carry a named fallback.
3. Resolve a named reference with its source-table context. Exact name
   matches in `reference_candidates` are not unique type IDs: e.g. home and
   capital projectile names collide. Preserve candidates and reject an
   unresolved collision in a strict import; an explicit reviewed override
   may select a target table with its rationale. Never choose by filename
   or English column label alone.
4. Store source durations as integer milliseconds and spatial inputs as
   integer raw and native-scaled values. `kTickMs=16` is an **execution grid**,
   not a blanket import-time nearest-rounding instruction. Keep a separately
   named scheduling/alignment policy for each event family; do not mutate
   the source value merely to fit the grid.
5. Dispatch by explicit behavior family (melee, ordinary travelling
   projectile, timed/area projectile, burst, chained, aura, trap, spell).
   Presence of `Projectile`, `HitSpell`, `Weapon`, or `SpecialAbilities` is a
   typed relationship or branch selector, not permission to feed every row
   through one generic attack formula.

## Numeric conversion vectors

All formulas below assume positive, non-overflowing source integers unless
the cited branch states otherwise. Negative damage/healing and percentage
modifiers require their own signed path.

| Input and source | Rule / expected value | Evidence and boundary |
| --- | --- | --- |
| `AttackRange`, `MinAttackRange`, `DamageRadius` in ordinary attack data | `native = trunc(raw * 512 / 100)` **before** range/collision comparison. Golem L2 `100→512`; PEKKA L3 `80→409`; Archer Tower L10 `1000→5120`; Mortar L6 range `1100→5632`, min `400→2048`, radius `150→768`. | `NV`: native materializers `libg+D7537C..D753E0`, `DB9F20..DB9FD8`, `DD38DC..DD3900`; 250 live scheduler rows. The convenient tile display `raw/100` does not preserve truncation at a boundary. |
| Ordinary actor `Speed` | Default `raw/100` tiles/s; preserve raw and native candidate `trunc(raw*512/100)`. E.g. Electro Dragon `160→1.60`, Super Valkyrie `300→3.00`. | `PC` for published movement values; `NS` for one actor-like `Speed` materializer at `libg+DBAAE8..DBAB0C`. Native actor displacement/path integration has **not** been measured. Use as a clearly marked default, not proof of exact collision/pathing. |
| `AttackSpeed` | Keep raw milliseconds. Multi Archer Tower `600 ms`, Super Valkyrie `1100 ms`, Scattershot `3228 ms` are independent published-value matches. | `PC` plus native unscaled store at `libg+D74FB4..D74FB8` (`NS`). Not an exact first-hit deadline or universal shot-to-shot period. |
| Positive ordinary `DPS` and `AttackSpeed`, no burst | `damage_fixed100 = trunc(DPS * AttackSpeed / 10)`; ordinary HP = `damage_fixed100/100`. Golem L2 `40*2400/10=9600→96 HP`; Archer Tower L10 `63*500/10=3150→31.5 HP`; Cannon L1 `7*800/10=560→5.6 HP`. | `NV` for Golem/Archer Tower samples and Giant HP path; `NS` for the materializer's general positive branch `libg+D75210..D75258`. Impact modifiers can change the final amount. |
| Zero `DPS`, nonzero raw `Damage` | Initially store `Damage*100` fixed units; Eagle-family raw `Damage=20→2000`. | `NS`, `libg+D74F54..D74F64`; later modes/effects may change it. |
| Positive burst `DPS` | `duration = ceil64(AttackSpeed) + floor64((BurstCount-1)*BurstDelay)`; `damage_fixed100 = trunc(DPS*duration*100/(BurstCount*1000))`. | `NS`, `libg+D75210..D75258`; preserve all burst fields and source mode. Do not substitute nominal `DPS*AttackSpeed` for this branch. |
| Health mutation in the observed branch | Fixed-100 integer `new = max(0, min(max_hp, old_hp - modified_amount))` for observed non-overflowing signed values. | `NV`, `libg+E57228..E57248`; 38 initial and 128 replayed pre/post calls. This does not prove every damage modifier or healing path. |

Published cross-checks: [Supercell's Super Valkyrie interval and movement](https://supercell.com/en/games/clashofclans/blog/release-notes/balance-changes-june-22-2/),
[Electro Dragon movement](https://supercell.com/en/games/clashofclans/blog/release-notes/quality-of-life-bonus-update-2/),
and [Multi Archer Tower's 600 ms interval](https://supercell.com/en/games/clashofclans/blog/news/balance-changes-4/).
These dated notes corroborate *units* for matching current source rows;
the pinned table, not an old article, supplies the current numeric value.
Supercell also documents a real 11.5-tile X-Bow range displayed as 11,
so the [in-game rounded display](https://supercell.com/en/games/clashofclans/blog/release-notes/balance-changes-august21/)
must not override the raw table's fractional value.

## Geometry and targeting contract

`NS`: a static target-selector chain is now visible in the same retained
image. `libg+E414CC` calls `+E3B480` with the attack context;
`+E3B498..E3B4A8` loads its attack-data pointer from context `+0x18`
and calls `+D774EC`, whose two branches read native range at data
`+0x0C` or alternate range at `+0x10`. The selector squares the returned
radius at `+E41514` and compares it at `+E415B0..E415C4` with squared
distance from a candidate point via `+101D7BC`. Actor mode/status and
candidate eligibility guards surround this compare. This connects a
materialized range to a native squared-distance test; it does **not** fix
whether the candidate point is center, edge, or footprint-adjusted, or the
selection order among equal candidates. The previous linear `+0x18 →
+0x0C` scan mostly found vector-length fields and is **not** evidence for
range consumption.

For cocRL, keep native integer precision (e.g. 409, not an assumed exact
0.8 tile) in a geometry helper, but retain its existing footprint/radius
targeting as `APPROX` until the candidate-point interpretation is known.
Do not add an unexplained `+0.75` margin as if it came from the client;
the current pathfinder does so in `movement.cpp`. A bounded geometry
comparison is warranted only if that margin changes a benchmarked outcome.

For scenario coordinates, retain the input layout's integer `x/y`, village
type, orientation, and building footprint separately from cocRL's floating
`Vec2`. The layout's placement coordinate is **not yet proven** to be a
native attack target center. Do not apply `+0.5`, half-footprint, or
`+0.75` globally at import time. Instead, make an explicit per-object
placement-to-logical-point adapter that records its chosen origin rule and
can reproduce the source coordinate. Apply the `512`-units-per-tile native
distance representation *after* that choice, keeping integer truncation for
range comparisons. Geometry tests should cover a 1×1 object, a larger
footprint, PEKKA's 409-unit range, and Mortar's 2048-unit minimum; any
center/edge choice remains `APPROX` until an observed selector candidate
point resolves it.

## Event clocks and damage order

`NV`: the kind-2 world counter advanced once per observed 16-unit frame,
and sampled ordinary attack updates ran every fourth such frame, adding
64 to a local counter while preserving threshold overshoot. Golem L2
repeated crossing/HP frames 148/152 apart (average 150 frames = 2400 ms
over a pair); the sampled 500/800-ms ranged defenses used the same local
counter but HP arrived after the attack threshold via another path.
Giant/Golem had nonzero 1500/500 and 1500/900 phase splits; sampled
defenses had `+0x20=0`. `NS`: phase stores and conditional cooldown copying
are in `libg+D750E4..D75100` and `E40868..E40908`; taken branches for all
actors and first-action alignment remain open.

Implementation target: retain separate **attack eligibility / preparation / 
launch / projectile travel / impact / cooldown or reacquisition** state.
On the ordinary sampled attack path, a 16 ms world step can advance the
local attack counter only at its four-frame update boundary; preserve
counter residue and explicit phase values. Do not convert `AttackSpeed` by
`round(ms/16)*16` once and assume exact hit cadence. This recommendation
matches the sampled native branch, not every ability or effect. Retain an
event trace with source, target, native/logic frame, phase, launch and
impact so later client comparisons can isolate a mismatch without
rewriting the importer.

`NV` ordinary zero-fixed-time projectile: source `Speed` materializes as
`trunc(raw*512/100)` units/s at `libg+DADAB4..DADAF4`;
unmodified per-world-frame visible step is
`trunc(native_speed*16/1000)` and simulation step is eight times that.
Minion projectile `380→1945→31/248` and arrow-like `1800→9216→147/1176`;
collision is the squared target distance against squared step, with a
same-frame HP call on arrival. The tracked target point can change during
flight (16/22 arrow-like samples). Do not import a constant travel delay.
`NV` contrasting fixed-time/area branch: Eagle-family
`FixedTravelTime=5000`, `DamageDelay=580` arrived at the first
16-unit check after 5000 and damaged at nominal 5584 ms after first
update; one expiry affected 5–6 targets. This is a branch example, not a
formula for all projectiles or area attacks.

## Spells, traps, statuses, summons, and abilities

The present cocRL implementation supports seven home-village spell enums
(`Rage`, `Heal`, `Lightning`, `Freeze`, `Haste`, `Jump`, `Earthquake`), eight
trap classes in `src/core/traps.cpp`, and a much larger set of special
troop/defense behavior in `src/core/combat.cpp`/`spawning.cpp`. For these,
the **raw row is authoritative for parameters**, but its named columns do
not by themselves establish the native event order or target policy.

| Family | Source fields to import and retain | Safe current action / explicit limit |
| --- | --- | --- |
| Spell geometry and duration | `spells.Radius`, `RandomRadius`, `NumberOfHits`, `TimeBetweenHitsMS`, `BoostTimeMS`, `FreezeTimeMS`, `FreezeOuterTimeMS`, `Damage`, `DamageBoostPercent`, `SpeedBoost`, immunities | `NS`: the spell materializer at `libg+DC1DF8..DC1E3C` converts `Radius` to `trunc(raw*512/100)`; `RandomRadius` receives the same conversion at `+DC1E74..DC1EB0`. Rage L1 `Radius=500→2560` native units (5 tiles). The materializer stores `NumberOfHits` and `TimeBetweenHitsMS` unscaled at `+DC1E48..DC1EDC`. Keep distinct per-level values; do **not** treat `NumberOfHits` as proven damage pulses: it may count effect applications. |
| Healing spell | Level-1 `Damage=-15`, `NumberOfHits=41`, `TimeBetweenHitsMS=300`, `HeroDamageMultiplier=55` (`spells.csv` row 16) | `SRC` plus numerical cross-check: `41*15=615`, exactly cocRL's current level-1 normalized total; levels 2–12 similarly follow `41*abs(Damage)`. Per-application healing is a strong source-backed default, but the first/last pulse, hero modifier, eligibility and expiry need their consumer rules. Preserve all four inputs. |
| Earthquake spell | Level-1 `BuildingDamagePermil=29`, `NumberOfHits=5`, `TimeBetweenHitsMS=400`; `TroopDamagePermil=0` through level 5, then 10/20/29 at levels 6–8 (`spells.csv` rows 89–96) | `SRC` plus [official confirmation of ground-troop damage](https://supercell.com/en/games/clashofclans/blog/release-notes/the-february-update-has-escaped/). `5*29/10=14.5%` exactly matches cocRL's existing level-1 total, with corresponding matches at every level. Five applications of a `/1000` per-hit fraction are therefore a strong import default, but native first-pulse timing, target resampling, same-target diminishing, and HP rounding remain unproven. The current cocRL immediate one-pass effect is an explicit timing approximation. |
| Basic trap trigger and variants | `traps.TriggerRadius`, `DamageRadius`, `HitDelayMS`, `HitCnt`, `TargetHighestHousing`, `EjectHousingLimit`, `AirTrigger`, `GroundTrigger`, `Projectile`, `Spell`, spawn timing | `SRC`: import per-level values and the named linked projectile/spell. E.g. Spring Trap L1 has `TriggerRadius=100`, `EjectHousingLimit=10`, `TargetHighestHousing=TRUE`; a simple nearest-target ejection is not fully sourced. Tornado L1 has `DurationMS=5000`, `DamageRadius=300`, `Spell=Tornado Trap`; use the linked spell rather than inventing uniform damage solely from duration. |
| Special/status/ability effects | `characters.SpecialAbilities`, `AuraSpell`, `SummonTroop/Count/Time/Cooldown`, `spells.FreezeTimeMS`, `special_abilities.*`, `weapons.*`, death and spawn fields | `SRC`: map exact typed links and keep independent state machines for aura, freeze, retarget, summon and death. Current cocRL effects may have published behavior support but not a recovered native transition order. Do not apply one common multiplier/stacking rule to all; record each chosen public/source-backed approximation explicitly. |

The seven spells and current trap names are **scope of the inspected cocRL
snapshot**, not a claim that the game has only seven spells or those traps.
The source contains many more names and event/seasonal variants. Do not
silently import a new row because its name resembles a supported kind.

The concrete seven-spell import map below is deliberately split from the
behavior policy. All level-1 source values are from the pinned `spells.csv`;
`Radius` values use the now-statically-identified native integer conversion.
The client `RandomRadiusAffectsOnlyGfx=TRUE` source cell is present for all
seven rows: do not use `RandomRadius` to randomize hit eligibility merely
because its value is nonzero. Its Boolean consumer has not been traced.

| cocRL kind / source row | Level-1 imported vector | Current behavior boundary |
| --- | --- | --- |
| Lightning / 3 | `Damage=150`, `Radius=200→1024`, `NumberOfHits=1`, `HitTimeMS=100`, `StunTimeMS=100` | Current immediate radial damage in `spells.cpp` is `APPROX`; preserve hit and stun delays separately, and do not infer their event order from column order. |
| Heal / 16 | `Damage=-15`, `Radius=500→2560`, `NumberOfHits=41`, `TimeBetweenHitsMS=300`, `HeroDamageMultiplier=55` | Preserve signed per-hit amount and target-specific modifier. The 615 total is a derived check, not the replacement source value; first/last pulse remains provisional. |
| Rage / 28 | `DamageBoostPercent=130`, `SpeedBoost=20`, `SpeedBoost2=10`, `BoostTimeMS=1000`, `Radius=500→2560`, `NumberOfHits=60`, `TimeBetweenHitsMS=300` | Import every field distinctly. The cross-row/official-note inference below supports **2.30×** as the default damage multiplier (`PC`), not cocRL's current 1.30×, with cross-mode consumer reuse still unproven. `SpeedBoost2` and `BoostTimeMS` must not be dropped simply because cocRL lacks corresponding state. |
| Jump / 35 | `JumpBoostMS=400`, `Radius=350→1792`, `NumberOfHits=81`, `TimeBetweenHitsMS=250` | Treat as a wall-traversal state, not generic speed or damage. Entry/exit timing and actor eligibility are not recovered. |
| Freeze / 40 | `FreezeTimeMS=2500`, `FreezeOuterTimeMS=2250`, `Radius=350→1792`, `NumberOfHits=1` | Retain inner/outer durations separately; current one-duration status is `APPROX` until the native split and target policy are identified. |
| Earthquake / 89 | `BuildingDamagePermil=29`, `TroopDamagePermil=0`, `Radius=350→1792`, `NumberOfHits=5`, `TimeBetweenHitsMS=400`, `PreferredTarget=Wall`, `PreferredTargetDamageMod=5` | The per-mille hit path is a strong source-backed default. Wall preference/bonus, repeated-cast decay, and eligibility cannot be collapsed into the generic single-hit 14.5% total. |
| Haste / 97 | `SpeedBoost=28`, `SpeedBoost2=14`, `BoostTimeMS=1000`, `Radius=400→2048`, `NumberOfHits=41`, `TimeBetweenHitsMS=250` | Keep the two speed fields and effect lifetime distinct. A universal `1+SpeedBoost/100` is not native-proven and should remain an `APPROX` policy per target type. |

Import-time test vectors should assert these exact raw cells and native
radius integers; behavioral tests should test the chosen provisional event
policy independently. This lets cocRL switch from its secondary catalogue
without confusing an unproven status transition with an incorrect CSV join.

The eight supported trap classes likewise need **typed** imports from
`traps.csv`, not a generic `damage + radius + trigger` row. The following
level-1 vectors are `SRC` unless a separate native rule is cited; radius
cells are raw hundreds-of-a-tile candidates, **not** a proven trap-specific
materializer. For gameplay distance, use the established `trunc(raw*512/100)`
as an explicit `APPROX` until that trap getter is identified.

| cocRL trap / CSV row | Discriminating level-1 source cells | Import/behavior guard |
| --- | --- | --- |
| Bomb / 3 | `Damage=20`, `TriggerRadius=150`, `DamageRadius=300`, `AirTrigger=FALSE`, `GroundTrigger=TRUE` | Ground-only trigger and separate trigger/damage radii. Immediate same-tick impact remains provisional. |
| Giant Bomb / 43 | `Damage=175`, `TriggerRadius=200`, `DamageRadius=300`, `EjectHousingLimit=30` | Do not lose ejection/throw-related source fields while importing splash damage. |
| Air Bomb / 30 | `Damage=100`, `TriggerRadius=400`, `DamageRadius=300`, `Projectile=AirTrapBalloon`, air-only | Linked projectile requires a launch/travel family, not an immediate splash shortcut without an `APPROX` label. |
| Seeking Air Mine / 55 | `Damage=1500`, `TriggerRadius=400`, `MinTriggerHousingLimit=5`, `Projectile=LargeDarkElixirBalloon`, air-only | Preserve the minimum housing guard and exact typed projectile variant; its linked projectile row 65 has `Speed=350`. [Supercell independently specifies 3.5 tiles/s](https://supercell.com/en/games/clashofclans/blog/release-notes/balance-changes-august21/), supporting `/100` for this projectile; the precise trap launch/collision mode is still unverified. |
| Spring Trap / 17 | `Damage=0`, `TriggerRadius=100`, `TargetHighestHousing=TRUE`, `EjectHousingLimit=10`, `AttemptEjectBeforeDamage=TRUE`, `EjectWhenKilling=TRUE` | Current cocRL largest-housing choice is directionally supported, but its single-target damage/ejection shortcut omits the ordering and victim-class modifiers. Keep those as explicit unsupported branches. |
| Giga Bomb / 71 | `Damage=1100`, `TriggerRadius=350`, `DamageRadius=450`, `MinTriggerHousingLimit=18`, both altitudes | Minimum trigger housing is a separate gate; do not conflate it with activation housing. |
| Tornado Trap / 68 | `TriggerRadius=300`, `DamageRadius=300`, `DurationMS=5000`, `Spell=Tornado Trap`, both altitudes | Resolve the linked spell before choosing damage pulses/position changes. cocRL's uniform per-tick damage and stationary vortex are `APPROX`, not source-derived. |
| Skeleton Trap / 63 | `TriggerRadius=500`, `SpawnedCharGround=Trap Skeleton`, `SpawnedCharAir=Trap Air Skeleton`, `NumSpawns=2`, `SpawnInitialDelayMs=600`, `TimeBetweenSpawnsMs=150` | Two distinct typed spawn targets and timing fields; current immediate queue must be labeled provisional until publication timing is matched. |

The first trap regression should assert these eight rows and the two typed
projectile/troop links. A later behavior comparison needs only one of each
*branch* that matters to the simulator (air projectile, spring selection,
linked spell, timed spawn), not every trap level. `traps.MinTriggerHousingLimit`
is distinct from a spring ejection capacity and from a defense's deployment
activation threshold; existing cocRL `traps.cpp` applies some of these as
single generic gates, so retain the raw values before deciding eligibility.

### Supported non-spell branches: import separately from execution

The current `combat.cpp`, `damage.cpp`, `spawning.cpp`, and `movement.cpp`
implement several special families. The following is an import/validation
contract, not a claim that their current transition order is native. The
named source columns exist in the pinned `characters.csv`, `buildings.csv`,
`traps.csv`, or `special_abilities.csv`; each selected row and level must be
recorded in the generated simulator data. A blank or ambiguous typed link
must not be filled from an English unit name.

| Existing cocRL branch family | Source link and parameters to preserve | Execution stance / first discriminating check |
| --- | --- | --- |
| Golem/Golemite, Lava/Ice Hound pups, Yeti/Yetimites, Super Hog split, trap Skeletons | Parent `SecondaryTroop`, `SecondaryTroopCnt`, `SecondarySpawnDist`, `SummonTroop*`, `SpawnWhenDamaged`, or trap `SpawnedCharGround/Air`, `NumSpawns`, `SpawnInitialDelayMs`, `TimeBetweenSpawnsMs`, `SpawnLvl`; child row is an independent typed `characters` lookup | `SRC`: queue **logical spawn requests** by their actual trigger (death, hit, elapsed time, trap). Current same-position and end-of-tick publication are `APPROX`. Test one death split and one delayed spawn after importer joins, with parent/child IDs and tick-visible publication logged. |
| Electro Dragon/Super Wizard chain, Bowler/Super Bowler bounce, Super Archer piercing | `ChainAttackDistance`, `ChainAttackDepth`, `ChainAttackFactor`, `ChainAttackDelay`, `ChainAttackDamageReductionPercent`, `ProjectileBounces`, `PenetratingProjectile`, `PenetratingRadius`, `PenetratingExtraRange`, and typed projectile links | `SRC`: retain link and per-jump/per-impact parameters. cocRL's same-update chaining or one-tick fixed bounce is `APPROX` where raw `ChainAttackDelay`/projectile travel is nonzero. A level-1 Electro Dragon `ChainAttackDelay=128` is the smallest timing counterexample; do not flatten its chain to one impact. |
| Inferno Tower/Dragon ramp, Multi Archer Tower and geared Mortar bursts, opening long shot | `IncreasingDamage`, `DPSLv2`, `DPSLv3`, `Lv2SwitchTime`, `Lv3SwitchTime`, `BurstCount`, `BurstDelay`, `CoolDownOverride`, `PrepareSpeed`, `NewTargetAttackDelay`, `AmmoCount`, `AttackRange`/alternate range | `NS` for the ordinary materializer's separate positive burst damage formula and sampled 64-unit attack updates; `SRC` for ramp state transitions. Preserve stage/target-lock and per-shot clocks rather than converting every branch to a single `AttackSpeed` cooldown. Test the raw burst formula and one same-target ramp trace in cocRL; native matching is a later discriminating test only if needed. |
| Electro Titan aura, Apprentice Warden life aura, Druid transformation, invisible/underground movement | `AuraSpell`/`AuraSpellLevel`, typed `spells` row, `EvolveToCharacter`, `EvolveTime`, `EvolveOnDamageDealt`, `IsUnderground`, `InvisibilityRadius`, plus any attached `SpecialAbilities` row | `SRC`: these are independent aura/status/evolution state machines. cocRL's strongest-aura choice, every-tick recomputation, same-position Druid conversion, and generic untargetable/underground guards remain `APPROX` unless matched to their named native consumers. Test loss/re-entry of an aura and transformation boundary before claiming exact event order. |
| Death damage/freeze, hero and troop abilities, recall/reflect/shields | `DieDamage`, `DieDamageRadius`, `DieDamageDelay`, `FrostOnHit*`, typed `SpecialAbilities`/level and that row's activation/deactivation predicates, `AuraSpell`, `ProjectileOnActivation`, `SpawnedTroop`, `ReflectedDamage`, `ShieldProtectionPercent` | `SRC`: join an ability by the character/building's named reference and explicit level; import trigger, active period, effect, and cooldown as separate fields. Never infer active state from a stat modifier alone. For an unsupported predicate, preserve data and report a simulator capability gap instead of silently enabling it every tick. |

For all these families, the cocRL agent should first replace catalogue values
and typed joins, then compare its existing branch against source fields, and
only then decide whether a state-machine change is justified. A field's
presence is not a runtime validation of every trigger/consumer. The import
should emit a capability report per entity/level (`supported_exact_rule`,
`provisional_behavior`, or `unsupported_behavior`) so an RL scenario cannot
quietly score an unsupported ability as if it were faithful.

The same spell materializer stores `DamageBoostPercent` directly, unscaled,
in its level-indexed array at `libg+DC1D68..DC1D8C` (`NS`). This proves the
named source cell reaches a native spell field, **not** the multiplier used
when damage is applied. The string references and nearby disassembly were
checked in the pinned image; candidate-scan evidence is retained in
`analysis/runtime-spell-semantic-string-xrefs-18.600.5.json` (SHA-256
`941489B056286020377A179686A796CF08F0F5E2851BA2230E17EBF45DF595C3`)
and `analysis/runtime-spell-radius-string-xrefs-18.600.5.json` (SHA-256
`EF4637C49B60AE0088EFF98ACE8B74A2F150F66587FC5223807859F66489C308`).

The current normalized Rage level-1 row records `damage_increase=130`, and
`game_data.cpp` converts that to a `1.30` damage multiplier. The matching raw
field is `DamageBoostPercent=130`. A second **same-field** source row,
`Spell Tower Rage` (`spells.csv` row 287), has
`DamageBoostPercent=60`, matching [Supercell's explicit description of a
60% Rage Tower damage *boost*](https://supercell.com/en/games/clashofclans/blog/game-updates/december-2023-town-hall-16/).
This source-to-primary-publication cross-check strongly supports an
**additive boost** interpretation for this field: default multiplier
`(100 + DamageBoostPercent)/100`, hence Home Village Rage level 1
`(100+130)/100 = 2.30×`, not 1.30× (`PC`, cross-mode inference). The raw
spell and tower rows share a named native materializer field, but an exact
consumer/stacking path for both modes has **not** been demonstrated, so the
formula is a high-confidence implementation default rather than `NV`.
Keep this policy explicit and testable; do not extrapolate it to every
`%`-named field, especially speed or target-class modifiers. A lengthy
battle campaign is not warranted just to choose this default.

## cocRL integration checks and no-regression requirements

- Replace the old public-stat/secondary-source value only after the versioned
  source join and behavior family are selected. The current catalogue's
  Scattershot 3.2 s / 400 damage per shot differs from pinned raw 3228 ms
  / native-derived 403.5 HP, and its Electro Dragon 1.625 tiles/s differs
  from raw/official 1.60. Preserve the old value only as an explicitly named
  fallback or comparison baseline.
- Keep 16 ms tick tests separate from import tests: one checks exact raw and
  native-derived integers; another checks due-time ordering and quantization.
  Do not let `std::llround(seconds*1000/16)*16` erase the raw 3228-ms value.
- Test representative families, not every row through the game: PEKKA
  `80→409` catches premature float rounding; Mortar's 11/4/1.5-tile
  triple catches field swaps; Golem/Archer Tower/Cannon exercise fixed-100
  per-shot damage; ordinary Minion and fixed-time Eagle exercise the two
  distinct projectile branches; Earthquake levels 5/6 catch level-specific
  troop eligibility.
- A later simulator-to-client validation should compare **event traces**
  (selection, launch, impact, HP) on a few discriminating scenarios, not
  require an exhaustive capture for every entity. Run a new deep client
  experiment only if a difference cannot be resolved from pinned tables,
  static native code, and reliable official information and would change a
  supported combat outcome.
- The current `tick()` order (`core.cpp:190`) is commands → spells →
  projectiles → death explosions → traps → tornado → entities → spawns →
  completion. This is cocRL code, **not** a proven native order. Keep it
  deterministic and documented; do not change it on a source-column guess.

The offline check `tools/game-data/test_cocrl_integration_vectors.py` is the
intended source/derivation regression. It is not a game-client oracle and
must not be described as one.
