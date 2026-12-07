# Combat integration handoff

Start with the [minimal integration guide](18.600.5/cocrl-minimal-integration-guide-18.600.5.md) for the first scoped family and its Archer level 1 source chain. The [16 ms integration contract](18.600.5/cocrl-16ms-integration-contract-18.600.5.md) contains the detailed conversion rules, evidence labels, guards, and event policies. The [catalogue checkpoint](18.600.5/combat-behavior-catalogue-checkpoint-2026-09-23.md) and [field coverage audit](18.600.5/combat-field-coverage-audit-18.600.5.json) record unresolved coverage; unreviewed fields are a work queue, not established combat gaps.

These are byte-identical copies from the pinned source. The [manifest](18.600.5/manifest.json) records source paths and SHA-256 hashes. APK build **18.600.5** and logic-data version **18.600.3** are distinct. The [game database archive](../../data/game_database-18.600.3.zip) remains the source of entity values; the handoff supplies conversion and behavior evidence.

Integration proceeds by scoped shared behavior family. The first [implemented shared rules](18.600.5/shared-combat-rules.md) document the eight working Home Village entities and their simulator policies. Link them from a [per-entity sheet](../../state/integration/TEMPLATE.md) only when that entity works in Core. Record comparison status in each sheet. Create a per-entity `.delta.json` only for a confirmed client-versus-simulator difference under `AGENTS.md`; an unrun comparison is `not measured`.

For bounded source and native research, use the [agent context and launch instructions](18.600.5/research-agent-context.md). They explain how to start the configured auditor and analyst profiles, where to put task and result records, and how to verify their evidence.
