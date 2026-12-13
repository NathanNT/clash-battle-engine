import copy
import json
import unittest

from armies import DATABASE
from localization import MessageError
from local_replay import BUILD, ROOT, ReplayUnavailable
from recorded_replay import FORMAT, recording_input, recording_inventory, recording_orders, recording_ticks, recording_village
from replay_view import ReplayView, checked_actor_visuals, checked_exits, score_frames


class RecordedReplayTests(unittest.TestCase):
    def setUp(self):
        self.document = json.loads((ROOT / f"examples/reference-{BUILD}/attack.json").read_bytes())

    def test_home_score_ignores_walls_and_counts_each_destroyed_building_once(self):
        placed = {0: (10, 1000001, 0), 1: (11, 1000010, 0), 2: (12, 1000008, 0), 3: (13, 1000009, 0)}
        frames = [{"tick": 4, "destroyed": [[11, True]]},
                  {"tick": 8, "health": [[10, 0, 250]], "destroyed": [[10, True]]},
                  {"tick": 12, "health": [[12, 0, 100]]},
                  {"tick": 16, "destroyed": [[13, True]]}]
        self.assertEqual(score_frames(placed, frames), [[0, 0, 0], [8, 34, 1], [12, 67, 2], [16, 100, 3]])

    def test_observed_exits_have_bounded_ticks_reasons_and_counts(self):
        events = [[8, 501000001, 1], [16, 501000003, 2]]
        self.assertEqual(checked_exits(events, 16), events)
        for rows in (None, [[]], [[17, 7, 1]], [[-1, 7, 1]], [[8, -1, 1]], [[8, 9, 3]],
                     [[8, 9, True]], [[8, 9, 1]] * 4097):
            with self.assertRaises(ReplayUnavailable):
                checked_exits(rows, 16)

    def test_detailed_clock_includes_exact_end_and_transient_summons(self):
        view = ReplayView.parse({"layers": ["actors", "health"], "capture": "timeline", "synchronized": True})
        for end in (1, 7276, 11250):
            ticks = view.ticks([], end, 1536)
            self.assertEqual(ticks, [*range(0, end, 8), end])
            self.assertEqual(ticks, view.actor_ticks(end, 1536))
            self.assertLessEqual(len(ticks), 1536)
        self.assertIn(1320, ticks)
        self.assertEqual(len(ticks), 1408)
        self.assertEqual(len(view.actor_ticks(11250)), 491)

    def test_effects_do_not_force_graphics_on_an_empty_or_final_request(self):
        request = {"layers": [], "capture": "timeline", "effects": True}
        view = ReplayView.parse(request)
        self.assertFalse(view.actor_health)
        self.assertFalse(view.fields)
        self.assertEqual(view.actor_ticks(100, 1536), [])
        request["layers"] = ["actors"]
        self.assertTrue(ReplayView.parse(request).actor_health)
        self.assertFalse(ReplayView.parse({**request, "capture": "final"}).actor_health)
        self.assertFalse(ReplayView.parse({**request, "effects": False}).actor_health)
        with self.assertRaises(MessageError):
            ReplayView.parse({**request, "effects": 1})

    def test_visual_rows_join_by_tick_and_id_and_reject_malformed_values(self):
        sample = [[8, [[101, 4000001, 1024, 1024]]]]
        actor = [101, 0, 3, -1, -1, -1, 1]
        visuals = [[8, [actor]]]
        self.assertEqual(checked_actor_visuals(visuals, sample), visuals)
        for bad in (None, [], [[6, [actor]]], [[8, []]], [[8, [[102, *actor[1:]]]]],
                    [[8, [[101, 5, *actor[2:]]]]], [[8, [actor[:6]]]]):
            with self.assertRaises(ReplayUnavailable):
                checked_actor_visuals(bad, sample)

    def test_browser_samples_share_one_clock_and_fit_the_worker(self):
        view = ReplayView.parse({"layers": ["actors", "destruction"], "capture": "timeline", "synchronized": True})
        for end in (1, 7276, 7665, 7666, 11250):
            ticks = view.ticks(recording_ticks(end), end)
            self.assertEqual(ticks, view.actor_ticks(end))
            self.assertEqual(ticks, sorted(set(ticks)))
            self.assertLessEqual(len(ticks), 512)
            self.assertEqual((ticks[0], ticks[-1]), (0, end))
        self.assertEqual(view.actor_ticks(7276), [*range(0, 7276, 15), 7276])
        self.assertEqual(view.actor_ticks(11250), [*range(0, 11250, 23), 11250])

    def test_visual_clock_keeps_legacy_api_and_skips_unrequested_observations(self):
        request = {"layers": ["health", "actors"], "capture": "timeline"}
        legacy = ReplayView.parse(request)
        self.assertEqual(legacy.ticks([0, 63, 125], 125), [0, 63, 125])
        self.assertEqual(legacy.actor_ticks(125), list(range(0, 126, 25)))
        with self.assertRaises(MessageError):
            ReplayView.parse({**request, "synchronized": 1})
        final = ReplayView.parse({**request, "capture": "final", "synchronized": True})
        self.assertEqual(final.ticks([], 125), [125])
        self.assertEqual(final.actor_ticks(125), [125])
        for layers in ([], ["deployments"], ["actor-health"], ["health"]):
            view = ReplayView.parse({**request, "layers": layers, "synchronized": True})
            self.assertEqual(bool(view.ticks([0, 125], 125)), "health" in layers)
            self.assertEqual(bool(view.actor_ticks(125)), "actor-health" in layers)

    @unittest.skipUnless((DATABASE / "manifest.json").is_file(), "Requires the prepared game database")
    def test_native_recording_is_rendered_with_its_original_ids_and_ticks(self):
        before = copy.deepcopy(self.document)
        document, expected = recording_input(self.document)
        village, placements, _ = recording_village(document)
        hall, = village["village"]["layout"]["objects"]
        row, = document["level"]["buildings"]
        self.assertEqual(hall["record_index"], row["id"])
        self.assertEqual((hall["x"], hall["y"], hall["level_index"]), (row["x"], row["y"], row["lvl"]))
        self.assertEqual(placements[row["id"]], (row["id"], row["data"], row["lvl"]))
        orders = recording_orders(document, {"sieges": {}, "units": {4_000_013: {}}})
        self.assertEqual(orders[0]["tick"], 8)
        self.assertEqual(orders[0]["x"], 10.5)
        self.assertEqual(recording_ticks(3777)[-1], 3777)
        self.assertIsNone(expected)
        self.assertEqual(self.document, before)

    def test_envelope_checks_version_and_keeps_expected_score(self):
        expected = {"stars": 0, "destruction": 0, "finalTick": self.document["end_tick"]}
        envelope = {"format": FORMAT, "version": 1, "build": BUILD, "document": self.document, "result": expected}
        self.assertEqual(recording_input(envelope), (self.document, expected))
        with self.assertRaises(MessageError) as error:
            recording_input({**envelope, "build": "other"})
        self.assertEqual(error.exception.key, "recorded_replay_build")

    @unittest.skipUnless((DATABASE / "manifest.json").is_file(), "Requires the prepared game database")
    def test_recording_omits_retired_home_altars_but_keeps_current_hero_placements(self):
        native_level = self.document["level"]
        hall, = native_level["buildings"]
        hero_hall = {"id": 500_000_100, "data": 1_000_071, "lvl": 0, "x": 35, "y": 20}
        flag = {"id": 507_000_100, "data": 94_000_000, "lvl": 0, "x": 36, "y": 31}
        native_level["buildings"].append(hero_hall)
        native_level["buildings"].extend(
            {"id": 500_000_200 + offset, "data": source, "lvl": 0, "x": offset, "y": 12}
            for offset, source in enumerate((1_000_022, 1_000_025, 1_000_030, 1_000_066))
        )
        native_level["heroFlags"] = [flag]
        before = copy.deepcopy(self.document)

        village, placements, _ = recording_village(self.document)

        self.assertEqual(set(placements), {hall["id"], hero_hall["id"]})
        self.assertEqual([item["record_index"] for item in village["village"]["layout"]["objects"]],
                         [hall["id"], hero_hall["id"], flag["id"]])
        self.assertEqual(self.document, before)

    def test_inventory_keeps_unused_units_and_only_spends_deployments(self):
        unit, spell, hero = 4_000_053, 26_000_002, 28_000_001
        attacker = {"units": [{"id": unit, "cnt": 3}], "unit_upgrades": [{"id": unit, "cnt": 4}],
                    "spells": [{"id": spell, "cnt": 1}], "home_village_hero_line_up": [hero]}
        groups = {"units": {unit: {"nativeLevels": {9: 5}}}, "spells": {spell: {}},
                  "heroes": {"Archer Queen": {}}, "sieges": {}}
        orders = [{"sourceId": unit, "tick": 5}, {"sourceId": unit, "tick": 6, "status": "rejected"},
                  {"sourceId": unit, "tick": 7}, {"kind": "hero", "sourceId": "Archer Queen", "tick": 8},
                  {"kind": "hero_ability", "sourceId": "Archer Queen", "tick": 9}]
        commands = [{"c": {}} for _ in orders]
        commands[2]["c"]["a"] = True

        inventory = recording_inventory({"attacker": attacker, "cmd": commands}, orders, groups)

        self.assertEqual([(row["count"], row["level"]) for row in inventory["roster"]], [(3, 9), (1, 1), (1, 1)])
        self.assertEqual(inventory["spends"], [[5, 0], [8, 1]])

    def test_rejects_an_invalid_placement_or_out_of_range_command(self):
        row, = self.document["level"]["buildings"]
        self.document["level"]["buildings"].append(row.copy())
        with self.assertRaises(MessageError):
            recording_village(self.document)
        self.document["cmd"][0]["c"]["base"]["t"] = self.document["end_tick"] + 1
        with self.assertRaises(MessageError):
            recording_orders(self.document, {"sieges": {}, "units": {4_000_053: {}}})


if __name__ == "__main__":
    unittest.main()
