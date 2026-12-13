"""Check the rendered FR and EN pages without starting a native worker."""

import json
import re
import unittest
from html.parser import HTMLParser

from localization import STRINGS, WEB, index_page


class Controls(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.ids = []
        self.targets = set()
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        for key in ("aria-controls", "aria-describedby", "aria-labelledby", "for", "popovertarget"):
            self.targets.update(attrs.get(key, "").split())


class InterfaceTest(unittest.TestCase):
    def test_landscapes_are_optional_and_use_registered_sprite_urls(self):
        from serve import landscape_assets

        self.assertEqual(landscape_assets({}), {"scenes": {}, "themes": {}, "controls": {}})
        pack = landscape_assets({("landscapes", "home"): "/sprites/a",
                                 ("landscapes", "home-detail"): "/sprites/b",
                                 ("landscapes", "builder"): "/sprites/incomplete",
                                 ("ui", "icon_gear_MP_DarkCrown"): "/sprites/c",
                                 ("landscapes", "ui-crown"): "/sprites/e",
                                 ("landscapes", "ui-settings"): "/sprites/partial",
                                 ("ui", "other"): "/sprites/d"})
        self.assertEqual(pack["scenes"], {"home": {"frame": "/sprites/a", "detail": "/sprites/b"}})
        self.assertEqual(pack["themes"], {"dark": "/sprites/c", "clash": "/sprites/e"})
        self.assertEqual(pack["controls"], {})

    def test_clash_interface_assets(self):
        from serve import landscape_assets

        controls = ("play", "edit", "army", "settings", "close", "green", "orange", "blue", "brown")
        urls = {key: f"/sprites/{number}" for number, key in enumerate(controls)}
        pack = landscape_assets({("landscapes", "ui-" + key): url for key, url in urls.items()})
        self.assertEqual(pack["controls"], urls)
        self.assertEqual(pack["scenes"], {})

    def test_locale_catalogue(self):
        pairs = json.loads((WEB / "strings.json").read_bytes(), object_pairs_hook=list)
        self.assertEqual(len(pairs), len(STRINGS), "Duplicate translation key")
        for key, (fr, en) in pairs:
            with self.subTest(key=key):
                self.assertTrue(fr.strip() and en.strip())
                self.assertCountEqual(re.findall(r"{\w+}", fr), re.findall(r"{\w+}", en))
        for script in WEB.glob("*.js"):
            keys = re.findall(r'\bt\("([a-z0-9_]+)"\s*[,)]', script.read_text(encoding="utf-8"))
            self.assertFalse(set(keys).difference(STRINGS), script.name)

    def test_shared_settings(self):
        for page in ("index.html", "army-editor.html", "village-editor.html"):
            for lang in ("en", "fr"):
                with self.subTest(page=page, lang=lang):
                    source = index_page(lang, page).decode()
                    self.assertNotIn("language-switch", source)
                    self.assertIn('id="open-settings"', source.split("</header>", 1)[0])
                    self.assertIn('aria-haspopup="dialog"', source)
                    self.assertIn('src="/settings.js"', source)
                    self.assertIn('href="/settings.css"', source)
                    self.assertIn('href="/themes.css"', source)
                    self.assertIn("Settings" if lang == "en" else "Réglages",
                                  source.split('id="settings-heading">', 1)[1].split("</h2>", 1)[0])
                    for field, variants in {
                            "theme": ["dark", "light", "clash", "minimal"], "language": ["en", "fr"],
                            "background": ["auto", "home", "builder", "cave", "capital", "war", "plain"]}.items():
                        self.assertCountEqual(re.findall(f'name="{field}" value="([^"]+)"', source), variants)
                    ids = Controls(source).ids
                    self.assertTrue({"settings-reset", "settings-apply", "settings-close", "settings-dim"} <= set(ids))

    def test_control_references(self):
        for page in ("index.html", "village-editor.html", "army-editor.html"):
            for lang in ("fr", "en"):
                with self.subTest(page=page, lang=lang):
                    source = index_page(lang, page).decode()
                    self.assertIn(f'<html lang="{lang}">', source)
                    self.assertNotIn("{{", source)
                    controls = Controls(source)
                    self.assertCountEqual(controls.ids, set(controls.ids))
                    self.assertEqual(controls.targets.difference(controls.ids), set())

    def test_map_file_actions(self):
        for page in ("index.html", "village-editor.html"):
            controls = Controls(index_page("fr", page).decode())
            expected = {"library", "export", "save", "zoom-value", "village-source",
                        "catalogue", "origin-label", "saves", "saves-list", "find-saved"}
            self.assertTrue(expected.issubset(controls.ids))

    def test_map_navigation_and_deployment_help(self):
        for page in ("index.html", "village-editor.html"):
            source = index_page("fr", page).decode()
            ids = Controls(source.split("</header>", 1)[1]).ids
            self.assertTrue({"village-trigger", "village-choices", "toggle-village"}.issubset(ids))
            self.assertTrue({"close-plan", "close-village"}.isdisjoint(Controls(source).ids))
        self.assertNotIn("rules", ids)
        self.assertIn("deployment-info", ids)
        self.assertIn('id="orders" role="tooltip" hidden', source)

    def test_composition_filters(self):
        controls = Controls(index_page("fr", "army-editor.html").decode())
        self.assertTrue({"army-village", "unit-family", "unit-movement", "unit-space",
                         "clear-filters", "army-village-note"}.issubset(controls.ids))

    def test_preparation_and_local_panels(self):
        for page in ("index.html", "army-editor.html", "village-editor.html"):
            source = index_page("fr", page).decode()
            self.assertEqual(source.count('src="/preparation.gif"'), 1)
            self.assertIn("preparation-animation", Controls(source).ids)
        controls = Controls(index_page("fr", "village-editor.html").decode())
        self.assertTrue({"village-panel", "trial", "toggle-village", "toggle-inference",
                         "trial-army", "local-live", "local-planned", "local-ability",
                         "trial-buildings", "trial-walls", "trial-level"}.issubset(controls.ids))

    def test_shared_display_controls(self):
        layers = {"replay-layer-" + name for name in ("destruction", "health", "actors", "actor-health",
                                                       "projectiles", "deployments", "spells", "defenses")}
        for page in ("index.html", "village-editor.html"):
            controls = Controls(index_page("fr", page).decode())
            self.assertTrue((layers | {"replay-effects", "replay-options"}).issubset(controls.ids))
            self.assertTrue({"show-deployment", "show-traps", "show-animations", "show-defense-debug",
                             "defense-debug-count"}.issubset(controls.ids))
        self.assertTrue({"local-powers", "local-mode", "local-config"}.issubset(controls.ids))
        self.assertTrue({"local-seek", "local-watch", "local-elapsed"}.issubset(controls.ids))

    def test_creation_actions_belong_to_editors(self):
        self.assertNotIn("new", Controls(index_page("fr", "index.html").decode()).ids)
        for page, section in (("army-editor.html", "army-draft"), ("village-editor.html", "stagebar")):
            source = index_page("fr", page).decode()
            self.assertNotIn("new", Controls(source.split("</header>", 1)[0]).ids)
            self.assertIn("new", Controls(source.split(f'id="{section}"', 1)[1]).ids)

    def test_single_plan_selector_and_progression(self):
        source = index_page("fr", "index.html").decode()
        controls = Controls(source)
        self.assertNotIn("mode-options", controls.ids)
        self.assertTrue({"progress", "wall-progress", "supercharge-field"}.issubset(controls.ids))
        picker = source.split('<nav class="layout-picker-row', 1)[1].split('</nav>', 1)[0]
        self.assertTrue({"view-title", "layout-tags", "layout-rating", "layout-select"}.issubset(Controls(picker).ids))
        self.assertIn('class="side-tab side-tab-right" id="toggle-inference"', source)

    def test_mode_navigation(self):
        for page, selected in (("index.html", "play"), ("village-editor.html", "villages"), ("army-editor.html", "army")):
            for lang in ("fr", "en"):
                source = index_page(lang, page).decode()
                nav = source.split('<nav class="mode-nav"', 1)[1].split("</nav>", 1)[0]
                self.assertEqual(nav.count('aria-current="page"'), 1)
                self.assertRegex(nav, f'id="mode-{selected}"[^>]+aria-current="page"')
                self.assertEqual(nav.count(f'?lang={lang}'), 3)
                self.assertIn('aria-controls="village-source"', nav)
                self.assertTrue({"catalogue", "library", "play-current"}.issubset(Controls(nav).ids))
                self.assertNotIn('id="header-th"', source)
        controls = Controls(index_page("fr", "village-editor.html").decode())
        self.assertTrue({"new-level", "new-camps", "preview-board", "new-preview"}.issubset(controls.ids))


if __name__ == "__main__":
    unittest.main()
