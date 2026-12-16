"""Scoped, immutable native replay revisions and explicit, temporary viewer links."""
import hashlib
import json
import secrets
from copy import deepcopy
from threading import Lock
from time import monotonic

from attack_plan import (HERO_ABILITY, PLACE_ATTACKER, PLACE_HERO, SIEGE_RELEASE, TILE_UNITS,
                         deployable, native_order)
from local_replay import BUILD
from localization import MessageError
from recorded_replay import FORMAT, SCORE, integer, invalid, recording_input, recording_orders
from replay_view import LAYERS, ReplayView
from studio_analysis import analyse, tick
from studio_planner import END, cards, continue_attack, repair, score, state, trim_win

VIEW = ReplayView(LAYERS, "timeline", synchronized=True, effects=True)
TTL = 24 * 3600


class Studio:
    """Only store documents, never rendered frames, account fields or native paths."""
    def __init__(self):
        self.items = {}
        self.links = {}
        self.lock = Lock()

    def put(self, scope, value, *, link=False):
        table = self.links if link else self.items
        limit = 16 if link else 96
        with self.lock:
            now = monotonic()
            for key, (_, until, _) in list(table.items()):
                if until <= now:
                    del table[key]
            owned = [key for key, (user, _, _) in table.items() if user == scope]
            if len(owned) >= limit:
                del table[owned[0]]
            if len(table) >= limit * 12:
                del table[next(iter(table))]
            key = secrets.token_urlsafe(24)
            table[key] = (scope, now + TTL, value)
            return key

    def get(self, scope, key, *, link=False, revoke=False):
        table = self.links if link else self.items
        with self.lock:
            entry = table.get(key) if isinstance(key, str) else None
            if (not entry or entry[1] <= monotonic() or ((not link or revoke) and scope != entry[0])):
                raise MessageError("studio_expired")
            if revoke:
                del table[key]
            return entry[2]


def remember(viewer, response, document):
    if len(document["cmd"]) <= 1024 and len(json.dumps(document)) <= 512_000:
        result = {k: response["result"][k] for k in SCORE}
        response["studioKey"] = viewer.server.studio.put(getattr(viewer, "scope", None), (document, result))
        if response.get("actorVisualFrames") and response.get("visualization",{}).get("capture") == "timeline":
            report = response.get("analysis") or analyse(document, response)
            if report["coverage"]:
                response["studioSignals"] = len(report["signals"])


def edit(doc, request, scene, library):
    """The client can point at an order or at a server-generated available card."""
    cmd = doc["cmd"].copy()
    op = request["op"]
    if op == "cut":
        at = integer(request["tick"], 0, doc["end_tick"])
        return state(doc, [row for row in cmd if tick(row) <= at])
    if op == "add":
        available = cards(doc, library.groups)
        row = available[integer(request["card"], 0, len(available)-1)]
        at = integer(request["tick"], row.get("since", -1)+1, END-1)
        x = y = None
        if "since" not in row:
            x, y = (integer(request[axis], 0, 49) for axis in ("x", "y"))
            if row["kind"] != "spell" and not deployable(scene, x, y):
                raise MessageError("studio_blocked")
        added, _ = native_order(row["kind"], row["source_id"], at, row, library, x, y)
        if len(cmd) >= 1024:
            raise invalid()
        cmd.append(added)
    else:
        index = integer(request["index"], 0, len(cmd)-1)
        before = cmd[index]
        if op == "delete":
            cmd.pop(index)
            # Do not leave an orphaned activation.
            if before["ct"] in (PLACE_HERO, PLACE_ATTACKER):
                cmd = [row for row in cmd if row["ct"] not in (HERO_ABILITY, SIEGE_RELEASE)
                       or row["c"]["d"] != before["c"]["d"]]
        elif op == "move":
            changed = cmd[index] = deepcopy(before)
            c = changed["c"]
            c.get("base", c)["t"] = integer(request["tick"], 0, END-1)
            if "x" in request or "y" in request:
                if "x" not in c:
                    raise invalid()
                x, y = (integer(request[axis], 0, 49) for axis in ("x", "y"))
                if changed["ct"] in (PLACE_HERO, PLACE_ATTACKER) and not deployable(scene, x, y):
                    raise MessageError("studio_blocked")
                c.update(x=int((x+.5)*TILE_UNITS), y=int((y+.5)*TILE_UNITS))
        else:
            raise invalid()
    updated = state(doc, cmd)
    deployed = {}
    for row in updated["cmd"]:
        source = row["c"].get("d")
        if row["ct"] in (PLACE_HERO, PLACE_ATTACKER):
            deployed[source] = tick(row)
        if row["ct"] in (HERO_ABILITY, SIEGE_RELEASE) and deployed.get(source, END) > tick(row):
            raise MessageError("studio_order")
    return updated


