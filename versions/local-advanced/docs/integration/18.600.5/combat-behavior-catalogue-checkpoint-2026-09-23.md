# Combat-behavior catalogue: coverage baseline and first native exception

Status: **active, incomplete**. This is a checkpoint for the new goal, not a
handoff claiming the 16-ms simulator can already rebuild every entity.

## Scope and novelty

Target official Android client 18.600.5, code 180600006, APK SHA-256
`429D82950DEDFE67AEC1BCCA170C00B91A885898874AEEB009204CF9F426575E`;
separately identified logic content 18.600.3 in `game_database/raw_csv/`.
The previous `analysis/cocrl-16ms-integration-contract-18.600.5.md` supplies
numeric conversions and representative family rules. The new task is to
close the **field-to-branch/consumer coverage gap** so an entity importer
cannot silently invent special behavior. The scoped audit includes fifteen
home-village combat and modifier tables (including equipment, guardians,
and seasonal-defense configuration); Capital tables are not silently folded
into home-village rules. Whether Capital is required by cocRL's retained
engine is a separate scope decision, not proof of shared semantics.

`tools/game-data/audit_combat_field_coverage.py` verifies every scoped CSV
against `game_database/raw_csv/manifest.json` and records source type,
populated-cell count, first physical CSV row/value, a reviewed rule ID/status
where one exists, and an explicitly heuristic combat-priority hint. Its
machine-checkable output is
`analysis/combat-field-coverage-audit-18.600.5.json`. Populated fields at
this checkpoint: 12 `native+runtime`, 16 `native_static`, 2
`native_static+official`, 1 `source+official`, 17 `source_only`, 30
structural, 176 explicit visual/economy/availability exclusions, and
**977 unreviewed**. The latter remain a work queue, not 977 established
combat gaps. The audit now records nonzero/TRUE counts for typed numeric and
boolean fields, so an all-zero optional branch is not ranked like an active
one. An excluded field is outside this *in-battle behavior-conversion* pass,
not removed from the lossless database. Generic effects and animation action
frames were deliberately **not** excluded. A reviewed field only covers its
named rule/branch, never every consumer.

Evidence SHA-256: coverage JSON
`758C68E04F98833189B443776114C451896F23B0412EF46D4C68BF9D04159785`;
refreshed relationship census JSON
`838F56A479EC502CB2E540ED76ECA9F4C842C24EEC8FC1A7BD6BD9B240BAED7A`;
refreshed raw `reference-candidates.jsonl`
`2FC4665A9BBF8C6627B18282A3C950F0BDB2B60C414B72A1A5793E1FF112477B`.

## Concrete correction: semicolon-valued references

The prior exact-name relationship pass recognized scalar and comma-list
cells, missing semicolon lists. Both `analyze_relationships.py` and
`export_combat_data.py` now accept a semicolon list only when **all**
non-empty tokens exactly match known source record names, preserving every
candidate target table. No fuzzy name mapping or native consumer claim was
introduced. The refreshed 88-table census has 243 relationship-candidate
columns (previously 237) and 481 complete semicolon-list cells across 15
columns. The raw export now has 10,477 reference candidates (previously
9,996) for the same 20,563 source rows. The indexed `game_database/` has now
been refreshed **after staging and full byte comparison**. Exactly 109
generated JSON files differed (108 entity records plus the manifest); every
entity difference was solely additional `complete-semicolon-list` candidate
records. The verifier counted exactly 481 additions, copied only those
verified generated files, and then found zero staged/published byte
differences. Published manifest SHA-256 is
`989FA563CA3C8263626FC3E02DDA89805AE21C6D50F97E85E0717EC1D9181213`;
its entity digest is
`b4482b0e5170bf687170d4b8b571851f68d0260a246625bc1bc4ee932e16009a`.
Raw CSV and unrelated files were not replaced.

The Monolith `buildings.csv` row 455 is a material example: three
semicolon-separated projectile names all resolve exactly to projectile
records. The numeric threshold string `600;2500` is **not** a foreign-key
candidate. The static code additionally proves a separate native list
materializer and default-index conversion; see
`analysis/native-monolith-variant-materialization-18.600.5.md`. A later
static source-to-consumer trace establishes a guarded fixed-100 maximum-HP
bonus of `trunc(max_fixed100 * permille / 1000)` for positive,
non-overflowing inputs. A subsequent static consumer trace connects the
maximum-HP thresholds to the actual projectile index: strict boundaries
`<600`, `<2500`, and otherwise select the three source-ordered variants.
The default-index consumer and later impact modifiers remain open.
No in-game test was necessary or performed.

## Representative remaining branch questions

The source rows illustrate why one generic attack rule is insufficient:

| Source row | Established source input | Material missing consumer rule |
| --- | --- | --- |
| `characters.csv:68` Balloon L1 | `DieDamage=25`, `DieDamageRadius=120`, `DieDamageDelay=416`, `NewTargetAttackDelay=2250`. The last field has a native static route to an attack counter (`analysis/native-attack-scheduler-18.600.5.md`). | Death-explosion event order/eligibility and the taken retarget branch. Do not replace delay with a generic next-tick effect. |
| `characters.csv:241` Valkyrie L1 | `AttackMultipleBuildings=TRUE`, `TargetedEffectOffset=-50`, `DamageRadius=100`. | Target grouping/impact geometry and simultaneous-hit selection. |
| `buildings.csv:455` Monolith L1 | `DamagePermilHp=110`, three projectile variants, thresholds `600;2500`, default source variant 3 → native stored index 2. Static consumers establish strict `<` threshold selection and a guarded maximum-HP percentage bonus. | Optional percentage override, default-index consumer, later modifiers, launch/impact ordering. |
| `buildings.csv:392` Air Sweeper L1 | `ShockwavePushStrength=160`, `ShockwaveArcLength=700`, `ShockwaveExpandRadius=250`, `TargetingConeAngle=105`, `AimRotateStep=45`. | Cone/aim geometry, pushback displacement and event order. A zero-damage ordinary-projectile shortcut would be unsupported. |

These are **priorities**, not a list of only four remaining entities. Each
field must eventually be assigned to a tested shared rule, a bounded
entity/family exception, an explicit non-combat exclusion, or a clearly
identified unresolved capability gap. The catalogue is not ready for a
faithful one-pass content rebuild while core branches remain unclassified.

## Reproduction and next smallest step

`python tools/game-data/test_combat_coverage_and_lists.py` passed five
offline tests, including the Monolith source vector, delimiter handling,
ambiguous-candidate preservation, and snapshot equality.
`python tools/game-data/test_build_game_database.py` passed seven tests,
including the indexed Monolith reference and generated-entity schema checks.
`python tools/game-data/test_cocrl_integration_vectors.py` passed eleven
conversion vectors, including the source-to-animation-action-frame Archer
chain. `python -m py_compile` passed for the changed
analysis/export scripts. These are **source/static regressions**, not a game
client oracle. No ADB forward, Frida hook, phone restart, or port 27042 was
used. IDA MCP at the configured endpoint returned a transport-send error;
static inspection used the pinned decrypted image.

Next: classify
the high-priority unreviewed columns by *actual* combat usage versus
visual/progression metadata. A single bounded Frida v11 trace at 27043 is
justified only if consumer disassembly leaves a material branch ambiguity;
there is no reason to repeat completed W:16 experiments or test every level.
