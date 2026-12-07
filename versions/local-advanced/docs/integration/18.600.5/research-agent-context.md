# Clash client research context for cocRL subagents

This is a navigation handoff, not a replacement for the source evidence. The
analysis checkout is `C:/Users/Utilisateur/Desktop/bugcrowd/clash-of-clans`
(`../../../../bugcrowd/clash-of-clans` from this directory). Read its
`AGENTS.md` and follow its resume order before researching inside it. Do not
copy credentials or device-access details from `ACCESS.md` into cocRL.

## Identity and purpose

- Verified Android client: Clash of Clans 18.600.5, version code `180600006`,
  APK SHA-256 `429D82950DEDFE67AEC1BCCA170C00B91A885898874AEEB009204CF9F426575E`.
- Pinned logic-data version: 18.600.3, distinct from the APK version. cocRL's
  immutable archive and hash are in `docs/integration/18.600.5/manifest.json`.
- The job is to turn verified source data and shared native rules into faithful
  16-ms cocRL behavior. Investigate a **shared behavior family or a specific
  blocking ambiguity**, not every entity level independently.
- Treat source rows, static native analysis, runtime validation, and simulator
  policy as different evidence classes. A plausible rule is not native parity.

## Where the existing work lives

Start with cocRL's
`docs/integration/18.600.5/cocrl-minimal-integration-guide-18.600.5.md`,
`cocrl-16ms-integration-contract-18.600.5.md`,
`shared-combat-rules.md`, and the relevant `state/integration/<category>/` sheet.
The corresponding source documents are in the analysis checkout:

| Question | Source evidence |
| --- | --- |
| Overall status, closed paths, and current research boundary | `MAPPING.md`, `LEADS.md`, latest bounded Handoff in `JOURNAL.md` |
| Source tables, references, and entity assets | `analysis/game-data-catalogue.md`, `analysis/game-data-relationships.md`, `game_database/` |
| Native value materialization and fixed-100 HP | `analysis/native-logic-table-registration-18.600.5.md`, `analysis/native-damage-to-hp-chain-18.600.5.md` |
| Native attack scheduling and 16/64-ms observations | `analysis/native-attack-scheduler-18.600.5.md`, `analysis/native-session-attack-frame-cadence-18.600.5.md`, `analysis/native-giant-frame-impact-correlation-18.600.5.md`, `analysis/native-golem-and-defense-cadence-18.600.5.md` |
| Ordinary and timed projectile paths | `analysis/native-projectile-ordinary-collision-and-targeting-18.600.5.md`, `analysis/native-projectile-timed-impact-eagle-18.600.5.md` |
| Conversion coverage and explicit limits | `analysis/simulator-conversion-validation-matrix-18.600.5.md`, `analysis/cocrl-16ms-integration-contract-18.600.5.md` |
| Received village object levels and raw fields | `analysis/attack-village-resolution-18.600.5.md`, `analysis/r211-attack-village-20260923.cjson`, `analysis/r212-attack-village-offline-20260923.cjson` |

## Established rules versus open edges

- The native world counter has an observed nominal 16-ms frame; a sampled
  attack-update cohort runs every fourth frame and increments a local counter
  by 64. This is **not** a universal rule for every subsystem.
- A guarded native path stores attack damage and subtracts fixed-100 units
  from HP. `AttackSpeed` source values are milliseconds in supported rows;
  one positive `DPS` materialization converts them to per-hit fixed-100
  damage. Attack phase, cooldown, and arrival still affect actual hit time.
- Ordinary projectile `Speed` has a validated `trunc(raw*512/100)` native
  conversion in the observed branch; ordinary collision and Eagle's timed
  arrival/delayed-damage branch are separate. Do not apply one projectile
  timing formula to all projectile families.
- Geometry fields `AttackRange`, `MinAttackRange`, and `DamageRadius` have a
  supported `trunc(raw*512/100)` construction path. Footprint/origin rules
  and all target-selection guards are not fully resolved.
- Never turn an unreviewed field or an unresolved branch into a confirmed
  client-versus-simulator delta. In cocRL, a `.delta.json` requires a matched
  comparison; otherwise record the open question in the entity sheet.

