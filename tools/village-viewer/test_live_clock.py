"""Check timing and recording with a controlled clock and a resident-session double."""

import unittest
from contextlib import contextmanager
from unittest.mock import patch

from serve import LiveOrders
from live_battle import LiveBattle
from localization import MessageError


class Clock:
    now = 100.

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class Pool:
    active = False
    steps = 0
    resets = 0
    accepts = True

    @contextmanager
    def session(self, _):
        assert not self.active
        self.active = True
        try:
            yield self
        finally:
            self.active = False

    def reset(self):
        self.resets += 1

    def live_step(self, tick, commands=(), *, buildings=True, actors=True, actor_health=True, actor_visuals=False):
        self.steps += 1
        state = {"finalTick": tick, "scoreFinalized": False, "contextFinished": False, "stars": 0,
                 "destruction": 0, "simulationMicroseconds": 0, "commandApplied": [self.accepts] * len(commands)}
        if buildings:
            state["frame"] = {"tick": tick, "buildings": []}
        if actors:
            state["actorFrame"] = [tick, []]
            if actor_visuals:
                state.update(actorVisualFrame=[tick, []], actorExits=[])
        return state


class LiveClockTests(unittest.TestCase):
    def setUp(self):
        self.clock, self.pool = Clock(), Pool()
        with patch("armies.troop_info", return_value=("Yeti", 9, True)):
            orders = LiveOrders({"format_version": 1, "units": [{"source_id": 4_000_053, "level": 9, "count": 100}]}, None)
        self.battle = LiveBattle(self.pool, {"end_tick": 11250, "cmd": []}, {}, orders, self.clock)
        self.addCleanup(self.battle.close)

    def test_rejected_first_order_keeps_visuals_and_allows_a_second_order(self):
        pool = Pool()
        pool.actor_visuals_available = True
        battle = LiveBattle(pool, {"end_tick": 11250, "cmd": []}, {}, self.battle.orders,
                            self.clock, actor_visuals=True)
        self.addCleanup(battle.close)
        request = {"action": {"kind": "troop", "source_id": 4_000_053, "x": 1, "y": 1}}
        with patch("live_battle.sleep", self.clock.advance):
            pool.accepts = False
            rejected = battle.step(request)
            self.assertEqual((rejected["status"], rejected["tick"]), ("preparing", 0))
            self.assertEqual(rejected["actorExits"], [])
            self.assertEqual(rejected["actorVisuals"], [])
            self.assertFalse(battle.document["cmd"])
            pool.accepts = True
            accepted = battle.step(request)
            self.assertEqual((accepted["status"], accepted["tick"]), ("running", 1))

    def test_fast_commands_respect_tick_boundaries(self):
        with patch("live_battle.sleep", self.clock.advance):
            for _ in range(50):
                self.battle.step({"action": {"kind": "troop", "source_id": 4_000_053, "x": 1, "y": 1}})
        self.assertAlmostEqual(self.clock.now, 100.8)
        self.assertEqual(self.battle.tick, 50)
        self.assertEqual([entry["c"]["base"]["t"] for entry in self.battle.document["cmd"]], list(range(50)))

    def test_hold_deploys_at_native_ticks_and_uses_the_latest_tile(self):
        source = 4_000_053
        with patch("live_battle.sleep", self.clock.advance):
            first = self.battle.step({"hold": {"source_id": source, "x": 1, "y": 1}})
        self.assertTrue(first["holding"])
        self.assertEqual(first["remaining"][0]["count"], 99)
        self.clock.advance(.390)
        self.battle.step({"hold": {"x": 2, "y": 1}})
        self.assertEqual(len(self.battle.document["cmd"]), 1)
        self.clock.advance(.290)
        advanced = self.battle.step({"hold": {"x": 2, "y": 1}})
        self.assertEqual([(event["tick"], event["x"]) for event in advanced["events"]],
                         [(0, 1.5), (26, 2.5), (34, 2.5), (42, 2.5)])
        self.clock.advance(.2)
        stopped = self.battle.step({"hold": None})
        self.assertFalse(stopped["holding"])
        self.assertEqual(stopped["remaining"][0]["count"], 96)
        self.clock.advance(.5)
        self.battle.advance(self.clock())
        self.assertEqual(len(self.battle.document["cmd"]), 4)

    def test_hold_counts_simulation_ticks_at_four_times_speed(self):
        self.battle.step({"speed": 4})
        with patch("live_battle.sleep", self.clock.advance):
            self.battle.step({"hold": {"source_id": 4_000_053, "x": 1, "y": 1}})
        self.clock.advance(.175)
        self.battle.advance(self.clock())
        self.assertEqual([event["tick"] for event in self.battle.events], [0, 26, 34, 42])

    def test_hold_cancels_on_failure_pause_expiry_and_exhaustion(self):
        source = 4_000_053
        start = {"hold": {"source_id": source, "x": 1, "y": 1}}
        with patch("live_battle.sleep", self.clock.advance):
            self.pool.accepts = False
            denied = self.battle.step(start)
            self.assertEqual((denied["status"], denied["holding"]), ("preparing", False))
            self.pool.accepts = True
            self.battle.step(start)
            paused = self.battle.step({"control": "pause"})
            self.assertFalse(paused["holding"])
            self.battle.step({"control": "resume"})
            self.battle.step(start)
        self.clock.advance(.7)
        self.battle.advance(self.clock())
        self.assertFalse(self.battle.step({})["holding"])
        self.assertEqual(len(self.battle.document["cmd"]), 2)

        self.battle.orders.remaining["troop", source] = 2
        with patch("live_battle.sleep", self.clock.advance):
            self.battle.step(start)
        self.clock.advance(.49)
        self.battle.advance(self.clock())
        self.assertFalse(self.battle.step({})["holding"])
        self.assertEqual(self.battle.orders.remaining["troop", source], 0)
        self.assertEqual(len(self.battle.document["cmd"]), 4)

    def test_pause_resume_and_nominal_horizon(self):
        self.clock.advance(90)
        paused = self.battle.step({"control": "pause"})
        self.assertEqual(paused["tick"], 3750)
        self.clock.advance(10)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.step({}), paused)
        self.battle.step({"control": "resume"})
        self.clock.advance(119.99)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.status, "running")
        self.assertTrue(self.pool.active)
        self.clock.advance(.02)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.status, "finished")
        self.assertEqual(self.battle.recording()[0]["end_tick"], 11250)
        self.assertFalse(self.pool.active)

    def test_poll_reads_cached_state(self):
        before = self.pool.steps
        for _ in range(10):
            self.battle.step({})
        self.assertEqual(self.pool.steps, before)

    def test_preparation_does_not_consume_a_battle_tick(self):
        action = {"action": {"kind": "troop", "source_id": 4_000_053, "x": 1, "y": 1}}
        self.assertEqual(self.battle.step({})["preparationRemainingMs"], 30_000)
        self.clock.advance(12)
        self.pool.accepts = False
        with patch("live_battle.sleep", self.clock.advance):
            denied = self.battle.step(action)
            self.assertEqual(denied["status"], "preparing")
            self.assertEqual(denied["tick"], 0)
            self.assertEqual(denied["remaining"][0]["count"], 100)
            self.assertEqual(self.battle.document["cmd"], [])
            self.assertEqual(self.pool.resets, 1)
            self.pool.accepts = None
            unconfirmed = self.battle.step(action)
            self.assertEqual(unconfirmed["status"], "preparing")
            self.assertEqual(unconfirmed["events"][-1]["status"], "unconfirmed")
            self.pool.accepts = True
            accepted = self.battle.step(action)
        self.assertEqual(accepted["status"], "running")
        self.assertEqual(accepted["preparationRemainingMs"], 0)
        self.assertEqual(accepted["tick"], 1)
        self.assertEqual(self.battle.document["cmd"][0]["c"]["base"]["t"], 0)
        self.assertEqual(self.pool.resets, 2)

    def test_preparation_timeout_starts_at_its_deadline(self):
        self.clock.advance(29.9)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.step({})["tick"], 0)
        self.clock.advance(.35)
        self.battle.advance(self.clock())
        state = self.battle.step({})
        self.assertEqual(state["status"], "running")
        self.assertEqual(state["tick"], 15)
        self.assertEqual(state["preparationRemainingMs"], 0)

    def test_speed_changes_preserve_elapsed_ticks_and_paused_time(self):
        self.battle.step({"speed": 2})
        self.clock.advance(15)
        preparing = self.battle.step({})
        self.assertEqual((preparing["tick"], preparing["preparationRemainingMs"]), (0, 15_000))
        self.clock.advance(31)
        switched = self.battle.step({"speed": 4})
        self.assertEqual((switched["tick"], switched["speed"]), (2000, 4))
        self.clock.advance(2)
        paused = self.battle.step({"control": "pause"})
        self.assertEqual(paused["tick"], 2500)
        self.clock.advance(39)
        slowed = self.battle.step({"speed": .5})
        self.assertEqual((slowed["status"], slowed["tick"], slowed["speed"]), ("paused", 2500, .5))
        self.battle.step({"control": "resume"})
        self.clock.advance(16)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.tick, 3000)

    def test_fourfold_speed_keeps_command_ticks_and_final_horizon(self):
        self.battle.step({"speed": 4})
        action = {"action": {"kind": "troop", "source_id": 4_000_053, "x": 1, "y": 1}}
        with patch("live_battle.sleep", self.clock.advance):
            for _ in range(50):
                self.battle.step(action)
        self.assertAlmostEqual(self.clock.now, 100.2)
        self.assertEqual([entry["c"]["base"]["t"] for entry in self.battle.document["cmd"]], list(range(50)))
        self.clock.advance(44.79)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.status, "running")
        self.clock.advance(.02)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.recording()[0]["end_tick"], 11250)

    def test_invalid_speed_is_rejected_without_changing_the_rate(self):
        for value in (0, .249, True, "2", None, 10**400, float("inf"), float("nan")):
            with self.subTest(value=value), self.assertRaises(MessageError):
                self.battle.step({"speed": value})
        self.assertEqual(self.battle.snapshot()["speed"], 1)

    def test_custom_speed_above_eight(self):
        self.battle.step({"speed": 32})
        self.clock.advance(29)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.snapshot()["preparationRemainingMs"], 1000)
        self.clock.advance(2)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.tick, 2000)
        self.assertEqual(self.battle.snapshot()["speed"], 32)

    def test_extreme_speed_clamps_to_final_tick(self):
        self.battle.step({"speed": 1e308})
        self.clock.advance(35)
        self.battle.advance(self.clock())
        self.assertEqual(self.battle.status, "finished")
        self.assertEqual(self.battle.recording()[0]["end_tick"], 11250)

    def test_native_milestones_are_reported_once(self):
        native_id, placement = 500_000_001, 1
        self.battle.placed = {native_id: (placement, 1_000_001, 0)}
        self.battle.town_hall = placement
        state = self.pool.live_step(30)
        state.update(stars=1, destruction=26)
        state["frame"]["buildings"] = [{"id": native_id, "dataId": 1_000_001, "levelIndex": 0, "hp": 0, "maxHp": 100}]
        self.battle.observe(state)
        self.battle.observe(state)
        self.assertEqual(self.battle.snapshot()["milestones"], [
            {"tick": 30, "kind": "star", "value": 1},
            {"tick": 30, "kind": "damage_milestone", "value": 25},
            {"tick": 30, "kind": "town_hall_destroyed"},
        ])


if __name__ == "__main__":
    unittest.main()
