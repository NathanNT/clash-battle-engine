#!/usr/bin/env python3
"""Explore an original sample layout with the Playground renderer."""

import argparse
import json
from functools import cached_property
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from localization import WEB, index_page, language, tr


LAYOUT_ID = "crossroads"
TOWN_HALL = 12


def sample_scene(lang):
    objects = []

    def place(name, kind, x, y, size, hitpoints, building_class=None):
        objects.append({"id": len(objects), "name": tr(lang, f"preview_{name}"), "kind": kind, "x": x, "y": y,
                        "width": size, "height": size, "level": 1, "orientation": None,
                        "buildingClass": building_class, "hitpoints": hitpoints,
                        "blocksDeployment": kind != "trap", "sprite": None})

    place("keep", "building", 23, 23, 4, 800)
    for x, y in ((18, 19), (29, 19), (18, 29), (29, 29)):
        place("watchtower", "building", x, y, 3, 250, "Defense")
    for x, y in ((16, 23), (31, 24), (23, 16), (24, 31)):
        place("storehouse", "building", x, y, 3, 350, "Resource")
    for x in range(19, 31):
        if x not in (24, 25):
            place("wall", "wall", x, 22, 1, 100)
            place("wall", "wall", x, 27, 1, 100)
    for y in range(23, 27):
        place("wall", "wall", 22, y, 1, 100)
        place("wall", "wall", 27, y, 1, 100)
    for x, y in ((24, 20), (25, 29), (20, 25), (29, 24)):
        place("trap", "trap", x, y, 1, None)
    return {"board": {"left": 0, "top": 0, "right": 50, "bottom": 50},
            "playArea": {"left": 3, "top": 3, "right": 47, "bottom": 47},
            "defenseKey": LAYOUT_ID, "layoutRevision": "crossroads-v1",
            "objects": objects, "wallStyles": {}, "generation": {"target_town_hall_level": TOWN_HALL},
            "defense": {"layout": {}, "generated": {}, "initial": {}}}


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB, **kwargs)

    @cached_property
    def lang(self):
        base = language(self.headers.get("Accept-Language", ""))
        query = parse_qs(urlsplit(self.path).query)
        return language(query.get("lang", [""])[0], default=base)

    def reply(self, body, content_type, status=200):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Language", self.lang)
        self.send_header("Vary", "Accept-Language")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def json(self, body, status=200):
        self.reply(json.dumps(body, ensure_ascii=False).encode(), "application/json; charset=utf-8", status)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            self.reply(index_page(self.lang, preview=True), "text/html; charset=utf-8")
        elif path == "/api/layouts":
            self.json([{"th": TOWN_HALL, "id": LAYOUT_ID, "category": tr(self.lang, "category_layout"),
                        "name": tr(self.lang, "preview_layout")}])
        elif path == "/api/defense-catalogue":
            self.json({"guardians": [], "heroes": [], "units": [], "applied": []})
        elif path.startswith("/api/"):
            self.send_error(404)
        else:
            super().do_GET()

    def do_POST(self):
        if urlsplit(self.path).path != "/api/scene":
            self.send_error(404)
            return
        try:
            count = int(self.headers.get("Content-Length", "0"))
            if not 0 < count <= 4096:
                self.send_error(400)
                return
            body = json.loads(self.rfile.read(count))
            if not isinstance(body, dict) or body.get("layout") != LAYOUT_ID:
                self.json({"error": tr(self.lang, "layout_missing")}, 400)
                return
        except ValueError:
            self.send_error(400)
            return
        self.json(sample_scene(self.lang))

    def list_directory(self, path):
        return self.send_error(404)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8788)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Preview) as server:
        print(f"Clash Playground preview — http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
