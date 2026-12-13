"""Optional acceptance checks against a prepared 19.32.4 Android worker."""
import json
import os
import shutil
from pathlib import Path
import unittest

RUNTIME = os.environ.get("CLASH_TRIAL_RUNTIME")
SERIAL = os.environ.get("CLASH_TRIAL_SERIAL")


def open_pool(serve):
    if RUNTIME:
        command = serve.linux_worker_command(archive=Path(RUNTIME), bundle=serve.PREPARED_BUNDLE)
        return serve.ReplayPool(1, worker_command=command)
    return serve.ReplayPool(1, android_serial=SERIAL, bundle=serve.PREPARED_BUNDLE,
                            adb=shutil.which("adb") or serve.DEFAULT_ADB)


class NoPortraits:
    def composition_images(self, *args):
        return {}


@unittest.skipUnless(RUNTIME or SERIAL, "set CLASH_TRIAL_RUNTIME or CLASH_TRIAL_SERIAL for native tests")
class NativeTrials(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import serve
        from composition_library import local_catalogues
        cls.serve = serve
        cls.native = serve.native_trial
        cls.plans = json.loads((Path(__file__).parent / "web/public-plans.json").read_bytes())
        cls.pool = cls.enterClassContext(open_pool(serve))
        cls.catalogue = serve.village_editor.catalogue()[0]
        cls.library = local_catalogues(NoPortraits())
        assert cls.pool.district_available

    def simulate(self, request):
        return self.native.simulate(self.pool, request, self.catalogue, self.library,
                                    self.serve.DATABASE, self.serve.TEMPLATE)

    def scenario(self, kind, key=None, level=1, count=1, defended=False):
        builder = kind == "builder"
        x, y = (0, 12) if builder else (49, 25)
        kind_id = "builder" if builder else "CapitalPeakDistrict"
        hall = "Builder Hall" if builder else "Capital Hall"
        pos = 9 if builder else 25
        items = [dict(key=hall, level=1, x=pos, y=pos)]
        if defended:
            items.append(dict(key="Cannon", level=1, x=pos-4, y=pos))
        key = key or ("builder:BB Raged Barbarian" if builder else "capital:Super Barbarian")
        return {"kind":kind, "board":dict(id=kind_id, items=items), "from":0, "until":240,
                "army":[dict(type=key, count=count, level=level)],
                "orders":[dict(type=key, x=x, y=y, at=0) for _ in range(count)]}

    def test_entire_editor_collection(self):
        for plan in self.plans:
            doc = plan["project"]
            for board in doc["boards"]:
                with self.subTest(name=doc["name"], board=board["id"]):
                    req = self.scenario(doc["kind"])
                    req.update(board=board, extended=doc.get("extended"), until=30)
                    if doc["kind"] == "capital":
                        x, y, w, h = self.catalogue["deployAreas"][board["id"]]
                        req["orders"][0].update(x=min(49, x+w//2), y=min(49, y+h//2))
                    replay = self.simulate(req)
                    self.assertEqual(replay["engine"], "libg")
                    self.assertEqual(replay["rejected"], [])
                    self.assertTrue(any(u[7] == 0 for f in replay["frames"] for u in f[2]))

    def test_every_deployable_card(self):
        for kind, library in self.library.items():
            for group in ("units", "heroes", "spells"):
                for key, entry in library[group].items():
                    with self.subTest(card=key):
                        req = self.scenario(kind, key, max(entry["levels"]))
                        req["until"] = 60
                        result = self.simulate(req)
                        self.assertFalse(result["rejected"])
                        if group != "spells":
                            self.assertTrue(result["actors"])

    def test_raid_and_board_switch_in_one_worker(self):
        req = self.scenario("capital", count=4)
        req["until"] = 480
        first = self.simulate(req)
        self.assertEqual(len(first["frames"][1][2]), 4)
        self.assertFalse(first["rejected"])
        self.assertEqual(self.simulate(req), first)
        other = self.scenario("builder")
        other["board"] = dict(id="outpost", items=[dict(key="OTTOs Outpost",level=1,x=9,y=9)])
        self.assertFalse(self.simulate(other)["rejected"])
        self.assertEqual(self.simulate(req), first)
        idle = self.simulate({**req, "orders":[]})
        self.assertFalse(idle["actors"])
        self.assertEqual(idle["score"]["percent"], 0)

    def test_builder_active_cards_change_native_frames(self):
        # Exercise the controls against the same board and timing with
        # and without input. The worker must produce different observations.
        for name in ("Boxer Giant", "Bomber", "Power PEKKA", "Cannon Cart",
                     "Drop Ship", "Baby Dragon", "Night Witch", "Electrofire Wizard",
                     "Battle Machine", "Battle Copter"):
            with self.subTest(name=name):
                key = "builder:BB " + name
                hero = name.startswith("Battle ")
                req = self.scenario("builder", key, 35 if hero else 20, defended=True)
                req["board"]["items"][0].update(level=10, x=20, y=12)
                req["board"]["items"][1].update(level=10, x=9, y=12)
                req["board"]["items"].append(dict(key="Wall", level=10, x=8, y=12))
                req["board"]["items"].append(dict(key="Cannon", level=10, x=16, y=12))
                req["until"] = 440
                before = self.simulate(req)["frames"]
                req["orders"].append(dict(power="hero" if hero else "unit", card=key, at=3))
                after = self.simulate(req)["frames"]
                self.assertNotEqual(before, after)
                if hero:
                    req["orders"].append(dict(power="hero", at=103))
                    self.assertEqual(self.simulate(req)["frames"], after)
                    req["orders"][-1]["at"] = 283
                    self.assertNotEqual(self.simulate(req)["frames"], after)

    def test_simultaneous_drops_are_distinct_across_a_power(self):
        key = "builder:BB Boxer Giant"
        req = self.scenario("builder", key, 20, count=2)
        req["orders"].insert(1, dict(power="unit", card=key, at=0))
        result = self.simulate(req)
        self.assertEqual(result["rejected"], [])
        self.assertEqual(sorted(result["deployed"].values()), [0, 2])
        self.assertEqual(set(result["deployed"]), {u[0] for u in result["frames"][1][2]})

    def test_powers_change_native_combat(self):
        req = self.scenario("builder", "builder:BB Night Witch", 20, defended=True)
        req["until"] = 80
        before = self.simulate(req)
        req["orders"].append(dict(power="unit",card=req["army"][0]["type"],at=32))
        after = self.simulate(req)
        self.assertGreater(max(len(f[2]) for f in after["frames"]), max(len(f[2]) for f in before["frames"]))
        for key in ("builder:BB Battle Machine", "builder:BB Battle Copter"):
            req = self.scenario("builder",key,25,defended=True)
            req["board"]["items"][1]["level"] = 10
            before = self.simulate(req)
            req["orders"].append(dict(power="hero",at=112))
            after = self.simulate(req)
            self.assertNotEqual(before["frames"], after["frames"])

    def test_carry_damage_and_spell(self):
        req = self.scenario("capital",defended=True)
        req.update(remaining=[4575.2,0], carry=[dict(type="capital:Capital Heal",x=48,y=24,level=3)])
        result = self.simulate(req)
        self.assertEqual(dict(result["frames"][0][1]), {0:4575.2,1:0})
        self.assertFalse(result["rejected"])
        self.assertTrue(any(f[4] for f in result["frames"]))
        self.assertGreaterEqual(result["score"]["percent"], 50)
        fresh = self.simulate(self.scenario("capital",defended=True))
        self.assertEqual(dict(fresh["frames"][0][1]), {0:10000,1:1250})

    def test_outpost_restores_only_the_survivor(self):
        req = self.scenario("builder", count=2)
        req["board"] = dict(id="outpost", items=[dict(key="OTTOs Outpost",level=1,x=9,y=9),
                                                dict(key="Healing Hut",level=2,x=14,y=14)])
        req["survivors"] = [dict(type="builder:BB Raged Barbarian",hp=15000)]
        result = self.simulate(req)
        self.assertEqual(result["rejected"], [])
        self.assertEqual([u[4] for u in result["frames"][1][2]], [190,500])

    def test_split_replay_matches_a_single_native_pass(self):
        for kind in ("builder", "capital"):
            req = self.scenario(kind, count=3, defended=True)
            req["orders"][-1]["at"] = 141
            whole = self.simulate(req)
            suffix = self.simulate({**req, "from":120})
            self.assertEqual(suffix["score"], whole["score"])
            self.assertEqual(suffix["frames"][1:], whole["frames"][41:])
            expected = dict(kv for f in whole["frames"][:41] for kv in f[1])
            self.assertEqual(dict(suffix["frames"][0][1]), expected)

    def test_firing_directions_and_short_native_pulses(self):
        for kind, card, level, x, y, data in (("builder","builder:BB Boxer Giant",5,5,9,6000000),
                                            ("capital","capital:Super Giant",1,34,25,78000003)):
            request = self.scenario(kind,card,level,defended=True)
            defense = request["board"]["items"][1]
            defense.update(x=x,y=y)
            response = self.simulate(request)
            samples = response["fire"]["samples"]
            self.assertTrue(samples)
            shot = samples[0][1][0]
            self.assertEqual(shot[1],data)
            self.assertIn("Cannon",response["fire"]["hints"][data]["buildings"])
            self.assertLess(abs(shot[2]/512-x-1.5),1.2)
            self.assertLess(abs(shot[3]/512-y-1.5),1.2)
            suffix = self.simulate({**request,"from":60})["fire"]
            self.assertEqual(suffix["samples"],[s for s in samples if s[0]>=suffix["first"]])
            for key in (("Hidden Tesla","Mega Tesla","Crusher") if kind=="builder" else
                        ("Mega Tesla","Super Wizard Tower","Inferno Tower")):
                with self.subTest(kind=kind,defense=key):
                    defense.update(key=key)
                    fire = self.simulate(request)["fire"]
                    links = [row for _,_,rows in fire["samples"] for row in rows]
                    self.assertTrue(links)
                    self.assertTrue(all(row[:2]==[500000001,501000000] for row in links))
                    self.assertEqual(links[0][4:6],[x*512,y*512])
                    self.assertFalse(self.simulate({**request,"orders":[]})["fire"]["samples"])

    def test_reject_invalid_placements_and_requests(self):
        req = self.scenario("capital")
        req["board"] = next(p["project"]["boards"][0] for p in self.plans if p["project"]["kind"]=="capital")
        req["orders"][0].update(x=0,y=10)
        self.assertEqual(self.simulate(req)["rejected"], [0])
        for bad in ({"until":50000},{"army":[]},{"board":{"id":"unknown"}},{"orders":[{"at":0,"ct":7417}]},
                    {"remaining":[]},{"kind":"home"}):
            with self.assertRaises(ValueError):
                self.simulate({**req,**bad})


if __name__ == "__main__":
    unittest.main()
