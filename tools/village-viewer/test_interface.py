"""Check the rendered FR and EN pages without starting a native worker."""

import json
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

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
    def test_navigation_reloads_markup_fragments_and_translations(self):
        import localization

        with TemporaryDirectory() as temp, patch.object(localization, "WEB", Path(temp)), \
                patch.object(localization, "STRINGS_FILE", Path(temp) / "strings.json"), \
                patch.object(localization, "_strings_version", -1), patch.object(localization, "STRINGS"):
            self.addCleanup(localization.messages.cache_clear)
            page = Path(temp) / "index.html"
            fragment = Path(temp) / "settings.html"
            page.write_text("{{settings}}", encoding="utf-8")
            fragment.write_text("old", encoding="utf-8")
            translations = dict(STRINGS)
            translations["new_control"] = ["Compteur", "Counter"]
            localization.STRINGS_FILE.write_text(json.dumps(translations), encoding="utf-8")
            self.assertEqual(index_page("fr"), b"old")
            page.write_text("<main>{{settings}}</main>", encoding="utf-8")
            fragment.write_text('<output id="live-layer-count">{{new_control}}</output>', encoding="utf-8")
            self.assertEqual(index_page("fr"), b'<main><output id="live-layer-count">Compteur</output></main>')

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
                         "trial-army", "local-live", "local-planned", "quick-special",
                         "trial-buildings", "trial-walls", "trial-level"}.issubset(controls.ids))

    def test_attack_modes_share_icons_and_keep_their_initial_selection(self):
        for page, prefix, active in (("index.html", "inference-mode", "planned"),
                                     ("village-editor.html", "local", "live")):
            for lang in ("fr", "en"):
                with self.subTest(page=page, lang=lang):
                    source = index_page(lang, page).decode()
                    modes = source.split('class="inference-modes"', 1)[1].split("</div>", 1)[0]
                    self.assertEqual(re.findall(r'data-mode="(\w+)"', modes), ["planned", "live"])
                    self.assertEqual(re.findall(r'aria-pressed="(\w+)"', modes),
                                     [str(mode == active).lower() for mode in ("planned", "live")])
                    self.assertEqual(Controls(modes).ids, [prefix + "-planned", prefix + "-live"])
                    self.assertIn("#attack-plan", modes)
                    self.assertIn("#attack-live", modes)

    def test_score_and_optional_troop_bar_are_shared_in_both_languages(self):
        for lang in ("fr", "en"):
            for page in ("index.html", "village-editor.html"):
                with self.subTest(lang=lang, page=page):
                    source = index_page(lang, page).decode()
                    ids = Controls(source).ids
                    for name in ("score", "trial-stage", "trial-percent", "trial-stars", "trial-star-count",
                                 "trial-clock", "damage", "settings-troop-bar"):
                        self.assertEqual(ids.count(name), 1, name)
                    self.assertIn('href="/battle-ui.css"', source)
                    if page == "index.html":
                        self.assertIn('src="/inference.js"', source)
                    self.assertNotIn('id="live-score"', source)
                    self.assertIn("Troupes sous le village" if lang == "fr" else "Troops below the village", source)

    def test_shared_display_controls(self):
        layers = {"replay-layer-" + name for name in ("destruction", "health", "actors", "actor-health",
                                                       "projectiles", "deployments", "spells", "defenses")}
        for page in ("index.html", "village-editor.html"):
            controls = Controls(index_page("fr", page).decode())
            self.assertTrue((layers | {"replay-effects", "replay-options"}).issubset(controls.ids))
            self.assertTrue({"show-deployment", "show-traps", "show-animations", "show-defense-debug", "show-troop-numbers",
                             "defense-debug-count", "local-health"}.issubset(controls.ids))
            if page == "index.html":
                self.assertTrue({"open-studio", "replay-result", "battle-info", "battle-details",
                                 "live-replay", "live-download"}.issubset(controls.ids))
                self.assertFalse({"live-history", "live-events"}.intersection(controls.ids))
                self.assertTrue({"live-" + name for name in ("layer-destruction", "health", "actors", "actor-health",
                                  "projectiles", "spells", "defenses", "effects")}.issubset(controls.ids))
            else:
                self.assertTrue({"live-history","live-events"}.issubset(controls.ids))
                self.assertNotIn("open-studio",controls.ids)
        self.assertTrue({"local-mode", "local-config", "trial-hp", "trial-tile", "trial-size"}.issubset(controls.ids))
        for page in ("index.html", "village-editor.html"):
            ids = Controls(index_page("en", page).decode()).ids
            self.assertTrue({"live-special", "deployment-action"}.issubset(ids), page)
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
        self.assertRegex(picker, r'<button [^>]*id="layout-select"[^>]*aria-haspopup="dialog"[^>]*aria-controls="plan-catalogue"')
        self.assertNotRegex(picker, r'<select [^>]*id="layout-select"')
        self.assertIn('class="side-tab side-tab-right" id="toggle-inference"', source)

    def test_home_previews_only_read_local_layouts_and_preserve_positions(self):
        from serve import Layouts, RUNTIME_ALIASES_19, village_editor

        aliases = json.loads(RUNTIME_ALIASES_19.read_bytes())
        provenance = {key: aliases[key] for key in ("apk_sha256", "content_version")}
        objects = [
            {"x": 3, "y": 43, "data": {"name": "Town Hall"}},
            {"x": 46, "y": 3, "level": 1, "data": {"name": "Wall"}},
            {"x": 8, "y": 7, "data": {"table": "runtime_unmapped", "global_id": 94000000}},
        ]
        record = {"provenance": provenance, "village": {"layout": {"objects": objects}}}
        palette = {"Town Hall": {"w": 4, "h": 4, "hp": [1] * 18},
                   "Wall": {"w": 1, "h": 1, "hp": [1, 2]},
                   "EmptyHeroFlag": {"w": 1, "h": 1, "hp": [1]}}
        catalog = {"modes": {"home": palette}, "previewOnly": {}}
        with TemporaryDirectory() as temp, patch.object(village_editor, "catalogue", return_value=(catalog, {})), \
                patch.object(village_editor, "_preview_levels", return_value={"Town Hall": 18, "Wall": 2}):
            layouts = Layouts(Path(temp))
            for key in ("../th18-test", "th18-../test", "th18-test.json", "th18-missing", None):
                self.assertIsNone(layouts.preview_for(key))
            path = Path(temp) / "th18-test.json"
            path.write_text(json.dumps(record), encoding="utf-8")
            self.assertEqual(json.loads(layouts.preview_for(path.stem)), [
                {"key": "Town Hall", "x": 0, "y": 40, "level": 18},
                {"key": "Wall", "x": 43, "y": 0, "level": 1},
                {"key": "EmptyHeroFlag", "x": 5, "y": 4, "level": 1},
            ])
            provenance["apk_sha256"] = "other-build"
            path = Path(temp) / "th18-other.json"
            path.write_text(json.dumps(record), encoding="utf-8")
            with self.assertRaises(KeyError):
                layouts.preview_for(path.stem)
            objects[0]["y"] += 1
            path = Path(temp) / "th18-outside.json"
            path.write_text(json.dumps(record), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Outside Home board"):
                layouts.preview_for(path.stem)

    def test_public_catalogue_is_separate_from_saved_villages(self):
        for page in ("index.html", "village-editor.html"):
            for lang in ("fr", "en"):
                with self.subTest(page=page, lang=lang):
                    source = index_page(lang, page).decode()
                    catalogue = source.split('<dialog id="plan-catalogue"', 1)[1].split("</dialog>", 1)[0]
                    saved = source.split('<dialog id="saves"', 1)[1].split("</dialog>", 1)[0]
                    self.assertEqual(re.findall(r'data-collection="(\w+)"', catalogue),
                                     ["home", "builder", "capital"])
                    self.assertTrue({"plan-level", "find-plan", "plan-count", "catalogue-list"} <= set(Controls(catalogue).ids))
                    self.assertNotIn("data-collection", saved)
                    self.assertIn("saves-list", Controls(saved).ids)

    def test_plan_navigation_and_board_navigation_have_distinct_controls(self):
        page = index_page("fr", "village-editor.html").decode()
        controls = set(Controls(page).ids)
        self.assertTrue({"plan-prev", "trial-catalogue", "plan-next", "editor-catalogue"} <= controls)
        self.assertTrue({"trial-prev", "trial-board", "trial-next", "board-select"} <= controls)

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
