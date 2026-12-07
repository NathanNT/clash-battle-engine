# Game data inventory

Source: [game_database-18.600.3.zip](../data/game_database-18.600.3.zip) from `C:\Users\Utilisateur\Desktop\bugcrowd\clash-of-clans\game_database`. APK 18.600.5; content 18.600.3. Import SHA-256: `c17690c29f843905605d86530bf86a2b94b6fa3afac2b457556574ff6dee85e7`. All source file bytes, blank cells, row-level reference candidates, schemas, CSVs, and asset fingerprints are retained in the archive.

The archive is the immutable source snapshot. Scoped rows are generated into the 16 ms Core from exact source identities; documented simulator policies remain distinct from native facts. Implemented counts mean independently supported scoped entities; linked projectile records are dependencies and are not counted as standalone projectile implementations. The counts below cover 11 inventory types; the archive contains 8210 source entities across all 88 tables. Troops and siege machines partition `characters.csv` by its explicit `ProductionBuilding` value.

| Type | Total entities | Imported entities | Implemented entities | Remaining entities |
| --- | ---: | ---: | ---: | ---: |
| [Buildings](buildings.md) | 105 | 105 | 4 | 101 |
| [Troops](troops.md) | 185 | 185 | 5 | 180 |
| [Siege machines](siege-machines.md) | 10 | 10 | 0 | 10 |
| [Spells](spells.md) | 148 | 148 | 0 | 148 |
| [Traps](traps.md) | 21 | 21 | 0 | 21 |
| [Pets](pets.md) | 18 | 18 | 0 | 18 |
| [Heroes](heroes.md) | 8 | 8 | 0 | 8 |
| [Equipment](equipment.md) | 62 | 62 | 0 | 62 |
| [Projectiles](projectiles.md) | 533 | 533 | 0 | 533 |
| [Weapons](weapons.md) | 14 | 14 | 0 | 14 |
| [Abilities](abilities.md) | 302 | 302 | 0 | 302 |
| **Total across listed types** | **1406** | **1406** | **9** | **1397** |

Regenerate from the source directory:

```powershell
python tools/import_game_database.py --source 'C:\Users\Utilisateur\Desktop\bugcrowd\clash-of-clans\game_database'
```

Check the committed archive and inventories:

```powershell
python tools/import_game_database.py --check
```

[Current](current.md) · [Backlog](backlog.md)
