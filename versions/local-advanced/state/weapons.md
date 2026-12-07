# Weapons

Source: [game_database-18.600.3.zip](../data/game_database-18.600.3.zip), game content 18.600.3 (APK 18.600.5).
Source table: `weapons.csv`. Levels below are distinct explicit `Level` row markers in source order; each source row is a physical CSV row, not a resolved gameplay level. Repeated markers and blank source cells remain unchanged in the archive.
Combat status is per entity and level. Implemented entries use the scoped 16 ms Core combat ruleset and include documented simulator policies.

Building references below are exact, nonblank `Weapon` or `UnlockWeaponMode` source values. They do not establish when a weapon is active or how it behaves.

| Entity | Source ID | Available explicit levels | Building references | Combat implementation | Source record |
| --- | --- | --- | --- | --- | --- |
| <a id="weapon-goblinbossth-1c271e8533"></a>GoblinBossTH | — | 1 | [Goblin Boss TH](buildings.md#building-1000069) (level 1; `Weapon`) | Not implemented | `weapons/goblinbossth-1c271e8533.json` |
| <a id="weapon-goblinth02-7f0d4a7f84"></a>GoblinTh02 | — | 1 | [Goblin Hall](buildings.md#building-1000017) (level 2; `Weapon`) | Not implemented | `weapons/goblinth02-7f0d4a7f84.json` |
| <a id="weapon-spelltowerearthquake-89e23d8c79"></a>SpellTowerEarthquake | — | 1, 2, 3, 4 | [Spell Tower](buildings.md#building-1000072) (level 4; `UnlockWeaponMode`) | Not implemented | `weapons/spelltowerearthquake-89e23d8c79.json` |
| <a id="weapon-spelltowerinvisibility-33dce12cdd"></a>SpellTowerInvisibility | — | 1, 2, 3, 4 | [Spell Tower](buildings.md#building-1000072) (level 3; `UnlockWeaponMode`) | Not implemented | `weapons/spelltowerinvisibility-33dce12cdd.json` |
| <a id="weapon-spelltowerpoison-b600e9862b"></a>SpellTowerPoison | — | 1, 2, 3, 4 | [Spell Tower](buildings.md#building-1000072) (level 2; `UnlockWeaponMode`) | Not implemented | `weapons/spelltowerpoison-b600e9862b.json` |
| <a id="weapon-spelltowerrage-c3e8a8e65d"></a>SpellTowerRage | — | 1, 2, 3, 4 | [Spell Tower](buildings.md#building-1000072) (level 1; `UnlockWeaponMode`) | Not implemented | `weapons/spelltowerrage-c3e8a8e65d.json` |
| <a id="weapon-townhall12-4e9342d1b7"></a>Townhall12 | — | 1 | [Town Hall](buildings.md#building-1000001) (level 12; `Weapon`) | Not implemented | `weapons/townhall12-4e9342d1b7.json` |
| <a id="weapon-townhall13-6ba92f637f"></a>Townhall13 | — | 1 | [Town Hall](buildings.md#building-1000001) (level 13; `Weapon`) | Not implemented | `weapons/townhall13-6ba92f637f.json` |
| <a id="weapon-townhall14-e18dfca673"></a>Townhall14 | — | 1 | [Town Hall](buildings.md#building-1000001) (level 14; `Weapon`) | Not implemented | `weapons/townhall14-e18dfca673.json` |
| <a id="weapon-townhall15-410a66529e"></a>Townhall15 | — | 1 | [Town Hall](buildings.md#building-1000001) (level 15; `Weapon`) | Not implemented | `weapons/townhall15-410a66529e.json` |
| <a id="weapon-townhall16-b8b8f03814"></a>Townhall16 | — | 1 | [Town Hall](buildings.md#building-1000001) (level 16; `Weapon`) | Not implemented | `weapons/townhall16-b8b8f03814.json` |
| <a id="weapon-townhall17-ea4f5a553d"></a>Townhall17 | — | 1, 2, 3, 4, 5 | [Town Hall](buildings.md#building-1000001) (level 17; `Weapon`) | Not implemented | `weapons/townhall17-ea4f5a553d.json` |
| <a id="weapon-townhall18-be272fc8a8"></a>Townhall18 | — | 1 | — (no source building reference) | Not implemented | `weapons/townhall18-be272fc8a8.json` |
| <a id="weapon-unused-7646719f43"></a>Unused | — | 1 | — (no source building reference) | Not implemented | `weapons/unused-7646719f43.json` |
