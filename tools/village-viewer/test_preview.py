"""The public preview only needs Python and the examples in this checkout."""

import json
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from preview import Preview, PreviewServer


class QuietPreview(Preview):
    def log_message(self, *args):
        pass


class PublicPreviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = PreviewServer(("127.0.0.1", 0), QuietPreview)
        cls.url = f"http://127.0.0.1:{server.server_port}"
        thread = threading.Thread(target=server.serve_forever)
        thread.start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(thread.join)
        cls.addClassCleanup(server.shutdown)

    def fetch(self, path, body=None, **headers):
        data = json.dumps(body).encode() if body is not None else None
        with urlopen(Request(self.url + path, data=data, headers=headers), timeout=5) as response:
            if response.headers.get_content_type() == "application/json":
                return json.load(response)
            return response.read().decode()

    def test_preview_language_and_controls(self):
        page = self.fetch("/", **{"Accept-Language": "fr"})
        self.assertIn('<html lang="en" data-preview>', page)
        self.assertIn("Offline preview", page)
        self.assertNotIn('src="/inference.js"', page)
        self.assertNotIn('id="score"', page)
        self.assertIn("Aperçu hors ligne", self.fetch("/", Cookie="playground_language=fr"))
        self.assertIn('<html lang="en"', self.fetch("/?lang=en", Cookie="playground_language=fr"))
        self.assertIn("[data-preview]", self.fetch("/viewer.css"))
        self.assertIn("clash", self.fetch("/themes.css"))
        self.assertEqual(self.fetch("/api/landscapes")["scenes"], {})
        self.assertEqual(self.fetch("/api/battle-clips")["sheets"], {})

    def test_bundled_villages(self):
        layouts = self.fetch("/api/layouts?lang=en")
        self.assertEqual(len(layouts), 15)
        self.assertEqual(len({row["id"] for row in layouts}), len(layouts))
        self.assertEqual([row["id"] for row in self.fetch("/api/layouts?lang=fr")],
                         [row["id"] for row in layouts])
        for row in layouts:
            with self.subTest(layout=row["id"]):
                scene = self.fetch("/api/scene", {"layout": row["id"]})
                self.assertEqual(scene["generation"]["target_town_hall_level"], row["th"])
                halls = [item["level"] for item in scene["objects"] if item["buildingClass"] == "Town Hall"]
                self.assertEqual(halls, [row["th"]])
                self.assertTrue(scene["objects"])
                self.assertTrue(all(item["sprite"] is None for item in scene["objects"]))

    def test_catalogue_thumbnails(self):
        palette = self.fetch("/api/village-catalogue")["modes"]["home"]
        for row in self.fetch("/api/layouts"):
            items = self.fetch("/api/layout-preview?layout=" + row["id"])
            scene = self.fetch("/api/scene", {"layout": row["id"]})
            self.assertEqual(len(items), len(scene["objects"]))
            for item, obj in zip(items, scene["objects"]):
                self.assertIn(item["key"], palette)
                self.assertEqual((item["x"] + 3, item["y"] + 3), (obj["x"], obj["y"]))
        with self.assertRaises(HTTPError) as error:
            self.fetch("/api/layout-preview?layout=../index")
        self.assertEqual(error.exception.code, 404)
        error.exception.close()

    def test_unknown_village(self):
        with self.assertRaises(HTTPError) as error:
            self.fetch("/api/scene", {"layout": "unknown"})
        self.assertEqual(error.exception.code, 400)
        error.exception.close()


if __name__ == "__main__":
    unittest.main()
