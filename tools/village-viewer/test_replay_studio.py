"""Small independent replays for the editor and its observational diagnostics."""
from copy import deepcopy
from unittest import TestCase
from unittest.mock import patch

from attack_plan import CAST_SPELL, HERO_ABILITY, PLACE_ATTACKER, PLACE_HERO, SIEGE_RELEASE
from localization import MessageError
from replay_studio import Studio, edit
from studio_analysis import REVIVE, analyse, tick
from studio_planner import END, repair, trim_win


def order(kind, source, at, x=256, y=256):
    cmd = {"d": source, "base": {"t": at}}
    if kind != HERO_ABILITY:
        cmd.update(x=x, y=y)
    return {"ct": kind, "c": cmd}


def observe(rows):
    return {"actorFrames":rows,
            "actorVisualFrames":[[t, [[u[0], int(u[0] == 99)] for u in actors]] for t, actors in rows]}


HERO = 28_000_003
ALLY = [1, HERO, 256, 256, 100, 100]
CLONE = [2, HERO, 512, 512, 100, 100]
ENEMY = [99, HERO, 256, 256, 100, 100]


class Diagnostics(TestCase):
    def test_clones_opponents_and_missing_visuals(self):
        doc = dict(attacker={}, cmd=[order(PLACE_HERO,HERO,0), order(CAST_SPELL,REVIVE,15),
                                      order(CAST_SPELL,REVIVE,24), order(CAST_SPELL,REVIVE,220)])
        rows = [[0,[ENEMY]], [8,[ALLY,CLONE,ENEMY]], [16,[ALLY]], [120,[]], [240,[ALLY]]]
        result = analyse(doc,observe(rows))
        self.assertEqual([(s["kind"],s["tick"]) for s in result["signals"]],
                         [("early",15), ("overlap",24), ("ability",120)])
        self.assertEqual([e["tick"] for e in result["heroes"]], [8,120,240])
        report = analyse(doc,dict(actorFrames=rows))
        self.assertFalse(report["coverage"])
        self.assertEqual([s["kind"] for s in report["signals"]], ["overlap"])

    def test_troops_match_once_and_only_count_core_simultaneously(self):
        source = 4000147
        doc = dict(attacker=dict(units=[dict(id=source,cnt=3)]),
                   cmd=[order(PLACE_ATTACKER,source,2) for _ in range(3)])
        drops = [[i,source,256,256,10,10] for i in range(3)]
        core = [[i,source,25*512,25*512,10,10] for i in range(4)]
        rows = [[0,[]],[8,drops],[100,[core[0], core[1],drops[2],core[3]]],[160,[core[2],core[3]]]]
        report = analyse(doc,observe(rows))
        self.assertEqual(report["counts"][-1], [160,1,3])
        self.assertEqual((report["peak"]["tick"],report["peak"]["core"]), (100,2))

    def test_repair_keeps_original_if_score_does_not_improve(self):
        doc = dict(attacker={},cmd=[order(PLACE_HERO,HERO,0),order(CAST_SPELL,REVIVE,10)])
        before = deepcopy(doc)
        result = dict(stars=2,destruction=78,**observe([[0,[ALLY]],[155,[]]]))
        with patch("studio_planner.run_trace",return_value=result):
            new, value, trials = repair(None,doc)
        self.assertEqual(doc,before)
        self.assertEqual(new["cmd"],doc["cmd"])
        self.assertEqual(value,(2,78))
        self.assertEqual(trials,3)


class Revisions(TestCase):
    def setUp(self):
        self.doc = dict(end_tick=200,cmd=[order(PLACE_HERO,HERO,4),order(HERO_ABILITY,HERO,7),
                                           order(CAST_SPELL,REVIVE,60),order(PLACE_ATTACKER,4_000_000,61),
                                           {"ct":SIEGE_RELEASE,"c":{"d":4_000_000,"t":75}}])
        self.original = deepcopy(self.doc)

    def revise(self, op, **args):
        return edit(self.doc,dict(op=op,**args),dict(objects=[]),None)

    def test_immutable_edits_and_stable_ties(self):
        new = self.revise("move",index=2,tick=61,x=1,y=4)
        self.assertEqual(new["cmd"][2]["ct"], CAST_SPELL)
        self.assertEqual(new["cmd"][2]["c"]["x"],768)
        self.assertEqual(tick(self.revise("move",index=4,tick=70)["cmd"][-1]),70)
        self.assertEqual(self.revise("cut",tick=7)["cmd"],self.doc["cmd"][:2])
        self.assertEqual(self.revise("delete",index=0)["cmd"],self.doc["cmd"][2:])
        self.assertEqual(self.doc,self.original)

    def test_bounds_and_activation(self):
        for args in [dict(index=-1,tick=6),dict(index=1,tick=1),dict(index=0,tick=199),
                     dict(index=2,tick=END),dict(index=2,tick=True),dict(index=2,tick=6,x=9,y=50)]:
            with self.assertRaises(MessageError):
                self.revise("move",**args)
        self.assertEqual(self.doc,self.original)

    def test_exact_native_win_tick(self):
        class Engine:
            def run(self, doc):
                return {"destruction":100 if doc["end_tick"]>=137 else 99}
        self.assertEqual(trim_win(Engine(),self.doc,dict(destruction=100))["end_tick"],137)

    def test_revisions_are_private_links_are_explicit_and_expire(self):
        store = Studio()
        with patch("replay_studio.monotonic",return_value=0):
            key = store.put("me",self.doc)
            with self.assertRaises(MessageError):
                store.get("them",key)
            link = store.put("me",[self.doc],link=True)
            self.assertEqual(store.get("them",link,link=True),[self.doc])
            with self.assertRaises(MessageError):
                store.get("them",link,link=True,revoke=True)
            store.get("me",link,link=True,revoke=True)
            with self.assertRaises(MessageError):
                store.get("them",link,link=True)
        with patch("replay_studio.monotonic",return_value=86400):
            with self.assertRaises(MessageError):
                store.get("me",key)
