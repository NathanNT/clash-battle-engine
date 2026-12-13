"""Static presentation contract, including optional local replay coverage checks."""

import io
import json
import unittest
from pathlib import Path
from unittest.mock import patch

from battle_catalogue import DECODED, build_battle_catalogue, shot_sources
from battle_signals import BattleSignals, replay_signals, signal_catalogue


class CatalogueTests(unittest.TestCase):
    def setUp(self):
        self.decoded = Path("decoded")
        self.files = {}
        self.enterContext(patch.object(Path, "is_file", lambda path: path in self.files))
        self.enterContext(patch.object(Path, "open", lambda path, **_: io.StringIO(self.files[path])))

    def table(self, name, rows):
        self.files[self.decoded / "logic" / f"{name}.csv.decoded"] = rows

    def test_missing_tables_are_optional(self):
        self.assertEqual(build_battle_catalogue(self.decoded), {"actors": {}, "projectiles": {}, "spells": {}})
        self.assertEqual(shot_sources(self.decoded), {"sources": {}, "summons": {}})

    def test_motion_orders_only_apply_once_and_exclude_passive_equipment(self):
        hero = 28_000_004
        document = {"attacker": {"character_item_equipped_characters": [
            {"s": hero, "f": 90_000_013}, {"s": hero, "f": 90_000_040}],
            "character_item_upgrades": [{"id": 90_000_013, "cnt": 26}]}, "cmd": [{}] * 4}
        catalogue = ({"Royal Champion": hero}, {hero: 2500, 4_000_005: 500}, {1: 3000}, {90_000_013})
        with patch("battle_signals.signal_catalogue", return_value=catalogue):
            events = BattleSignals(document)
            for status in ("queued", "unconfirmed", "rejected"):
                events.add({"kind": "hero", "sourceId": hero, "tick": 1, "status": status}, {})
            events.add({"kind": "troop", "sourceId": 4_000_005, "tick": 3}, {"c": {"a": True}})
            self.assertEqual(events.spent, 0)
            orders = [{"kind": "hero", "sourceId": "Royal Champion", "tick": 4},
                      {"kind": "troop", "sourceId": 4_000_005, "tick": 5},
                      {"kind": "hero_ability", "sourceId": hero, "tick": 6},
                      {"kind": "hero_ability", "sourceId": hero, "tick": 7}]
            for order in orders:
                events.add({**order, "status": "applied"}, {})
            self.assertEqual(events.snapshot(), {"powers": {hero: [6, [[90_000_013, 27]]]}, "wake": {1: 5}})
            self.assertEqual(replay_signals(document, orders), events.snapshot())

    def test_projectile_candidates_preserve_multiple_owners_and_summons(self):
        self.table("projectiles", "Name\nString\nRock\nBolt\n")
        self.table("buildings", "Name,Projectile,AltProjectile\nString,String,String\n"
                   "Tower,Rock,Bolt\n,Rock,\nOther,Bolt,\n")
        self.table("characters", "Name,GlobalID,Projectile,SummonTroop\nString,int,String,String\n"
                   "Caster,4000015,Bolt,Child\nChild,4000016,,\n")
        self.table("heroes", "Name,Projectile\nString,String\nUnused,\nQueen,Bolt\n")
        sources = shot_sources(self.decoded)
        self.assertEqual(sources["sources"][6_000_000], {"buildings": ["Tower"]})
        self.assertEqual(sources["sources"][6_000_001],
                         {"buildings": ["Tower", "Other"], "actors": [4_000_015, 28_000_001]})
        self.assertEqual(sources["summons"], {4_000_015: 4_000_016})

    def test_registry_ids_include_hidden_groups_and_preserve_visual_levels(self):
        self.table("characters", "Name,GlobalID,VisualLevel,IsFlying,Speed,Animation\n"
                   "String,int,int,boolean,int,String\nExample,4000057,5,TRUE,300,First\n"
                   ",,6,,,Second\nGroup,4000000,1,,,\n")
        self.table("heroes", "Name,VisualLevel,IsFlying,HasAltMode,AltModeFlying,Deprecated,DefaultSkin\n"
                   "String,int,boolean,boolean,boolean,boolean,String\nUnused,1,FALSE,,,TRUE,\n"
                   ",2,,,,,\nDual,1,FALSE,TRUE,TRUE,,Default\n")
        self.table("pets", "Name,TroopLevel,IsFlying\nString,int,boolean\nBird,1,TRUE\nEgg,1,FALSE\n")
        self.table("skins", "Name,Animation,AltAnimation\nString,String,String\nDefault,First,Second\n")
        self.files[self.decoded / "client/animations.csv.decoded"] = (
            "First,,\n,Name,HasDirections\n,String,boolean\n,walk,TRUE\n"
            "Second,,\n,Name,Scale\n,String,int\n,attack,100\n,menu,80\n")
        actors = build_battle_catalogue(self.decoded)["actors"]
        self.assertEqual(actors[4_000_057], {"kind": "troop", "visualLevels": [5, 6], "speed": 300,
                                           "flying": True, "poses": ["attack", "walk"]})
        self.assertNotIn("flying", actors[4_000_000])
        self.assertEqual(actors[28_000_001], {"kind": "hero", "visualLevels": [1], "flying": False,
                                             "altFlying": True, "poses": ["attack", "walk"]})
        self.assertTrue(actors[73_000_000]["flying"])
        self.assertFalse(actors[73_000_001]["flying"])

    def test_missing_projectile_hints_stay_unknown_and_zero_is_distinct(self):
        self.table("projectiles", "Name,IsBallistic,StartHeight,BallisticHeight,Scale,FixedTravelTime\n"
                   "String,boolean,int,int,int,int\nUnrecognized,,,,,\n"
                   "X-Bow Projectile,FALSE,97,0,100,0\nCommandTower Barrel4,TRUE,215,550,120,2200\n")
        shots = build_battle_catalogue(self.decoded)["projectiles"]
        self.assertEqual(shots[6_000_000], {"family": "unknown"})
        self.assertEqual(shots[6_000_001], {"family": "bolt", "ballistic": False, "scale": 1,
                                           "startHeight": .97, "arcHeight": 0})
        self.assertEqual(shots[6_000_002], {"family": "mortar", "ballistic": True, "scale": 1.2,
                                           "startHeight": 2.15, "arcHeight": 5.5, "fixedMs": 2200})

    def test_spells_and_actor_exclusions_are_hints_without_side_assignment(self):
        self.table("spells", "Name,GlobalID,ImmunitySiegeMachines,PoisonAffectAir,BoostDefenders,DoesNotAffectOwner\n"
                   "String,int,boolean,boolean,boolean,boolean\nArea,26000030,TRUE,FALSE,TRUE,TRUE\n")
        self.table("characters", "Name,GlobalID,ImmuneToHealing,ProductionBuilding\n"
                   "String,int,boolean,String\nMachine,4000052,TRUE,Siege Workshop\nGuard,4000169,,\n")
        self.table("guardians", "Name,CharacterDatas\nString,String\nDefender,Guard\n")
        data = build_battle_catalogue(self.decoded)
        self.assertEqual(data["spells"][26_000_030], {"immune": ["siege"], "boostDefenders": True,
                                                     "excludeOwner": True, "poisonAir": False})
        self.assertEqual(data["actors"][4_000_052], {"kind": "siege", "immuneHealing": True})
        self.assertTrue(data["actors"][4_000_169]["guardian"])


