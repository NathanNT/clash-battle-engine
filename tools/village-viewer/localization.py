"""Use the same message catalogue for the page, the browser, and API responses."""

import json
import re
from functools import lru_cache
from html import escape
from pathlib import Path


WEB = Path(__file__).with_name("web")
STRINGS = json.loads((WEB / "strings.json").read_bytes())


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


@lru_cache(maxsize=6)
def index_page(lang, page="index.html", *, preview=False):
    other = "fr" if lang == "en" else "en"
    values = {key: escape(value) for key, value in messages(lang).items()}
    wordmark_main, wordmark_accent = values["app_title"].rsplit(" ", 1)
    values.update(lang=lang, preview_attribute=" data-preview" if preview else "",
                  other_lang=other, other_language="Français" if other == "fr" else "English",
                  other_label=other.upper(), town_hall_initial=escape(tr(lang, "town_hall_short", level="—")),
                  wordmark_main=wordmark_main, wordmark_accent=wordmark_accent,
                  progress_initial=tr(lang, "percent", value=100), zoom_initial=tr(lang, "percent", value=100),
                  locale_strings=json.dumps(messages(lang), ensure_ascii=False).replace("<", "\\u003c"))
    template = (WEB / page).read_text(encoding="utf-8")
    return re.sub(r"\{\{([a-z_]+)\}\}", lambda match: values[match[1]], template).encode()
