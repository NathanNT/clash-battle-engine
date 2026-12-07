# Troops

Source: [game_database-18.600.3.zip](../data/game_database-18.600.3.zip), game content 18.600.3 (APK 18.600.5).
Source table: `characters.csv`. Levels below are distinct explicit `VisualLevel` row markers in source order; each source row is a physical CSV row, not a resolved gameplay level. Repeated markers and blank source cells remain unchanged in the archive.
Combat status is per entity and level. Implemented entries use the scoped 16 ms Core combat ruleset and include documented simulator policies.

| Entity | Source ID | Available explicit levels | Combat implementation | Source record |
| --- | --- | --- | --- | --- |
| Apprentice Warden | 4000097 | 1, 2, 3, 4 | Not implemented | `troops/4000097-apprentice-warden-87fff6594c.json` |
| Archer | 4000001 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | [Implemented (policy): 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14](integration/troops/4000001.md) | `troops/4000001-archer-f67f911c0b.json` |
| Azure Dragon | 4000120 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000120-azure-dragon-44976ea1d3.json` |
| Baby Dragon | 4000023 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | Not implemented | `troops/4000023-baby-dragon-df57559a38.json` |
| Balloon | 4000005 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | [Implemented (policy): 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13](integration/troops/4000005.md) | `troops/4000005-balloon-8b0cec837d.json` |
| Barbarian | 4000000 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | [Implemented (policy): 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13](integration/troops/4000000.md) | `troops/4000000-barbarian-5b67a3ccf9.json` |
| Barbarian Kicker | 4000121 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000121-barbarian-kicker-ed6bcde9ef.json` |
| Barcher | 4000101 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000101-barcher-bfe58884da.json` |
| Battle Ram | 4000045 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000045-battle-ram-c798a0ca4f.json` |
| Battle Ram Barbarian | 4000046 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000046-battle-ram-barbarian-d05730e5b8.json` |
| BB Baby Dragon | 4000041 | 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000041-bb-baby-dragon-9f27d907c0.json` |
| BB Bat | 4000043 | 1 | Not implemented | `troops/4000043-bb-bat-7ba2ff294c.json` |
| BB Beta Minion | 4000033 | 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000033-bb-beta-minion-30681d2528.json` |
| BB Bomber | 4000035 | 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000035-bb-bomber-9f30020c1f.json` |
| BB Boxer Giant | 4000034 | 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000034-bb-boxer-giant-41ff425ee2.json` |
| BB Cannon Cart | 4000037 | 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000037-bb-cannon-cart-f9e93931dd.json` |
| BB Drop Ship | 4000038 | 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000038-bb-drop-ship-3ebdb8f631.json` |
| BB Drop Ship Skeleton | 4000040 | 1 | Not implemented | `troops/4000040-bb-drop-ship-skeleton-ef2e0170b6.json` |
| BB Electrofire Wizard | 4000106 | 17, 18, 19, 20 | Not implemented | `troops/4000106-bb-electrofire-wizard-f46966e3c2.json` |
| BB Enraged Bat | 4000105 | 1 | Not implemented | `troops/4000105-bb-enraged-bat-0e657ad30d.json` |
| BB Hog Glider | 4000070 | 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000070-bb-hog-glider-34199917a5.json` |
| BB Hog Rider | 4000071 | 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000071-bb-hog-rider-8f280d78f5.json` |
| BB MovingCannonSecondary | 4000044 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | Not implemented | `troops/4000044-bb-movingcannonsecondary-607852a9f6.json` |
| BB Night Witch | 4000042 | 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000042-bb-night-witch-334ee73c3e.json` |
| BB Power PEKKA | 4000036 | 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000036-bb-power-pekka-6b5cae37df.json` |
| BB Raged Barbarian | 4000031 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000031-bb-raged-barbarian-3a72745d82.json` |
| BB Sneaky Archer | 4000032 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | Not implemented | `troops/4000032-bb-sneaky-archer-d2c3c86d48.json` |
| BB Zappy | 4000107 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | Not implemented | `troops/4000107-bb-zappy-e1b93de74b.json` |
| Bear | 4000124 | 1, 2, 3, 4, 5, 6 | Not implemented | `troops/4000124-bear-765f52391e.json` |
| Big Boy | 4000078 | 1 | Not implemented | `troops/4000078-big-boy-e7e50a30e0.json` |
| BK Equipment Snake | 4000144 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | Not implemented | `troops/4000144-bk-equipment-snake-3d49f487a9.json` |
| Booger | 4000141 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | Not implemented | `troops/4000141-booger-c362939e7c.json` |
| BouncingFrostmite | 4000113 | 1 | Not implemented | `troops/4000113-bouncingfrostmite-ea0f092828.json` |
| Bowler | 4000022 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | Not implemented | `troops/4000022-bowler-01c4b2449b.json` |
| Broom Witch | 4000125 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000125-broom-witch-b5c43a020a.json` |
| COOKIE | 4000118 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000118-cookie-8241238451.json` |
| Defending Builder | 4000088 | 1, 2, 3, 4, 5, 6, 7 | Not implemented | `troops/4000088-defending-builder-365a35fc93.json` |
| Defensive Disarmer | 4000165 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000165-defensive-disarmer-5f1ea0f6ab.json` |
| Defensive Ice Golem | 4000069 | 1, 2, 3, 4, 5, 6, 7, 8, 9 | Not implemented | `troops/4000069-defensive-ice-golem-f269db7b7f.json` |
| Defensive Ice Hound | 4000079 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000079-defensive-ice-hound-746a9cb956.json` |
| Defensive Lava Hound | 4000077 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000077-defensive-lava-hound-7de66b8e10.json` |
| Defensive Meteor Golem | 4000179 | 1, 2, 3 | Not implemented | `troops/4000179-defensive-meteor-golem-4717be6c4c.json` |
| Defensive Meteormite | 4000180 | 1, 2, 3 | Not implemented | `troops/4000180-defensive-meteormite-85a133480e.json` |
| Defensive Super Minion | 4000086 | 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | Not implemented | `troops/4000086-defensive-super-minion-333a423160.json` |
| Defensive Tribal Tag Team | 4000166 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 | Not implemented | `troops/4000166-defensive-tribal-tag-team-e646de3b62.json` |
| Defensive YEETer | 4000164 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | Not implemented | `troops/4000164-defensive-yeeter-f1fced5898.json` |
| DEPRECATED | 4000025 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 | Not implemented | `troops/4000025-deprecated-e58eba8ffd.json` |
| Disarmer | 4000158 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000158-disarmer-aaf74c620f.json` |
| Dragon | 4000008 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000008-dragon-6e4f6da829.json` |
| Dragon Rider | 4000065 | 1, 2, 3, 4, 5, 6 | Not implemented | `troops/4000065-dragon-rider-0018626736.json` |
| Druid | 4000123 | 1, 2, 3, 4, 5, 6 | Not implemented | `troops/4000123-druid-f4d8b9e05c.json` |
| Electro Dragon | 4000059 | 1, 2, 3, 4, 5, 6, 7, 8, 9 | Not implemented | `troops/4000059-electro-dragon-1e633f459a.json` |
| Electro Titan | 4000095 | 1, 2, 3, 4, 5 | Not implemented | `troops/4000095-electro-titan-b102ec7ae7.json` |
| Electromite | 4000148 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000148-electromite-0c3203b6f4.json` |
| Elephant | 4000186 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | Not implemented | `troops/4000186-elephant-0270d2538e.json` |
| Elephant Rider | 4000185 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | Not implemented | `troops/4000185-elephant-rider-1bf2b562b0.json` |
| Event Meteor Golem | 4000167 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000167-event-meteor-golem-ce81052c98.json` |
| Event Meteormite | 4000168 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000168-event-meteormite-e63fe1cc7b.json` |
| Firecracker | 4000119 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000119-firecracker-56b4a41f86.json` |
| Firemite Spawn | 4000149 | 1, 2, 3, 4 | Not implemented | `troops/4000149-firemite-spawn-0af00ff6e7.json` |
| Firemite Spawn_DEF | 4000152 | 1, 2, 3, 4 | Not implemented | `troops/4000152-firemite-spawn-def-6110b5ff1e.json` |
| Furnace | 4000150 | 1, 2, 3, 4 | Not implemented | `troops/4000150-furnace-e5900cc417.json` |
| Furnace_DEF | 4000151 | 1, 2, 3, 4 | Not implemented | `troops/4000151-furnace-def-014a6b6be4.json` |
| Giant | 4000003 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | [Implemented (policy): 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14](integration/troops/4000003.md) | `troops/4000003-giant-da492c1ff3.json` |
| Giant Giant | 4000156 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | Not implemented | `troops/4000156-giant-giant-814d906b73.json` |
| Giant Skeleton | 4000050 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000050-giant-skeleton-651d197406.json` |
| Giant Thrower | 4000122 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000122-giant-thrower-86d8e9c561.json` |
| Goblin | 4000002 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | Not implemented | `troops/4000002-goblin-cf68d4c47a.json` |
| Golden Dragon | 4000060 | 1 | Not implemented | `troops/4000060-golden-dragon-9ef19c3a69.json` |
| Golem | 4000013 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 | Not implemented | `troops/4000013-golem-c2fa9ba5fc.json` |
| Golemite | 4000014 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 | Not implemented | `troops/4000014-golemite-9244fe5378.json` |
| Guardian Assassins | 4000173 | 1 | Not implemented | `troops/4000173-guardian-assassins-06e905570e.json` |
| Guardian Builder | 4000182 | 1 | Not implemented | `troops/4000182-guardian-builder-281331dcfd.json` |
| Guardian Eagle | 4000171 | 1 | Not implemented | `troops/4000171-guardian-eagle-7f0571376e.json` |
| Guardian Giga Inferno | 4000172 | 1 | Not implemented | `troops/4000172-guardian-giga-inferno-d56278d2ce.json` |
| Guardian Logger | 4000183 | 1, 2, 3, 4, 5 | Not implemented | `troops/4000183-guardian-logger-dafa471d4e.json` |
| Guardian Returner | 4000184 | 1 | Not implemented | `troops/4000184-guardian-returner-7522737ffb.json` |
| Guardian Reviver | 4000174 | 1 | Not implemented | `troops/4000174-guardian-reviver-7aa57306c6.json` |
| Guardian Sniffer | 4000181 | 1 | Not implemented | `troops/4000181-guardian-sniffer-c463474d80.json` |
| GW Equipment Lavaloon | 4000128 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 | Not implemented | `troops/4000128-gw-equipment-lavaloon-8babe51d84.json` |
| GW Equipment Lavaloon Pup | 4000129 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 | Not implemented | `troops/4000129-gw-equipment-lavaloon-pup-798921eead.json` |
| Headhunter | 4000082 | 1, 2, 3, 4 | Not implemented | `troops/4000082-headhunter-edb529b393.json` |
| Healer | 4000007 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 | Not implemented | `troops/4000007-healer-452660bf2d.json` |
| Hog Rider | 4000011 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 | Not implemented | `troops/4000011-hog-rider-aa5e61bd7d.json` |
| Hog Wizard | 4000103 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000103-hog-wizard-a61356a39b.json` |
| Ice Golem | 4000058 | 1, 2, 3, 4, 5, 6, 7, 8, 9 | Not implemented | `troops/4000058-ice-golem-aff3de7355.json` |
| Ice Hound | 4000076 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000076-ice-hound-065a80950b.json` |
| Ice Hound Pup | 4000085 | 1 | Not implemented | `troops/4000085-ice-hound-pup-aac88f9d74.json` |
| Ice Minion | 4000130 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000130-ice-minion-941f33f845.json` |
| Ice Wizard | 4000030 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000030-ice-wizard-cb8b5d64a8.json` |
| Icemite | 4000096 | 1 | Not implemented | `troops/4000096-icemite-fc55103b0f.json` |
| Inferno Dragon | 4000063 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | Not implemented | `troops/4000063-inferno-dragon-2612966c1b.json` |
| KANE | 4000157 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | Not implemented | `troops/4000157-kane-c16d40ba28.json` |
| Lava Hound | 4000017 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000017-lava-hound-86bd273705.json` |
| Lava Pup | 4000018 | 1 | Not implemented | `troops/4000018-lava-pup-55e46cfebc.json` |
| Lavaloon | 4000104 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000104-lavaloon-0efa1fac95.json` |
| Lavaloon Pup | 4000108 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000108-lavaloon-pup-187b275972.json` |
| Longshot | 4000169 | 1, 2, 3, 4, 5 | Not implemented | `troops/4000169-longshot-cca21db73a.json` |
| MECHA | 4000067 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000067-mecha-e5df82ab8d.json` |
| Mega COOKIE | 4000145 | 1 | Not implemented | `troops/4000145-mega-cookie-ced720a14d.json` |
| Meteor Golem | 4000177 | 1, 2, 3 | Not implemented | `troops/4000177-meteor-golem-e21901fc4a.json` |
| Meteormite | 4000178 | 1, 2, 3 | Not implemented | `troops/4000178-meteormite-571550d828.json` |
| Miner | 4000024 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | Not implemented | `troops/4000024-miner-7b107931a1.json` |
| Minion | 4000010 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | Not implemented | `troops/4000010-minion-d92e880574.json` |
| MOMMA | 4000090 | 1 | Not implemented | `troops/4000090-momma-c3d280fd43.json` |
| MP Equipment Henchman | 4000146 | 1, 2, 3, 4, 5, 6, 7 | Not implemented | `troops/4000146-mp-equipment-henchman-855e8e22c2.json` |
| Party Wizard | 4000072 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000072-party-wizard-70d4b44328.json` |
| PEKKA | 4000009 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000009-pekka-01b30f3a2f.json` |
| Prototype10 | 4000134 | 1 | Not implemented | `troops/4000134-prototype10-d22031aa23.json` |
| Prototype11 | 4000137 | 1 | Not implemented | `troops/4000137-prototype11-e3eb3c20ac.json` |
| Prototype12 | 4000138 | 1 | Not implemented | `troops/4000138-prototype12-1586ab63e6.json` |
| Prototype13 | 4000139 | 1 | Not implemented | `troops/4000139-prototype13-aba0628a64.json` |
| Prototype14 | 4000140 | 1 | Not implemented | `troops/4000140-prototype14-ac2cb17400.json` |
| Prototype15 | 4000153 | 1 | Not implemented | `troops/4000153-prototype15-762c7b3a06.json` |
| Prototype16 | 4000154 | 1 | Not implemented | `troops/4000154-prototype16-e7923a5450.json` |
| Prototype17 | 4000155 | 1 | Not implemented | `troops/4000155-prototype17-82f590ddab.json` |
| Prototype3 | 4000093 | 1 | Not implemented | `troops/4000093-prototype3-07edb0c6f2.json` |
| Prototype4 | 4000111 | 1 | Not implemented | `troops/4000111-prototype4-2ac92f834c.json` |
| Prototype5 | 4000112 | 1 | Not implemented | `troops/4000112-prototype5-45b050c91c.json` |
| Prototype6 | 4000114 | 1 | Not implemented | `troops/4000114-prototype6-a7f99c7ecb.json` |
| Prototype7 | 4000115 | 1 | Not implemented | `troops/4000115-prototype7-3f735511c3.json` |
| Prototype8 | 4000131 | 1 | Not implemented | `troops/4000131-prototype8-51f99cdc12.json` |
| Prototype9 | 4000133 | 1 | Not implemented | `troops/4000133-prototype9-fefeab4349.json` |
| Pumpkin Barbarian Armored | 4000048 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000048-pumpkin-barbarian-armored-4e980da0d9.json` |
| Pumpkin Barbarian Bare | 4000049 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000049-pumpkin-barbarian-bare-067877c330.json` |
| Ram Rider | 4000094 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000094-ram-rider-7d27d551e6.json` |
| Reborn KANE | 4000162 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | Not implemented | `troops/4000162-reborn-kane-a05b51ee46.json` |
| Rider | 4000187 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | Not implemented | `troops/4000187-rider-64e9512a29.json` |
| Rocket Balloon | 4000057 | 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000057-rocket-balloon-ac556226f8.json` |
| Root Rider | 4000110 | 1, 2, 3, 4 | Not implemented | `troops/4000110-root-rider-bc7bcc877d.json` |
| Royal Ghost | 4000047 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000047-royal-ghost-1851be89de.json` |
| Ruin Knight | 4000127 | 1, 2, 3, 4 | Not implemented | `troops/4000127-ruin-knight-380ba006e2.json` |
| Ruin Witch | 4000109 | 1, 2, 3, 4 | Not implemented | `troops/4000109-ruin-witch-a0b7c48de6.json` |
| Ruin Witch_DEF | 4000192 | 1, 2, 3, 4 | Not implemented | `troops/4000192-ruin-witch-def-898e30e44b.json` |
| Skeleton | 4000016 | 1, 2 | Not implemented | `troops/4000016-skeleton-ecd66e5ef1.json` |
| Skeleton Barrel | 4000061 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000061-skeleton-barrel-ac05f50253.json` |
| Smasher | 4000170 | 1, 2, 3, 4, 5 | Not implemented | `troops/4000170-smasher-6af2f1b1db.json` |
| Snake | 4000143 | 1 | Not implemented | `troops/4000143-snake-28bc242b1c.json` |
| Snake Barrel | 4000142 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000142-snake-barrel-fcfeb7db08.json` |
| Sneaky Goblin | 4000055 | 5, 6, 7, 8, 9, 10 | Not implemented | `troops/4000055-sneaky-goblin-d3815dd0df.json` |
| Spell Bat | 4000068 | 1 | Not implemented | `troops/4000068-spell-bat-e06d4ddb7b.json` |
| Spell Shielded Skeleton | 4000073 | 1 | Not implemented | `troops/4000073-spell-shielded-skeleton-163b5a881b.json` |
| Spell Unshielded Skeleton | 4000074 | 1 | Not implemented | `troops/4000074-spell-unshielded-skeleton-68982b0348.json` |
| Super Archer | 4000027 | 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | Not implemented | `troops/4000027-super-archer-76cc1109c3.json` |
| Super Barbarian | 4000026 | 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000026-super-barbarian-d757f0686e.json` |
| Super Bowler | 4000080 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | Not implemented | `troops/4000080-super-bowler-27524c9791.json` |
| Super Dragon | 4000081 | 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000081-super-dragon-9072fb7ace.json` |
| Super Giant | 4000029 | 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | Not implemented | `troops/4000029-super-giant-0e73ce5fdf.json` |
| Super Hog | 4000099 | 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 | Not implemented | `troops/4000099-super-hog-6a9b5cdadb.json` |
| Super Hog Rider | 4000098 | 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 | Not implemented | `troops/4000098-super-hog-rider-3abdddc460.json` |
| Super Miner | 4000056 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | Not implemented | `troops/4000056-super-miner-3ee24e16ac.json` |
| Super Minion | 4000084 | 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | Not implemented | `troops/4000084-super-minion-c51818ccb4.json` |
| Super Rider | 4000100 | 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 | Not implemented | `troops/4000100-super-rider-ce39df7adf.json` |
| Super Valkyrie | 4000064 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | Not implemented | `troops/4000064-super-valkyrie-77a610d101.json` |
| Super Wall Breaker | 4000028 | 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | Not implemented | `troops/4000028-super-wall-breaker-79b617c825.json` |
| Super Witch | 4000066 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000066-super-witch-08139aa31d.json` |
| Super Wizard | 4000083 | 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | Not implemented | `troops/4000083-super-wizard-e41aa2cef2.json` |
| Super Yeti | 4000147 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000147-super-yeti-580da6adb2.json` |
| Tax Collector | 4000136 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000136-tax-collector-c304ef039a.json` |
| Thrower | 4000132 | 1, 2, 3, 4 | Not implemented | `troops/4000132-thrower-b55a40f174.json` |
| Tiny Totem | 4000193 | 1, 2, 3, 4 | Not implemented | `troops/4000193-tiny-totem-de8d37e7a9.json` |
| Totem | 4000175 | 1, 2, 3, 4 | Not implemented | `troops/4000175-totem-aa7025bad2.json` |
| Totem Thrower | 4000194 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | Not implemented | `troops/4000194-totem-thrower-e8ca203ce1.json` |
| Trap Air Skeleton | 4000021 | 1, 2 | Not implemented | `troops/4000021-trap-air-skeleton-6cc0e036f5.json` |
| Trap Minion | 4000020 | 1 | Not implemented | `troops/4000020-trap-minion-178f14b153.json` |
| Trap Skeleton | 4000019 | 1, 2 | Not implemented | `troops/4000019-trap-skeleton-e78bcb1ec8.json` |
| Tribal Tag Team | 4000163 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | Not implemented | `troops/4000163-tribal-tag-team-989b19b69c.json` |
| Tutorial Barbarian | 4000089 | 1 | Not implemented | `troops/4000089-tutorial-barbarian-435214ba89.json` |
| Tutorial Goblin | 4000039 | 1 | Not implemented | `troops/4000039-tutorial-goblin-5f49035c44.json` |
| Undead Wrestler Big Boy | 4000191 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | Not implemented | `troops/4000191-undead-wrestler-big-boy-cdc41f4ed2.json` |
| UndeadWrestler | 4000190 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | Not implemented | `troops/4000190-undeadwrestler-8630f79f14.json` |
| Unused2 | 4000160 | 1 | Not implemented | `troops/4000160-unused2-8795bcb0df.json` |
| Unused3 | 4000161 | 1 | Not implemented | `troops/4000161-unused3-b00c055a7f.json` |
| Unused4 | 4000176 | 1 | Not implemented | `troops/4000176-unused4-2f3cea53a2.json` |
| Valkyrie | 4000012 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | Not implemented | `troops/4000012-valkyrie-7e9d628210.json` |
| Wall Breaker | 4000004 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | Not implemented | `troops/4000004-wall-breaker-08f2af20c9.json` |
| Witch | 4000015 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000015-witch-7dd61ab7d5.json` |
| Witch Golem | 4000102 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000102-witch-golem-cf85ac30fd.json` |
| Witch Golem Big Boy | 4000117 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000117-witch-golem-big-boy-2ed1df16e7.json` |
| Witch Golem Skeleton | 4000116 | 1 | Not implemented | `troops/4000116-witch-golem-skeleton-17bc3bb6be.json` |
| Witch Spirit | 4000126 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | Not implemented | `troops/4000126-witch-spirit-08dc2b0ab6.json` |
| Wizard | 4000006 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14 | [Implemented (policy): 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12](integration/troops/4000006.md); unsupported: 13, 14 | `troops/4000006-wizard-084f59f19d.json` |
| YEETer | 4000159 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | Not implemented | `troops/4000159-yeeter-3c64b76df5.json` |
| Yeti | 4000053 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000053-yeti-5d39359e1c.json` |
| Yetimite | 4000054 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `troops/4000054-yetimite-80df5a5726.json` |
