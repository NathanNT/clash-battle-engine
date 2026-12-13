"""Use the same message catalogue for the page, the browser, and API responses."""

import json
import re
from functools import lru_cache
from html import escape
from pathlib import Path
from urllib.parse import parse_qs, urlsplit


WEB = Path(__file__).with_name("web")
STRINGS_FILE = WEB / "strings.json"
_strings_version = STRINGS_FILE.stat().st_mtime_ns
STRINGS = json.loads(STRINGS_FILE.read_bytes())


def language(value, default="en"):
    selected, best_quality = default, 0
    for preference in value.split(","):
        tag, _, parameters = preference.partition(";")
        primary = tag.strip().lower().partition("-")[0]
        if primary not in ("en", "fr"):
            continue
        weight = parameters.strip().removeprefix("q=")
        try:
            quality = float(weight) if parameters else 1
        except ValueError:
            continue
        if best_quality < quality <= 1:
            selected, best_quality = primary, quality
    return selected


def request_language(path, headers):
    url = urlsplit(path)
    if url.path in ("/", "/army-editor", "/village-editor"):
        # Pages start in English, even on a French OS. The API still
        # accepts the explicit language header sent by the active page.
        cookies = (entry.strip().partition("=") for entry in headers.get("Cookie", "").split(";"))
        saved = next((value for name, _, value in cookies if name == "playground_language"), None)
        preferred = "fr" if saved == "fr" else "en"
    else:
        preferred = language(headers.get("Accept-Language", ""))
    override = parse_qs(url.query).get("lang", [""])[0]
    return language(override, default=preferred)


@lru_cache(maxsize=2)
def messages(lang):
    index = 1 if lang == "en" else 0
    return {key: pair[index] for key, pair in STRINGS.items()}


def tr(lang, key, **values):
    return messages(lang)[key].format(**values)


class MessageError(ValueError):
    def __init__(self, key, **values):
        self.key = key
        self.values = values
        super().__init__(self.localized("en"))

    def localized(self, lang):
        return tr(lang, self.key, **self.values)


def index_page(lang, page="index.html", *, preview=False):
    # Scripts are served directly from disk. Read the matching markup and
    # shared fragments on each navigation, even on a long-lived local server.
    global STRINGS, _strings_version
    version = STRINGS_FILE.stat().st_mtime_ns
    if version != _strings_version:
        STRINGS = json.loads(STRINGS_FILE.read_bytes())
        messages.cache_clear()
        _strings_version = version
    labels = messages(lang)
    values = {key: escape(value) for key, value in labels.items()}
    wordmark_main, wordmark_accent = values["app_title"].rsplit(" ", 1)
    values.update(lang=lang, preview_attribute=" data-preview" if preview else "",
                  wordmark_main=wordmark_main, wordmark_accent=wordmark_accent,
                  progress_initial=tr(lang, "percent", value=100), zoom_initial=tr(lang, "percent", value=100),
                  locale_strings=json.dumps(labels, ensure_ascii=False).replace("<", "\\u003c"))
    template = (WEB / page).read_text(encoding="utf-8")
    template = template.replace("{{settings}}", (WEB / "settings.html").read_text(encoding="utf-8").rstrip())
    if "{{attack_modes}}" in template:
        # The standalone preview only serves layouts. A saved deployment
        # preference must not start requests against absent combat endpoints.
        values["battle_script"] = "" if preview else '<script type="module" src="/inference.js"></script>'
        score = "" if preview else (WEB / "battle-score.html").read_text(encoding="utf-8").rstrip()
        template = template.replace("{{battle_score}}", score)
        trial = page == "village-editor.html"
        values.update(mode_prefix="local" if trial else "inference-mode",
                      planned_pressed="false" if trial else "true", live_pressed="true" if trial else "false")
        template = template.replace("{{attack_modes}}", (WEB / "attack-modes.html").read_text(encoding="utf-8").strip())
    if "{{replay_layers}}" in template:
        local = page == "village-editor.html"
        values["layer_lock"] = "" if local else " disabled"
        values["actor_health_initial"] = " checked"
        template = template.replace("{{replay_layers}}", (WEB / "replay-layers.html").read_text(encoding="utf-8").strip())
    if "{{village_picker}}" in template:
        values["village_field"] = "village-type" if page == "index.html" else "type"
        template = template.replace("{{village_picker}}", (WEB / "village-picker.html").read_text(encoding="utf-8").rstrip())
    if "{{display_options}}" in template:
        controls = (WEB / "display-options.html").read_text(encoding="utf-8")
        if page == "village-editor.html":
            controls = controls.replace("{{deployment_help}}", "{{local_deployment_help}}")
        template = template.replace("{{display_options}}", controls.rstrip())
    if "{{preparation}}" in template:
        template = template.replace("{{preparation}}", (WEB / "preparation.html").read_text(encoding="utf-8"))
    if "{{mode_nav}}" in template:
        for mode, target in (("play", "index.html"), ("villages", "village-editor.html"), ("army", "army-editor.html")):
            values["current_" + mode] = 'aria-current="page"' if page == target else ""
        template = template.replace("{{mode_nav}}", (WEB / "mode-nav.html").read_text(encoding="utf-8").rstrip())
    if "{{village_files}}" in template:
        template = template.replace("{{village_files}}", (WEB / "village-files.html").read_text(encoding="utf-8"))
        template = template.replace("{{village_library}}", (WEB / "village-library.html").read_text(encoding="utf-8"))
    return re.sub(r"\{\{([a-z_]+)\}\}", lambda match: values[match[1]], template).encode()
