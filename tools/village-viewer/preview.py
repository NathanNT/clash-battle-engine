#!/usr/bin/env python3
"""Explore the bundled villages with the Playground renderer."""

import argparse
import json
import socket
import sys
from functools import cached_property, lru_cache
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from localization import WEB, index_page, request_language, tr
from public_layouts import PublicLayouts, describe_layout


LAYOUTS = PublicLayouts()
TYPES = json.loads(Path(__file__).with_name("preview-types.json").read_bytes())


def preview_style(style):
    group = {"Town Hall": "town", "Defense": "defense", "Resource": "resource"}.get(style["buildingClass"], "other")
    return {"w": style["width"], "h": style["height"],
            "group": style["kind"] if style["kind"] in {"trap", "wall"} else group}


@lru_cache(maxsize=15)
def sample_scene(key):
    village = json.loads(LAYOUTS.path_for(key).read_bytes())["village"]
    objects = []
    for index, item in enumerate(village["layout"]["objects"]):
        style = TYPES[str(item["data"]["global_id"])]
        level = item["level"]
        if level is None and style["buildingClass"] == "Town Hall":
            level = village["town_hall_level"]
        objects.append({**style, "id": index, "x": item["x"], "y": item["y"], "level": level,
                        "orientation": item["orientation"], "hitpoints": None, "sprite": None})
    return {"board": {"left": 0, "top": 0, "right": 50, "bottom": 50},
            "playArea": {"left": 3, "top": 3, "right": 47, "bottom": 47},
            "defenseKey": key, "layoutRevision": key, "objects": objects, "wallStyles": {},
            "generation": {"target_town_hall_level": village["town_hall_level"]},
            "defense": {"layout": {}, "generated": {}, "initial": {}}}


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB, **kwargs)

    @cached_property
    def lang(self):
        return request_language(self.path, self.headers)

    def reply(self, body, content_type, status=200):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Language", self.lang)
        self.send_header("Vary", "Cookie, Accept-Language")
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
        elif path == "/api/landscapes":
            self.json({"scenes": {}, "themes": {}, "controls": {}})
        elif path == "/api/battle-clips":
            self.json({"version": 1, "actors": {}, "buildings": {}, "settings": {}, "sheets": {}})
        elif path == "/api/layouts":
            self.json([describe_layout(info, self.lang) for _, info in LAYOUTS.metadata()])
        elif path == "/api/village-catalogue":
            self.json({"modes": {"home": {s["name"]: preview_style(s) for s in TYPES.values()}}})
        elif path == "/api/layout-preview":
            key = parse_qs(urlsplit(self.path).query).get("layout", [""])[0]
            if LAYOUTS.path_for(key) is None:
                self.json({"error": tr(self.lang, "layout_missing")}, 404)
                return
            self.json([{"key": item["name"], "level": item["level"], "x": item["x"] - 3, "y": item["y"] - 3}
                       for item in sample_scene(key)["objects"]])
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
            if not isinstance(body, dict) or LAYOUTS.path_for(body.get("layout")) is None:
                self.json({"error": tr(self.lang, "layout_missing")}, 400)
                return
        except ValueError:
            self.send_error(400)
            return
        self.json(sample_scene(body["layout"]))

    def list_directory(self, path):
        return self.send_error(404)


class PreviewServer(ThreadingHTTPServer):
    allow_reuse_address = sys.platform != "win32"

    def server_bind(self):
        if sys.platform == "win32":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8788)
    args = parser.parse_args()
    with PreviewServer(("127.0.0.1", args.port), Preview) as server:
        print(f"Clash Playground preview — http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