@unittest.skipUnless((DECODED / "logic/characters.csv.decoded").is_file(), "Local extract unavailable")
class LocalReplayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalogue = build_battle_catalogue()

    def test_build_19_32_4(self):
        actors, spells, shots = (self.catalogue[key] for key in ("actors", "spells", "projectiles"))
        self.assertEqual(actors[4_000_026]["visualLevels"][0], 5)
        self.assertFalse(actors[28_000_002]["flying"])
        self.assertTrue(actors[28_000_002]["altFlying"])
        self.assertTrue(actors[4_000_141]["flying"])
        self.assertFalse(actors[4_000_144]["flying"])
        self.assertTrue(actors[73_000_004]["flying"])
        self.assertFalse(actors[73_000_005]["flying"])
        self.assertTrue(actors[4_000_169]["guardian"])
        self.assertIn("siege", spells[26_000_002]["immune"])
        self.assertIn("hero", spells[26_000_070]["immune"])
        for index, family in ((45, "heal"), (214, "heal"), (231, "frost"), (14, "arrow"), (59, "bolt"),
                              (233, "cannon"), (76, "wind"), (354, "fire"), (307, "missile"),
                              (357, "mortar"), (463, "magic")):
            self.assertEqual(shots[6_000_000 + index]["family"], family)
        self.assertEqual(shots[6_000_370]["fixedMs"], 2200)
        self.assertEqual(json.loads(json.dumps(actors))["28000002"], actors[28_000_002])

    def test_bundled_attack_uses_known_actor_types(self):
        path = Path(__file__).resolve().parents[2] / "examples/reference-19.32.4/attack.json"
        commands = json.loads(path.read_bytes())["cmd"]
        actors = self.catalogue["actors"]
        self.assertTrue(commands)
        for command in commands:
            source = command["c"]["d"]
            self.assertIn(source, actors)
            self.assertIn("walk", actors[source]["poses"])


class LocalSignalTests(unittest.TestCase):
    @unittest.skipUnless((DECODED / "logic/special_abilities.csv.decoded").is_file(), "local game tables")
    def test_native_gear_and_eagle_weights(self):
        heroes, costs, levels, manual = signal_catalogue()
        self.assertEqual(costs[heroes["Grand Warden"]], 2500)
        self.assertEqual(costs[26_000_002], 1000)
        self.assertEqual(levels[7], 20000)
        self.assertTrue({90_000_004, 90_000_013, 90_000_048} <= manual)
        self.assertTrue({90_000_024, 90_000_032, 90_000_040}.isdisjoint(manual))


if __name__ == "__main__":
    unittest.main()
