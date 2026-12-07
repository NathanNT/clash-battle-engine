# Battle outcome

`BattleState::outcome()` returns `null` while a battle is active and a value after it ends. The outcome is derived in Core from the final logical state. Headless JSON includes it as `outcome`; the Viewer displays it; `NativeBattle.outcome()` and the RL step `info["outcome"]` expose the same value. It does not affect combat decisions or the fixed 16 ms tick.

The Home Village stars follow [Supercell Support, “Clan War Results”](https://support.supercell.com/clash-of-clans/en/articles/clan-war-results.html) (publication date unavailable; consulted 2026-09-23): one at 50% or greater destruction, one for destroying the Town Hall, and one at 100%. This scoped simulator computes destruction as destroyed placed structures divided by all placed structures; the native treatment of every special building class is not established. Scenarios without a Town Hall can therefore earn at most two stars. The infrastructure ruleset has no buildings and reports zero stars and zero destruction.

Survivors are deployed troop entities still alive at the final tick. `by_type` groups them by exact source ID and includes the pinned source name. Undeployed composition units are not counted as survivors. `HousingSpace` is sourced from `characters.csv` in the immutable logic-data 18.600.3 archive. Its first raw values are Barbarian 1, Archer 1, Giant 5, Balloon 5, and Wizard 4 (physical rows 3, 16, 30, 68, and 81). Later blank cells use the documented trailing numeric-cell rule; no housing value is guessed. Maximum HP comes from each troop's explicit sourced level.

For each surviving troop, Core rounds `housing × currentHP / maxHP` to the nearest millionth of one camp space, then sums the results. `weighted_camp_value` is that sum. `weighted_camp_ratio` divides it by `initial_army_camp_space`. In Composition Mode, the denominator includes every declared unit, including undeployed ones. The composition is stored as `army` in the scenario values within new replays and snapshots, and ordinary deployments cannot exceed its counts. Existing combat scenarios and replays without `army` remain valid; for those, the denominator is all troops actually deployed in that battle. The same deployed-troop denominator applies if any Unlimited Troops deployment executed, because those deployments ignore the declared composition. With no initial troops, the ratio is `null` because the denominator is zero.

`time_remaining_on_full_destruction_ms` is the configured duration minus the logical time of the tick that destroys the final structure. It is `null` unless every structure is destroyed. The millisecond value is exact on the engine's 16 ms tick grid; it does not use render or wall-clock time.

```json
{
  "stars": 3,
  "destruction_percentage": 100,
  "remaining_troops": {
    "total_count": 4,
    "by_type": [
      {"source_id": 4000001, "name": "Archer", "count": 1},
      {"source_id": 4000003, "name": "Giant", "count": 1},
      {"source_id": 4000005, "name": "Balloon", "count": 1},
      {"source_id": 4000006, "name": "Wizard", "count": 1}
    ],
    "camp_space": 15,
    "initial_army_camp_space": 16,
    "weighted_camp_value": 13.46875,
    "weighted_camp_ratio": 0.841796875
  },
  "time_remaining_on_full_destruction_ms": 152112
}
```

The values are from the three-file replay fixture in `tests/fixtures/replay-inputs/`.

The Viewer speed levels are `1×`, `2×`, `4×`, `8×`, `16×`, `32×`, `64×`, and `Instant`. Instant runs fixed logical ticks until the battle ends without a wall-time frame budget or intermediate rendering. It changes execution time only; the outcome uses the same Core tick path at every level.