## Immediate Town Hall example

`state/integration/buildings/1000001.md` owns the current Town Hall question.
The pinned building rows link TH12-17 to `Townhall12`-`Townhall17` weapon
records; the official TH17 notes establish always-active four-projectile
behavior and no death bomb. Exact first-shot phase, four-target/impact order,
death spell timing, and the native consumer of weapon upgrade level remain
open. The received TH17 opponent JSON in
`analysis/r212-attack-village-offline-20260923.cjson` directly contains a
Town Hall record (`data: 1000001`, `lvl: 16`) with `wp_lvl: 4`; the TH16
counterpart in `analysis/r211-attack-village-20260923.cjson` has `wp_lvl: 0`.
These are observed wire fields, **not yet proof** of the index-to-weapon-row
rule. Check this evidence before claiming that the weapon level is absent.

## Handoff contract to the cocRL parent

Delegate independent, bounded questions to `combat_source_auditor` and
`combat_native_analyst` from the **cocRL parent thread**; wait for their
responses before changing Core. Do not spawn both to answer the same question
without a distinct source-versus-consumer scope. When the delegated task is
research in the analysis checkout, first record the bounded task under that
project's `analysis/` as its `AGENTS.md` requires. This file is the shared
context, not a task-specific evidence record.

### Launch the configured profiles

The collaboration call must set `agent_type` to the exact custom role. A
`task_name` alone only labels the thread and launches the default agent. Use
unique task names so a prior thread cannot collide with a new launch:

```text
spawn_agent({
  task_name: "source_<bounded_question>",
  agent_type: "combat_source_auditor",
  message: "Read analysis/worker-results/<job>/task.md; confirm your custom developer profile loaded; answer that bounded source question read-only."
})
spawn_agent({
  task_name: "native_<bounded_question>",
  agent_type: "combat_native_analyst",
  message: "Read analysis/worker-results/<job>/task.md; confirm your custom developer profile loaded; answer that bounded native question read-only."
})
```

The profiles are in `.codex/agents/`. Check the collaboration tool's available
`agent_type` values before launching, verify each worker says its custom
developer instructions loaded, and wait for both bounded results. If a role is
unavailable, report that exact issue; do not silently use a default agent.
The parent saves read-only workers' answers as `result.md` beside their task
files and independently checks decisive claims.

The profile files request `sandbox_mode = "read-only"`, but a live parent
session's permission override can supersede that setting for child agents.
An effectively broader filesystem permission is not itself a failed profile
load or a reason to stop research. The role's instruction to avoid edits,
device actions, and unauthorized tool mutations still applies; verify the
worker's actual behavior and the working-tree diff. This override behavior is
documented in the [Codex subagents guide](https://learn.chatgpt.com/docs/agent-configuration/subagents).

On 2026-09-24, the parent launched both custom roles with `agent_type`, the
workers confirmed their profiles loaded, and the user confirmed both threads
were visible in the VS Code Codex UI. The bounded, read-only answers are
[source auditor result](../../../../bugcrowd/clash-of-clans/analysis/worker-results/th12_17_source_profiled_review_20260924/result.md)
and [native analyst result](../../../../bugcrowd/clash-of-clans/analysis/worker-results/th12_17_native_profiled_review_20260924/result.md).
The latter still requires an exact Town Hall data-object-to-factory-type edge
before its conditional timer schedule can be applied specifically to TH12–17.

For each delegated question, return: exact question and affected family;
source rows/fields and typed joins; artifact/version identity; evidence class
(`SRC`, `NS`, `NV`, `POLICY`); module-relative addresses if relevant; what is
proved, contradicted, or still inferred; a small implementation rule or a
precise blocking test; and links to the source files. The parent agent, not
the research subagents, updates Core, entity sheets, tests, and status.

Research subagents should default to read-only local analysis. Do not use
ADB, Frida, the game, or IDA mutation merely to answer a source-table question.
If a native/IDA tool is unavailable in the cocRL session, report that fact
and continue with the retained static/runtime evidence rather than pretending
to have inspected a live session.
