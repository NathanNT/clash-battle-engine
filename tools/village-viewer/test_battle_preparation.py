"""What a village and an army need before the engine plays them as the game would. Bundled villages only."""

import json
import unittest
from pathlib import Path

import serve
from armies import DATABASE
from local_replay import ROOT, build_replay

VILLAGES = ROOT / "examples/villages"
HERO_HALL, STATION, CANNON, MORTAR, TOWN_HALL = 1_000_071, 1_000_097, 1_000_008, 1_000_013, 1_000_001
SUPER_BARBARIAN, BARBARIAN, DRAGON, GIANT, SUPER_WIZARD = 4_000_026, 4_000_000, 4_000_008, 4_000_003, 4_000_083
SIEGE_BARRACKS, PEKKA, WARDEN = 4_000_075, 4_000_009, 28_000_002


class LinuxPathTests(unittest.TestCase):
    def test_worker_paths_are_linux_paths_on_every_system(self):
        from linux_runtime import local_worker_command
        self.assertFalse([part for part in local_worker_command("wsl") if "\\" in part])


@unittest.skipUnless((DATABASE / "manifest.json").is_file(), "Requires the prepared game database")
class BattlePreparationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from composition_library import CompositionLibrary
        cls.sprites = serve.Sprites(None, None)
        cls.library = CompositionLibrary(Path("no-saved-armies"), cls.sprites)

    def test_squad_laboratory_levels(self):
        from composition_library import with_troop_levels
        from live_battle import LiveOrders
        from localization import MessageError
        titan, squad = 4_000_095, 4_000_204
        self.assertEqual(self.library.groups["squads"][squad]["spaceByLevel"][3], 44)
        army = {"format_version": 2, "squads": [{"id": squad, "level": 3, "count": 2}]}
        custom = with_troop_levels(army, self.library, {PEKKA: 12, titan: 4})

        def upgrades(document, th=19):
            avatar = {}
            LiveOrders(document, self.library, squads=True).populate(avatar, army_town_hall=th)
            rows = avatar["unit_upgrades"]
            self.assertEqual(len(rows), len({row["id"] for row in rows}))
            return {row["id"]: row["cnt"] + 1 for row in rows}

        self.assertEqual(upgrades(custom), {squad: 3, PEKKA: 12, titan: 4})
        self.assertEqual(upgrades(custom, None), upgrades(custom))
        self.assertEqual(upgrades(army), {squad: 3, PEKKA: 14, titan: 6})
        custom["units"] = [{"id": PEKKA, "level": 10, "count": 1}]
        self.assertEqual(upgrades(custom)[PEKKA], 12)
        ordinary = {**custom, "laboratory": {str(titan): 4}}
        self.assertEqual(upgrades(ordinary)[PEKKA], 10)
        self.assertEqual(upgrades(with_troop_levels(custom, self.library, {PEKKA: 11}))[PEKKA], 11)
        for invalid in ({titan: 7}, {titan: True}, {GIANT: 1}):
            with self.assertRaises(MessageError):
                with_troop_levels(army, self.library, invalid)
        with self.assertRaises(MessageError):
            upgrades(custom, 10)

    def test_balloon_shared_across_squads(self):
        from composition_library import with_troop_levels
        from live_battle import LiveOrders
        army = {"format_version": 2, "squads": [{"id": key, "level": 3, "count": 1}
                                                  for key in (4_000_199, 4_000_203)]}
        balloon = 4_000_005
        custom = with_troop_levels(army, self.library, {balloon: 8})
        avatar = {}
        LiveOrders(custom, self.library, squads=True).populate(avatar, army_town_hall=19)
        self.assertEqual([r["cnt"] for r in avatar["unit_upgrades"] if r["id"] == balloon], [7])
        self.assertEqual(avatar["units"], [{"id": row["id"], "cnt": 1} for row in army["squads"]])

    def battle(self, village, *, units=((GIANT, 5),), heroes=(), sieges=(), castle=None, mode="max", warden=None, server_settings=None, **options):
        from defense_profile import defense_for_replay, fill_defenses
        from live_battle import LiveOrders
        path, = VILLAGES.glob(f"{village}*.json")
        town_hall = int(path.stem.split("-")[0][2:])
        plan, scene = serve.saved_scene(path, path.stat().st_mtime_ns, town_hall, mode, options.pop("seed", None), options.pop("progress", None),
                                             self.sprites, **options)
        groups = self.library.groups
        scene = fill_defenses(scene, groups)
        profile = None
        if castle:
            place = next(item["id"] for item in scene["objects"] if (item.get("defense") or {}).get("role") == "castle")
            profile = {"format_version": 1, "placements": {str(place): castle}}
        top = lambda group, key: max(groups[group][key]["levels"])      # noqa: E731
        army = {"format_version": 2, "spells": [], "squads": [], "units": [{"id": key, "count": count, "level": top("units", key)} for key, count in units],
                "sieges": [{"id": key, "count": 1, "level": top("sieges", key)} for key in sieges],
                "heroes": [{"id": key, "level": 1, "equipment": [], "pet": None} for key in heroes]}
        orders = LiveOrders(army, self.library, None, equipment_town_hall=town_hall, warden=warden)
        return build_replay(plan, scene, army, defense=defense_for_replay(profile, scene, groups), library=self.library, live_orders=orders,
                            server_settings=server_settings)[0]

    @staticmethod
    def rows(document, source):
        return [row for row in document["level"]["buildings"] if row["data"] == source]

    def test_a_layout_with_hero_altars_sends_its_heroes(self):
        for village, heroes in (("th8", 1), ("th10", 2)):
            document = self.battle(village)
            hall, = self.rows(document, HERO_HALL)
            self.assertEqual(hall["numHeroes"], heroes)
            self.assertEqual(len(document["defender"]["hero_upgrade"]), heroes)
            self.assertEqual(len(document["level"]["heroFlags"]), heroes)

    def test_a_current_layout_is_left_alone(self):
        from older_layouts import playable
        path, = VILLAGES.glob("th16-*.json")
        jcl = serve.to_jcl(json.loads(path.read_bytes()))
        self.assertIs(playable(jcl, 16), jcl)

    def test_the_crafting_station_holds_a_defense(self):
        for options in ({}, {"mode": "progress", "seed": 1, "progress": 50}):
            station, = self.rows(self.battle("th15", **options), STATION)
            self.assertEqual(len(station["m_archetypes"][0]["m_modules"]), 3)

    def test_geared_up_defenses_keep_their_second_mode(self):
        self.assertEqual(sum(row.get("attack_mode", False) for row in self.rows(self.battle("th14"), CANNON)), 1)
        self.assertEqual(sum(row.get("attack_mode", False) for row in self.rows(self.battle("th14"), MORTAR)), 1)

    def test_the_town_hall_19_keeps_its_troop(self):
        document = self.battle("th19-2f03efe41b696c5f")
        hall, = self.rows(document, TOWN_HALL)
        self.assertEqual(hall["building_variant"], {"0": 119_000_000})

    def test_a_complete_village_may_be_supercharged(self):
        charged = lambda **options: [row for row in self.battle("th18-9117ac9f11d4cb08", **options)["level"]["buildings"]      # noqa: E731
                                     if row.get("m_currentMiniLevel", -1) >= 0]
        self.assertEqual(charged(), [])
        self.assertGreater(len(charged(supercharge=2)), 10)

    def test_castle_troops_play_the_level_that_was_asked(self):
        units = self.battle("th16", castle=[{"id": SUPER_WIZARD, "count": 1, "level": max(self.library.groups["units"][SUPER_WIZARD]["levels"])}])["defender"]["alliance_units"]
        rows = len(self.library.groups["units"][SUPER_WIZARD]["levels"])
        self.assertEqual(units, [{"id": SUPER_WIZARD, "cnt": 1, "lvl": rows - 1 - 4}])

    def test_troops_that_are_not_cards_have_a_laboratory_level(self):
        upgrades = {row["id"]: row["cnt"] for row in self.battle("th17", units=((SUPER_BARBARIAN, 5),), sieges=(SIEGE_BARRACKS,))["attacker"]["unit_upgrades"]}
        self.assertGreater(upgrades[BARBARIAN], 5)
        self.assertGreater(upgrades[PEKKA], 5)

    def test_the_warden_follows_the_army_unless_told_otherwise(self):
        flying, ground = ((DRAGON, 5),), ((GIANT, 5),)
        for units, warden, modes in ((flying, None, [WARDEN]), (ground, None, []), (ground, "air", [WARDEN]), (flying, "ground", [])):
            document = self.battle("th15", units=units, heroes=("Grand Warden",), warden=warden)
            self.assertEqual([row["id"] for row in document["attacker"]["hero_modes"]], modes)

    def test_server_settings_are_written_only_when_given(self):
        self.assertEqual(self.battle("th16")["globals"]["KillSwitches"], {})
        self.assertEqual(self.battle("th16", server_settings={"a setting": 12})["globals"]["KillSwitches"], {"a setting": 12})

    def test_the_king_has_his_own_equipment_before_the_blacksmith(self):
        self.assertEqual(len(self.battle("th7", heroes=("Barbarian King",))["attacker"]["character_item_claimed"]), 2)


if __name__ == "__main__":
    unittest.main()
