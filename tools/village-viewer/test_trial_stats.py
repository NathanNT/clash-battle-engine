"""Sparse overrides used by the local district and Builder trials."""
import unittest

from trial_stats import building_stats


class TrialStatsTest(unittest.TestCase):
    def test_numeric_zero_clears_an_inherited_value(self):
        levels = building_stats([
            {"TriggerRadius": "150", "Damage": "70", "DamageRadius": "350", "MinTriggerHousingLimit": "2"},
            {"TriggerRadius": "", "Damage": "110", "MinTriggerHousingLimit": "0"},
            {"Damage": "0", "DamageRadius": "0"},
        ], True)
        self.assertEqual([p["trigger"] for p in levels], [1.5, 1.5, 1.5])
        self.assertEqual([p["damage"] for p in levels], [70, 110, 0])
        self.assertEqual([p["splash"] for p in levels], [3.5, 3.5, 0])
        self.assertEqual([p["minimum"] for p in levels], [2, 0, 0])

    def test_alternate_aim_does_not_overwrite_normal_targeting(self):
        levels = building_stats([
            {"AttackRange": "1000", "GroundTargets": "TRUE", "AirTargets": "FALSE", "DPS": "90",
             "AltAttackMode": "TRUE", "AltAttackRange": "750", "AltGroundTargets": "FALSE",
             "AltAirTargets": "TRUE", "AltDPS": "80"},
            {"AltDPS": "110"},
        ], False)
        self.assertEqual(levels[0]["alternate"]["dps"], 80)
        self.assertEqual(levels[1]["alternate"], {"range": 7.5, "dps": 110, "ground": False, "air": True})
        self.assertTrue(levels[1]["ground"])
        self.assertFalse(levels[1]["air"])
        self.assertEqual(levels[1]["range"], 10)
        self.assertEqual(levels[1]["dps"], 90)
