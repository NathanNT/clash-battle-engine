# Archived deterministic C++ engine

This branch preserves three states of Clash Battle Engine before the switch to the game's native combat engine.

| State | Location | Source revision |
| --- | --- | --- |
| Original GitHub archive | Repository root | `db13f52f2c2c59867cd1685770db03d57d101266` |
| Former GitHub main | [versions/github-main](versions/github-main/) | `6ef08fd371e30731491b7f270c1379a0b7851d11` |
| Advanced local C++ engine | [versions/local-advanced](versions/local-advanced/) | Local working tree based on `6ef08fd371e30731491b7f270c1379a0b7851d11` |

The former public main and archive revisions are also reachable in the branch history. The advanced local snapshot preserves the headless simulator, viewer, Python adapter, source catalogue, test fixtures and integration notes.

The advanced snapshot uses its generated combat source for the headless build. Regeneration and the game-database import test require the separately supplied `data/game_database-18.600.3.zip`. The viewer can use locally supplied sprites. Build outputs, local editor and agent configuration, raw game data and separate private-server experiments stay outside the proposed archive.

Contributions to the deterministic C++ implementation remain welcome. Start with the README in the snapshot you want to build.
