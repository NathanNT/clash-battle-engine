# Abilities

Source: [game_database-18.600.3.zip](../data/game_database-18.600.3.zip), game content 18.600.3 (APK 18.600.5).
Source table: `special_abilities.csv`. Levels below are distinct explicit `Level` row markers in source order; each source row is a physical CSV row, not a resolved gameplay level. Repeated markers and blank source cells remain unchanged in the archive.
Combat status is per entity and level. Implemented entries use the scoped 16 ms Core combat ruleset and include documented simulator policies.

`TroopLevel` is shown separately when the source row marks it; it is not inferred from `Level`.

| Entity | Source ID | Available explicit levels | TroopLevel markers | Combat implementation | Source record |
| --- | --- | --- | --- | --- | --- |
| AirBombsAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/airbombsattackability-952ff251b4.json` |
| AirBombsEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/airbombseffectability-0e94c33569.json` |
| AirBombsHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/airbombshpability-614e7014a2.json` |
| AngryJellyAbility | — | 1, 2, 3 | — | Not implemented | `special_abilities/angryjellyability-a59c897982.json` |
| AngryJellyGivenMaster | — | 1, 2, 3 | — | Not implemented | `special_abilities/angryjellygivenmaster-a0e8220242.json` |
| AngrySpellAnger | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/angryspellanger-bac71feb67.json` |
| April25_BLTM_DeployRage | — | 1 | — | Not implemented | `special_abilities/april25-bltm-deployrage-c7e2344aa5.json` |
| April25_BLTM_Respawn | — | 1 | — | Not implemented | `special_abilities/april25-bltm-respawn-7c58178281.json` |
| April25_BLTMDEF_Respawn | — | 1 | — | Not implemented | `special_abilities/april25-bltmdef-respawn-ed259c2f87.json` |
| April25_GTG_DamageRage | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | — | Not implemented | `special_abilities/april25-gtg-damagerage-3582404563.json` |
| April25_RRBL_Special_Projectile | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | — | Not implemented | `special_abilities/april25-rrbl-special-projectile-debc5ea652.json` |
| April25_RRBLDEF_Special_Projectile | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | — | Not implemented | `special_abilities/april25-rrbldef-special-projectile-b2f1000420.json` |
| April25_TBRM_RingOfFire | — | 1 | — | Not implemented | `special_abilities/april25-tbrm-ringoffire-bfc9cdfb96.json` |
| April25_TBRM_Spawns | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 | Not implemented | `special_abilities/april25-tbrm-spawns-45ce76c5d5.json` |
| AQCloningCloak | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/aqcloningcloak-a6f0ce0424.json` |
| AQSpawnSuperArchers | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | 10, 11, 12 | Not implemented | `special_abilities/aqspawnsuperarchers-b24fe5b5d4.json` |
| AQSummonGiantGiant | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | Not implemented | `special_abilities/aqsummongiantgiant-b5c6fa4ea2.json` |
| Archer2Ability | — | 1, 2, 3, 4, 5, 6, 7, 8, 9 | — | Not implemented | `special_abilities/archer2ability-6fbec2bfc2.json` |
| ArcherPuppetInvisibility | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/archerpuppetinvisibility-a5d3c9e09b.json` |
| ArcherQueenAbilityHeal | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23 | — | Not implemented | `special_abilities/archerqueenabilityheal-80b66ede30.json` |
| ArcherQueenAttackFreeze | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27 | — | Not implemented | `special_abilities/archerqueenattackfreeze-36350c414c.json` |
| ArcherQueenExtraDamageWall | — | 1 | — | Not implemented | `special_abilities/archerqueenextradamagewall-28d40b24fc.json` |
| ArcherQueenInvisibility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | — | Not implemented | `special_abilities/archerqueeninvisibility-f494375961.json` |
| ArcherQueenMonolithArrow | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/archerqueenmonolitharrow-9cdf29382d.json` |
| ArcherQueenMonolithArrowMid | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/archerqueenmonolitharrowmid-caf905cd7b.json` |
| ArcherQueenMonolithArrowMin | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/archerqueenmonolitharrowmin-3fbbe2fe44.json` |
| ArcherQueenPierceProjectile | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/archerqueenpierceprojectile-50571ccf89.json` |
| ArcherQueenSpawnArchers | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/archerqueenspawnarchers-49680bd363.json` |
| ArcherQueenSpawnHealers | — | 1, 2, 3, 4, 5, 6, 7 | 4, 5, 6, 7, 8 | Not implemented | `special_abilities/archerqueenspawnhealers-ea68e75cf6.json` |
| Baby Dragon Flaming Sneeze | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/baby-dragon-flaming-sneeze-c60e955f5f.json` |
| BabyDragonBBRageWhenAlone | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/babydragonbbragewhenalone-47ca32e568.json` |
| BabyDragonRageWhenAlone | — | 1 | — | Not implemented | `special_abilities/babydragonragewhenalone-f89ea518d5.json` |
| BarbarianKingAbilityHeal | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23 | — | Not implemented | `special_abilities/barbariankingabilityheal-928adfe512.json` |
| BarbarianKingEarthquakeBoots | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/barbariankingearthquakeboots-e886c10cec.json` |
| BarbarianKingGetsBig | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/barbariankinggetsbig-e21b88b08a.json` |
| BarbarianKingRage | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/barbariankingrage-2d8d93ee89.json` |
| BarbarianKingSpawnBarbarians | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/barbariankingspawnbarbarians-8d559870ec.json` |
| BarbarianKingSpawnOnTakeDamage | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/barbariankingspawnontakedamage-37d52badd2.json` |
| BarbarianKingVampstache | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/barbariankingvampstache-5133b7471c.json` |
| BarcherRageAbility | — | 1 | — | Not implemented | `special_abilities/barcherrageability-7ae308f4b7.json` |
| BarcherRageInvis | — | 1 | — | Not implemented | `special_abilities/barcherrageinvis-3190ac9ec8.json` |
| BarkyPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/barkyplaceholderability-d63695582d.json` |
| Battle Copter Dive 1 | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/battle-copter-dive-1-5f5ea6668f.json` |
| Battle Copter Dive 2 | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/battle-copter-dive-2-10b1db9391.json` |
| Battle Copter Dive 3 | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/battle-copter-dive-3-cc47239d74.json` |
| Battle Machine Electric Hammer 1 | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/battle-machine-electric-hammer-1-f7b3f615b1.json` |
| Battle Machine Electric Hammer 2 | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/battle-machine-electric-hammer-2-012bfbc9dc.json` |
| Battle Machine Electric Hammer 3 | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/battle-machine-electric-hammer-3-8a4a23ef25.json` |
| BattleDrillStunOnSurface | — | 1, 2, 3, 4, 5, 6 | — | Not implemented | `special_abilities/battledrillstunonsurface-0095e68bc8.json` |
| BBGiantBigFirstHit | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/bbgiantbigfirsthit-4986e523db.json` |
| BBHogGliderStunAbility | — | 1, 2 | — | Not implemented | `special_abilities/bbhoggliderstunability-01d909fbee.json` |
| BBWizardPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/bbwizardplaceholderability-23cba7d339.json` |
| Bomber Bouncing Bomb | — | 1, 2, 3, 4, 5, 6, 7, 8, 9 | — | Not implemented | `special_abilities/bomber-bouncing-bomb-fbd2323b00.json` |
| BoostBarbarian | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/boostbarbarian-3ed11d77da.json` |
| BouncingBombAbility | — | 1 | — | Not implemented | `special_abilities/bouncingbombability-cebcd754a0.json` |
| Boxer Giant Block | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/boxer-giant-block-4073302993.json` |
| BulldozerPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/bulldozerplaceholderability-951946e585.json` |
| BulletDragonCharge | — | 1 | — | Not implemented | `special_abilities/bulletdragoncharge-6213bee80b.json` |
| CakeThrowerAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/cakethrowerattackability-a9ea5d7ef0.json` |
| CakeThrowerEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/cakethrowereffectability-e1505e1b58.json` |
| CakeThrowerHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/cakethrowerhpability-84c30419b6.json` |
| Cannon Cart Mortar Mode | — | 1, 2, 3, 4, 5, 6, 7, 8 | — | Not implemented | `special_abilities/cannon-cart-mortar-mode-da566561eb.json` |
| Capital PEKKA Overcharge | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/capital-pekka-overcharge-a73afe5bd1.json` |
| CapitalArcherAbility | — | 1 | — | Not implemented | `special_abilities/capitalarcherability-08153a543c.json` |
| CapitalBarbarianAbility | — | 1 | — | Not implemented | `special_abilities/capitalbarbarianability-c85baf0935.json` |
| CapitalHogGliderStunAbility | — | 1 | — | Not implemented | `special_abilities/capitalhoggliderstunability-16aaf63ab7.json` |
| CapitalInfernoDragonPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/capitalinfernodragonplaceholderability-a2e830b074.json` |
| CapitalRocketBallonAbility | — | 1 | — | Not implemented | `special_abilities/capitalrocketballonability-b481b01112.json` |
| CapitalSuperDragonPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/capitalsuperdragonplaceholderability-a7aa2e41b4.json` |
| CapitalSuperGiantPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/capitalsupergiantplaceholderability-e2042cfc88.json` |
| CapitalSuperMinerPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/capitalsuperminerplaceholderability-eea31a55df.json` |
| CapitalSuperWizardPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/capitalsuperwizardplaceholderability-912a50e914.json` |
| Clashmas25BuildingAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | — | Not implemented | `special_abilities/clashmas25buildingability-5ae2ea801a.json` |
| ClonedArcherQueenAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/clonedarcherqueenability-7018e8642b.json` |
| Command Tower Mortar Mode | — | 1 | — | Not implemented | `special_abilities/command-tower-mortar-mode-dabca812f0.json` |
| Command Tower Mortar Mode 2 | — | 1 | — | Not implemented | `special_abilities/command-tower-mortar-mode-2-f54162095b.json` |
| Command Tower Mortar Mode 3 | — | 1 | — | Not implemented | `special_abilities/command-tower-mortar-mode-3-b6143fcf8b.json` |
| Command Tower Mortar Mode 4 | — | 1 | — | Not implemented | `special_abilities/command-tower-mortar-mode-4-5ed6bd99be.json` |
| CrowAbility | — | 1 | — | Not implemented | `special_abilities/crowability-05ef736e64.json` |
| CrusherMortarAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/crushermortarattackability-41fd6ecacd.json` |
| CrusherMortarEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/crushermortareffectability-2f267da614.json` |
| CrusherMortarHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/crushermortarhpability-f693c66e8d.json` |
| DD Electro Attack | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/dd-electro-attack-0724f38d47.json` |
| DD Flaming Attack | — | 1 | — | Not implemented | `special_abilities/dd-flaming-attack-aa3aa838ec.json` |
| DD Flaming Sneeze | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/dd-flaming-sneeze-1bc2f90128.json` |
| DDBlastAbility | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/ddblastability-4365b9e964.json` |
| DebrisTowerTier1 | — | 1, 2, 3 | — | Not implemented | `special_abilities/debristowertier1-21cf40cbcc.json` |
| DebrisTowerTier2 | — | 1, 2, 3 | — | Not implemented | `special_abilities/debristowertier2-d425cbd278.json` |
| DebrisTowerTier3 | — | 1, 2, 3 | — | Not implemented | `special_abilities/debristowertier3-f52bee49ba.json` |
| DebrisTowerTier4 | — | 1, 2, 3 | — | Not implemented | `special_abilities/debristowertier4-356a2975b2.json` |
| DiggyStunOnSurface | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/diggystunonsurface-9f45ef381d.json` |
| DisableAttacking | — | 1 | — | Not implemented | `special_abilities/disableattacking-49e33f8a8b.json` |
| DragonCrownExplodeOnDeath | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/dragoncrownexplodeondeath-831fd38d79.json` |
| DragonCrownRegeneration | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/dragoncrownregeneration-41b6be2f44.json` |
| DragonDukeAbilityHeal | — | 1, 2, 3, 4, 5, 6 | — | Not implemented | `special_abilities/dragondukeabilityheal-486579e587.json` |
| DragonDukeDeadlyDashDirectionOfParent | — | 1 | — | Not implemented | `special_abilities/dragondukedeadlydashdirectionofparent-adcde0c1b6.json` |
| DragonDukeDeadlyDashMapCenter | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/dragondukedeadlydashmapcenter-514f4f6c83.json` |
| DragonDukeDeadlyDashTownHall | — | 1 | — | Not implemented | `special_abilities/dragondukedeadlydashtownhall-0e5198ccf3.json` |
| DragonDukeRageWhenAlone | — | 1 | — | Not implemented | `special_abilities/dragondukeragewhenalone-8322c33d5d.json` |
| DragonScaleReflect | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/dragonscalereflect-25e5d1ba9f.json` |
| Drop Ship Bomb | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/drop-ship-bomb-784a93ae4a.json` |
| Electro Boots Aura | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/electro-boots-aura-ce201a8b25.json` |
| ElectroDragonOnDeath | — | 1, 2, 3, 4, 5, 6, 7, 8, 9 | — | Not implemented | `special_abilities/electrodragonondeath-e3ffa3e6f0.json` |
| ElectromiteStunAbility | — | 1 | — | Not implemented | `special_abilities/electromitestunability-d255b02e66.json` |
| ElectrowlPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/electrowlplaceholderability-d5bb1fe8e5.json` |
| ElephantRiderSummonElephant | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | — | Not implemented | `special_abilities/elephantridersummonelephant-fa4c96ed7e.json` |
| ElephantRiderSummonRider | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | — | Not implemented | `special_abilities/elephantridersummonrider-eb59a8aae1.json` |
| EliteBarbarianAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9 | — | Not implemented | `special_abilities/elitebarbarianability-3136839b58.json` |
| EliteGoblinAbility | — | 1 | — | Not implemented | `special_abilities/elitegoblinability-632f5e69e7.json` |
| EliteValkyrieOnDeath | — | 1 | — | Not implemented | `special_abilities/elitevalkyrieondeath-88f245f18b.json` |
| ElPrimoPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/elprimoplaceholderability-c94346380a.json` |
| EnragedBatAbility | — | 1 | — | Not implemented | `special_abilities/enragedbatability-81cd8c9122.json` |
| FlameSpinnerAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/flamespinnerattackability-1adeaee6a4.json` |
| FlameSpinnerEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/flamespinnereffectability-deebc20fa6.json` |
| FlameSpinnerHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/flamespinnerhpability-08bbf90d8b.json` |
| FlyingFortressOnDeath | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/flyingfortressondeath-4d28aa0364.json` |
| FlyingSpawnerTransformAbility | — | 1 | — | Not implemented | `special_abilities/flyingspawnertransformability-80ac9609d2.json` |
| FootballBounce | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/footballbounce-fc343b4899.json` |
| FreeKick | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | — | Not implemented | `special_abilities/freekick-e08aaf2c64.json` |
| FrostBlast | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/frostblast-d908985905.json` |
| FrostyPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/frostyplaceholderability-cc87e1e678.json` |
| GargoyleSpecialProjectiles | — | 1, 2, 3, 4, 5, 6, 7, 8, 9 | — | Not implemented | `special_abilities/gargoylespecialprojectiles-ba2c29ce1f.json` |
| GingerbreadRam Rider Charge | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | — | Not implemented | `special_abilities/gingerbreadram-rider-charge-fc9ce3319a.json` |
| GrandWardenAbilityHeal | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | — | Not implemented | `special_abilities/grandwardenabilityheal-b950443752.json` |
| GrandWardenFireball | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27 | — | Not implemented | `special_abilities/grandwardenfireball-d17e7bc211.json` |
| GrandWardenHealAura | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/grandwardenhealaura-d312822985.json` |
| GrandWardenInvulnerability | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | — | Not implemented | `special_abilities/grandwardeninvulnerability-5b19db32d4.json` |
| GrandWardenLifeAura | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/grandwardenlifeaura-c9ec273175.json` |
| GrandWardenRageAura | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/grandwardenrageaura-ceb5019442.json` |
| GrandWardenSummonLavaloon | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 | Not implemented | `special_abilities/grandwardensummonlavaloon-16855463d7.json` |
| GraveGolemDeathSummon | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 | — | Not implemented | `special_abilities/gravegolemdeathsummon-ab56e4d319.json` |
| GuardianBuilderRage | — | 1 | — | Not implemented | `special_abilities/guardianbuilderrage-8847597cfb.json` |
| GuardianReviverAbility | — | 1 | — | Not implemented | `special_abilities/guardianreviverability-17fb773d44.json` |
| GWHeroicTorch | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/gwheroictorch-5ead8a2ce1.json` |
| GWHeroicTorchGivenAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/gwheroictorchgivenability-4e59a17168.json` |
| GWPhoenixStick | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/gwphoenixstick-c7acda9f36.json` |
| HeadhunterPoison | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/headhunterpoison-364429de13.json` |
| HeadhunterTowerAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/headhuntertowerattackability-0a60ce3860.json` |
| HeadhunterTowerEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/headhuntertowereffectability-fefb69ad84.json` |
| HeadhunterTowerHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/headhuntertowerhpability-b56247bb95.json` |
| HeroBoosterAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/heroboosterattackability-0c67b38a42.json` |
| HeroBoosterEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/heroboostereffectability-6438e89bf5.json` |
| HeroBoosterHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/heroboosterhpability-ef3c017c07.json` |
| HogWizardPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/hogwizardplaceholderability-b98f3e9d92.json` |
| HookTowerAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/hooktowerattackability-933646f5f2.json` |
| HookTowerEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/hooktowereffectability-6298d07168.json` |
| HookTowerHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/hooktowerhpability-b75cd45892.json` |
| IceBlockSpell | — | 1, 2, 3, 4, 5, 6 | — | Not implemented | `special_abilities/iceblockspell-715f016c47.json` |
| IceGolemOnDeath | — | 1, 2, 3, 4, 5, 6, 7, 8, 9 | — | Not implemented | `special_abilities/icegolemondeath-5612ffdf95.json` |
| IceGolemOnDeathDEF | — | 1, 2, 3, 4, 5, 6 | — | Not implemented | `special_abilities/icegolemondeathdef-23c3dd7023.json` |
| IceHoundOnDeath | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/icehoundondeath-c6616ced35.json` |
| IceHoundOnDeathDEF | — | 1, 2 | — | Not implemented | `special_abilities/icehoundondeathdef-32537ac5e8.json` |
| IceMinionOnDeath | — | 1, 2 | — | Not implemented | `special_abilities/iceminionondeath-eff73f3ac3.json` |
| Immobile | — | 1 | — | Not implemented | `special_abilities/immobile-0248b1f10d.json` |
| InfernoCandleAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/infernocandleattackability-4106cd33a2.json` |
| InfernoCandleEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/infernocandleeffectability-077fb72944.json` |
| InfernoCandleEffectAbility2 | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/infernocandleeffectability2-3da4232da9.json` |
| InfernoCandleEffectAbility3 | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/infernocandleeffectability3-5df6156891.json` |
| InfernoCandleHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/infernocandlehpability-3d99a1f4b3.json` |
| InfernoDragonPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/infernodragonplaceholderability-85a68832d1.json` |
| JumpPetJumpAbility | — | 1 | — | Not implemented | `special_abilities/jumppetjumpability-f6df928e9d.json` |
| LavaLauncherAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/lavalauncherattackability-3ceff651f6.json` |
| LavaLauncherEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/lavalaunchereffectability-9a73a96c04.json` |
| LavaLauncherHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/lavalauncherhpability-d964af0cbd.json` |
| LavaloonPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/lavaloonplaceholderability-20dfb6e8a7.json` |
| LazyLaserAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/lazylaserattackability-8981a4e42b.json` |
| LazyLaserEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/lazylasereffectability-963c6ae364.json` |
| LazyLaserHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/lazylaserhpability-ec0d157cc3.json` |
| LizardPetPoison | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/lizardpetpoison-78ed6238da.json` |
| LNY26BuildingAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | — | Not implemented | `special_abilities/lny26buildingability-359a6a8a94.json` |
| LNY26BuildingDeathAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | — | Not implemented | `special_abilities/lny26buildingdeathability-f72b8496d1.json` |
| LoggerDeathAbility | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/loggerdeathability-f1cea27ab4.json` |
| LogLobberAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/loglobberattackability-7dce4b711c.json` |
| LogLobberEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/loglobbereffectability-5ba20837f1.json` |
| LogLobberHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/loglobberhpability-cf4079c932.json` |
| LootPercentageIncreaseAbility | — | 1 | — | Not implemented | `special_abilities/lootpercentageincreaseability-d1060f15ec.json` |
| MeleeGuardianOnDeath | — | 1 | — | Not implemented | `special_abilities/meleeguardianondeath-893db066bb.json` |
| MeleeGuardianOnHomeDeath | — | 1 | — | Not implemented | `special_abilities/meleeguardianonhomedeath-04fca2650a.json` |
| MinionAttackAbility | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/minionattackability-f1cb6f0ffc.json` |
| MinionDarkCrownAbilityConstantAura | — | 1 | — | Not implemented | `special_abilities/miniondarkcrownabilityconstantaura-725871a257.json` |
| MinionDarkCrownAbilityHighestTier | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/miniondarkcrownabilityhighesttier-711d84f04b.json` |
| MinionDarkCrownAbilityLowestTier | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/miniondarkcrownabilitylowesttier-fdeb3cb2f7.json` |
| MinionDarkCrownAbilityMediumTier | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/miniondarkcrownabilitymediumtier-3316e92ba0.json` |
| MinionPrinceAbilityHeal | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | — | Not implemented | `special_abilities/minionprinceabilityheal-a6ae324aff.json` |
| MinionPrinceStoneSkinAbility | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/minionprincestoneskinability-ae066ccbeb.json` |
| MinionPrinceTrapShieldAbility | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/minionprincetrapshieldability-ae8ddc0b5b.json` |
| MinionSummonAbility | — | 1, 2, 3, 4, 5, 6, 7 | 1, 2, 3, 4, 5, 6, 7 | Not implemented | `special_abilities/minionsummonability-296c6f30ac.json` |
| MountainGolemProjectilesAbility | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/mountaingolemprojectilesability-d6f80cbbbb.json` |
| MovingCannonPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/movingcannonplaceholderability-714645e6c8.json` |
| MPCosmicPortal | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/mpcosmicportal-07cba13fcb.json` |
| MPMeteorStaff | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/mpmeteorstaff-ac936422f9.json` |
| MPTurboStart | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/mpturbostart-003caed3ff.json` |
| Night Witch Bat Bomb | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/night-witch-bat-bomb-66e8ff6b44.json` |
| OnDestroyDeployRage | — | 1 | — | Not implemented | `special_abilities/ondestroydeployrage-7f97114f0e.json` |
| OnDestroySpawnBarbarian | — | 1 | 10 | Not implemented | `special_abilities/ondestroyspawnbarbarian-7db0d438ec.json` |
| PhaseFennecInvis | — | 1, 2, 3 | — | Not implemented | `special_abilities/phasefennecinvis-0948f6a255.json` |
| PhaseFennecInvisGivenMaster | — | 1, 2, 3 | — | Not implemented | `special_abilities/phasefennecinvisgivenmaster-6ecbea4870.json` |
| PhoenixEggInvulnerableAbility | — | 1 | — | Not implemented | `special_abilities/phoenixegginvulnerableability-8c1eb7cd11.json` |
| PhoenixSpawnAbility | — | 1, 2, 3 | — | Not implemented | `special_abilities/phoenixspawnability-e6f6b7b427.json` |
| Power PEKKA Overcharge | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/power-pekka-overcharge-c0a79a220d.json` |
| Prototype2 | — | 1 | — | Not implemented | `special_abilities/prototype2-491e7a234b.json` |
| Prototype3 | — | 1 | — | Not implemented | `special_abilities/prototype3-08c5d23288.json` |
| prototype_bat_heal_witch | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | — | Not implemented | `special_abilities/prototype-bat-heal-witch-42f86c8294.json` |
| prototype_black_witch | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 | — | Not implemented | `special_abilities/prototype-black-witch-f2dd1dd9a4.json` |
| PunchArrow | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/puncharrow-862e6d19c2.json` |
| Ram Rider Charge | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 | — | Not implemented | `special_abilities/ram-rider-charge-401a9c8249.json` |
| RangedGuardianAbility | — | 1 | — | Not implemented | `special_abilities/rangedguardianability-dd3f65f5d9.json` |
| RCElectroRegeneration | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27 | — | Not implemented | `special_abilities/rcelectroregeneration-052d8a4fa5.json` |
| RCEquipSpawnHogs | — | 1, 2, 3, 4, 5, 6, 7 | 5, 6, 7, 8, 9, 10, 12 | Not implemented | `special_abilities/rcequipspawnhogs-ec10be6efa.json` |
| RCProtectiveCloak | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/rcprotectivecloak-7a0fc239b1.json` |
| Regeneration | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27 | — | Not implemented | `special_abilities/regeneration-503382970e.json` |
| RoasterAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/roasterattackability-b408194258.json` |
| RoasterEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/roastereffectability-1c063fc282.json` |
| RoasterHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/roasterhpability-5dfb6cffc4.json` |
| RocketBallonAbility | — | 1 | — | Not implemented | `special_abilities/rocketballonability-0cec76872f.json` |
| RocketSpears | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/rocketspears-578197205c.json` |
| RootRiderPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/rootriderplaceholderability-defa12a681.json` |
| RoyalChampionAbilityHeal | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | — | Not implemented | `special_abilities/royalchampionabilityheal-49b10c2238.json` |
| RoyalChampionElectrifiedShield | — | 1 | — | Not implemented | `special_abilities/royalchampionelectrifiedshield-8d962fc787.json` |
| RoyalChampionHaste | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/royalchampionhaste-8b6386be79.json` |
| RoyalChampionShieldBounce | — | 1, 2, 3, 4, 5, 6, 7 | — | Not implemented | `special_abilities/royalchampionshieldbounce-b4b9443fee.json` |
| RoyalGhostAbility | — | 1 | — | Not implemented | `special_abilities/royalghostability-8c49c0e807.json` |
| SeasonalDefenseAirBombs | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/seasonaldefenseairbombs-4361ba0158.json` |
| SeasonalDefenseCakeThrower | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefensecakethrower-bea86ff574.json` |
| SeasonalDefenseCrusherMortar | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefensecrushermortar-1d793a65df.json` |
| SeasonalDefenseFlameSpinner | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefenseflamespinner-9d32ecffa7.json` |
| SeasonalDefenseFlameSpinnerCombat | — | 1 | — | Not implemented | `special_abilities/seasonaldefenseflamespinnercombat-61379fb620.json` |
| SeasonalDefenseHeadhunterTower | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefenseheadhuntertower-ba22716e58.json` |
| SeasonalDefenseHeroBooster | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefenseherobooster-9b4778e3f1.json` |
| SeasonalDefenseHookTower | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefensehooktower-46c04b5452.json` |
| SeasonalDefenseInfernoCandle | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefenseinfernocandle-f0a1881ac3.json` |
| SeasonalDefenseLavaLauncher | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/seasonaldefenselavalauncher-4d67ac305d.json` |
| SeasonalDefenseLazyLaser | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefenselazylaser-60df6fe56d.json` |
| SeasonalDefenseLazyLaserLvl1 | — | 1 | — | Not implemented | `special_abilities/seasonaldefenselazylaserlvl1-2784317169.json` |
| SeasonalDefenseLazyLaserLvl2 | — | 1 | — | Not implemented | `special_abilities/seasonaldefenselazylaserlvl2-8537ca2dc9.json` |
| SeasonalDefenseLazyLaserLvl3 | — | 1 | — | Not implemented | `special_abilities/seasonaldefenselazylaserlvl3-e50144eec1.json` |
| SeasonalDefenseLogLobber | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefenseloglobber-09b2e68705.json` |
| SeasonalDefenseLogLobberCombat | — | 1 | — | Not implemented | `special_abilities/seasonaldefenseloglobbercombat-7ed6e253e7.json` |
| SeasonalDefenseRoaster | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/seasonaldefenseroaster-1aca77ca7c.json` |
| SeasonalDefenseSlowdownTower | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefenseslowdowntower-248cd9a019.json` |
| SeasonalDefenseSunBeam | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/seasonaldefensesunbeam-f2ef4385c0.json` |
| SiegeCartSpawnSiegeMachine | — | 1, 2, 3, 4, 5 | — | Not implemented | `special_abilities/siegecartspawnsiegemachine-2bba15bf35.json` |
| SiegeMachineAirTroopLauncherSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachineairtrooplauncherselfdestruct-bb2ab743fa.json` |
| SiegeMachineBallonSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachineballonselfdestruct-ae4d52cca2.json` |
| SiegeMachineBattleDrillSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachinebattledrillselfdestruct-a167ac6f9e.json` |
| SiegeMachineCarrierSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachinecarrierselfdestruct-998d3158d2.json` |
| SiegeMachineCatapultSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachinecatapultselfdestruct-297fdbd65b.json` |
| SiegeMachineCommandTowerSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachinecommandtowerselfdestruct-a23cf4b23f.json` |
| SiegeMachineFlyerSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachineflyerselfdestruct-bb6c5f265d.json` |
| SiegeMachineFlyingInvisiSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachineflyinginvisiselfdestruct-f480647039.json` |
| SiegeMachineInvisiSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachineinvisiselfdestruct-a7fe543362.json` |
| SiegeMachineLogLauncherSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachineloglauncherselfdestruct-0ec26ac4b3.json` |
| SiegeMachineRamSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachineramselfdestruct-64ba3853c3.json` |
| SiegeMachineTroopCatapultSelfDestruct | — | 1 | — | Not implemented | `special_abilities/siegemachinetroopcatapultselfdestruct-d81e386121.json` |
| SlowdownTowerAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/slowdowntowerattackability-9a1ef0adb8.json` |
| SlowdownTowerEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/slowdowntowereffectability-fd381b3753.json` |
| SlowdownTowerHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/slowdowntowerhpability-860ca47f2f.json` |
| Sniffer Respawn | — | 1 | — | Not implemented | `special_abilities/sniffer-respawn-c2805593ea.json` |
| SpawnPhoenixEggAbility | — | 1 | — | Not implemented | `special_abilities/spawnphoenixeggability-08993acba4.json` |
| SpringTrapAbilityInfo | — | 1 | — | Not implemented | `special_abilities/springtrapabilityinfo-f6062f05ed.json` |
| StickHorseBoost | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/stickhorseboost-15fb95dbb4.json` |
| SunBeamAttackAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/sunbeamattackability-3cbc93b8b2.json` |
| SunBeamEffectAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/sunbeameffectability-a10b946b1e.json` |
| SunBeamHPAbility | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | — | Not implemented | `special_abilities/sunbeamhpability-14d0540700.json` |
| Super Barbarian Ability | — | 1 | — | Not implemented | `special_abilities/super-barbarian-ability-ab91cc185d.json` |
| SuperArcherPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/superarcherplaceholderability-540211e0d4.json` |
| SuperBowlerPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/superbowlerplaceholderability-d3d5f7742a.json` |
| SuperDragonPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/superdragonplaceholderability-c20957f166.json` |
| SuperGiantPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/supergiantplaceholderability-d7cec880ac.json` |
| SuperHogRiderSummonHog | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | — | Not implemented | `special_abilities/superhogridersummonhog-57c367fda5.json` |
| SuperHogRiderSummonRider | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | — | Not implemented | `special_abilities/superhogridersummonrider-eb464ca6f3.json` |
| SuperMinerPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/superminerplaceholderability-a00c1e92eb.json` |
| SuperMinionSpecialProjectiles | — | 1 | — | Not implemented | `special_abilities/superminionspecialprojectiles-20dd6ba19c.json` |
| SuperMinionSpecialProjectiles_DEF | — | 1 | — | Not implemented | `special_abilities/superminionspecialprojectiles-def-118b860ec8.json` |
| SuperWallBreakerPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/superwallbreakerplaceholderability-575965a751.json` |
| SuperWitchPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/superwitchplaceholderability-fd56410426.json` |
| SuperWizardPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/superwizardplaceholderability-ed83a21102.json` |
| SuperYetiSpawnYetiMites | — | 1, 2, 3, 4, 5, 6, 7, 8 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `special_abilities/superyetispawnyetimites-72282dc8e3.json` |
| TH18EventMeteorDeathDamage | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17 | — | Not implemented | `special_abilities/th18eventmeteordeathdamage-022c5de3b3.json` |
| TH18EventMeteorDisableBuilding | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17 | — | Not implemented | `special_abilities/th18eventmeteordisablebuilding-16d648dfdc.json` |
| THBounceFootball | — | 1 | — | Not implemented | `special_abilities/thbouncefootball-9a2fdc85ab.json` |
| THPierceFootball | — | 1 | — | Not implemented | `special_abilities/thpiercefootball-d2f9eb68f7.json` |
| ThrowIn | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | — | Not implemented | `special_abilities/throwin-c49ad571a5.json` |
| TinyTotemFirstStrike | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/tinytotemfirststrike-6199c9b7c8.json` |
| TinyTotemSpell | — | 1, 2, 3, 4 | — | Not implemented | `special_abilities/tinytotemspell-589ba8a256.json` |
| TorchThrowerBAbility | — | 1 | — | Not implemented | `special_abilities/torchthrowerbability-f970a7b011.json` |
| TrojanHorseAbility | — | 1 | — | Not implemented | `special_abilities/trojanhorseability-15499b1f37.json` |
| UndeadPowerUpConstantAura | — | 1 | — | Not implemented | `special_abilities/undeadpowerupconstantaura-00fdfa08ae.json` |
| UndeadPowerUpHighestTier | — | 1 | — | Not implemented | `special_abilities/undeadpoweruphighesttier-eeed3b40fe.json` |
| UndeadPowerUpLowestTier | — | 1 | — | Not implemented | `special_abilities/undeadpoweruplowesttier-282c6d3f7d.json` |
| UndeadPowerUpMediumTier | — | 1 | — | Not implemented | `special_abilities/undeadpowerupmediumtier-61277bea5f.json` |
| UndeadWrestlerDeathSpawn | — | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18 | — | Not implemented | `special_abilities/undeadwrestlerdeathspawn-62c84a0d97.json` |
| UndeadWrestlerLivesIndicator | — | 1 | — | Not implemented | `special_abilities/undeadwrestlerlivesindicator-26912f66fa.json` |
| UndeadWrestlerRespawn | — | 1 | — | Not implemented | `special_abilities/undeadwrestlerrespawn-57ce2339b7.json` |
| UndeadWrestlerRespawnVisual | — | 1 | — | Not implemented | `special_abilities/undeadwrestlerrespawnvisual-d587674b97.json` |
| UniponyPlaceholderAbility | — | 1 | — | Not implemented | `special_abilities/uniponyplaceholderability-023c974f11.json` |
| UnusedAbility2 | — | 1, 2 | — | Not implemented | `special_abilities/unusedability2-18fca8d398.json` |
| UnusedAbility3 | — | 1, 2 | — | Not implemented | `special_abilities/unusedability3-1cc1505c68.json` |
| UnusedAbility4 | — | 1, 2 | — | Not implemented | `special_abilities/unusedability4-0170b8b0c1.json` |
| UnusedAbility5 | — | 1, 2 | — | Not implemented | `special_abilities/unusedability5-fda411a9f1.json` |
| Wizard Lightning Mode | — | 1, 2, 3 | — | Not implemented | `special_abilities/wizard-lightning-mode-b14d12edf0.json` |
| YetiSpawnYetiMites | — | 1, 2, 3, 4, 5, 6, 7, 8 | 1, 2, 3, 4, 5, 6, 7, 8 | Not implemented | `special_abilities/yetispawnyetimites-3337e7a3b5.json` |
