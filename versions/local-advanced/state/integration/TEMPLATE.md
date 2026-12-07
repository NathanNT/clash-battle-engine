# Entity integration sheet template

Create a copy only when an entity is implemented in Core. Use a stable source ID
in the filename when one exists; otherwise use the exact source-table key.
Do not count a copied template or a data-only import as implemented.

- Identity: category, exact name, GlobalID/key, source table and record path.
- Version: APK build, logic-data version, archive hash, source CSV rows and
  explicit supported levels; identify any unsupported levels.
- Dependencies: exact typed references to weapon, projectile, spell, ability,
  animation, spawn, or other records; record unresolved references.
- Rules: shared rule IDs/links, source fields consumed, raw and converted
  values or formulae, guards, rounding, and evidence class (`SRC`, `NS`,
  `NV`, or `POLICY`). Keep a rule's full derivation in its shared document.
- Behavior: targeting, movement/pathing, action timing, launch, travel,
  impact, death/spawn, and relevant special branches. For each, state
  implemented, unsupported, or not applicable; identify simulator policies.
- Validation: source/derivation tests, 16-ms event-trace tests, replay/hash
  tests, and any client comparison. Link evidence and exact scenarios/seeds.
- Client comparison: `not measured`, `inconclusive`, `no difference observed
  in [named test scope]`, or `confirmed delta`. Link the exact comparison
  evidence. Only a confirmed difference receives this entity's `.delta.json`
  file; a suspected difference remains inconclusive in this sheet.
- Status: `implemented_policy`, `client_trace_validated`, or
  `special_behavior_missing`, with date and explicit capability limits.