def dispatch(viewer, req):
    server = viewer.server
    pool, store = server.replay, server.studio
    scope = getattr(viewer, "scope", None)
    op = req["op"]
    fields = {
        "read": {"key"}, "import": {"recording"}, "download": {"key"},
        "share": {"keys"}, "open": {"link"}, "revoke": {"link"},
        "continue": {"key", "tick"}, "repair": {"key"}, "cut": {"key", "tick"},
        "add": {"key", "card", "tick", "x", "y"}, "delete": {"key", "index"},
        "move": {"key", "index", "tick", "x", "y"},
    }
    if op not in fields or req.keys() - fields[op] - {"op"}:
        raise invalid()
    if op == "share":
        keys = req["keys"]
        if not isinstance(keys, list) or not 1 <= len(keys) <= 2:
            raise invalid()
        items = [store.get(scope, key) for key in keys]
        return dict(link=store.put(scope, items, link=True))
    if op == "revoke":
        store.get(scope, req["link"], link=True, revoke=True)
        return {"revoked": True}
    if op == "open":
        items = store.get(scope, req["link"], link=True)
        return {"keys": [store.put(scope, item) for item in items]}
    if op == "import" and scope is None:
        doc, expected = recording_input(req["recording"])
        if len(doc["cmd"]) > 1024 or len(json.dumps(doc)) > 512_000:
            raise invalid()
    else:
        doc, expected = store.get(scope, req.get("key"))
        if op == "download" and scope is None:
            return dict(format=FORMAT, build=BUILD, version=1, document=doc, result=expected)
        if op not in ("read", "add", "delete", "cut", "move", "repair", "continue"):
            raise invalid()
    if not getattr(pool, "actor_visuals_available", False):
        raise MessageError("actor_frames_unavailable")
    scene, placed, hall = viewer.recorded_scene(doc)
    groups = server.army_library.groups
    recording_orders(doc, groups)
    measurement = None
    if op not in ("read", "import"):
        if op == "repair":
            updated, value, trials = repair(pool, doc)
        elif op == "continue":
            cut = integer(req["tick"], 0, doc["end_tick"])
            updated, value, trials = continue_attack(pool, doc, scene, server.army_library, cut)
            if not trials or updated["cmd"] == [c for c in doc["cmd"] if tick(c) <= cut]:
                raise MessageError("studio_no_orders")
        else:
            updated = edit(doc, req, scene, server.army_library)
            trials, value = 1, score(pool.run(updated))
        if op == "repair" and updated["cmd"] == doc["cmd"]:
            return dict(unchanged=True, trials=trials)
        # Compare over an identical budget even when one recording ends early.
        baseline = pool.run(dict(doc, end_tick=END))
        measurement = dict(before=baseline["destruction"], stars=baseline["stars"], trials=trials)
        doc = trim_win(pool, updated, {"destruction": value[1]})
        expected = None
    response = viewer.render_recording(doc, expected, VIEW, scene, placed, hall)
    response["analysis"] = analyse(doc, response)
    if op == "read":
        response["studioKey"] = req["key"]
    else:
        remember(viewer, response, doc)
    context = {k: v for k, v in doc.items() if k not in ("cmd", "end_tick")}
    response.update(cards=cards(doc, groups), measurement=measurement,
                    context=hashlib.sha256(json.dumps(context, sort_keys=True).encode()).hexdigest())
    return response
