"""The village selection shipped with Clash Playground."""
import json
from pathlib import Path

from localization import tr


VILLAGES = Path(__file__).resolve().parents[2] / "examples/villages"


class PublicLayouts:
    def __init__(self):
        rows = json.loads((VILLAGES / "index.json").read_bytes())
        self.index = {row["id"]: row for row in rows}

    def metadata(self):
        return self.index.items()

    def path_for(self, key):
        if isinstance(key, str) and key in self.index:
            return VILLAGES / f"{key}.json"
        return None

    def available(self):
        return {key: (self.path_for(key), info) for key, info in self.metadata()}


def describe_layout(info, lang):
    category = tr(lang, f"category_{info['category']}")
    number = info.get("number")
    name = info.get("name") or (tr(lang, "layout_numbered", category=category, number=number) if number else category)
    return {**{key: value for key, value in info.items() if key != "number"}, "category": category, "name": name}
