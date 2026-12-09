"""Resolve the Supercharges available in the pinned Home Village data."""

import json
from functools import lru_cache

from armies import DATABASE


@lru_cache(maxsize=1)
def mini_level_rows():
    families = {}
    for path in (DATABASE / "mini_levels").glob("*.json"):
        record = json.loads(path.read_bytes())
        families[record["identity"]["name"]] = [row["raw_fields"] for row in record["rows"]]
    return families


def supercharge_hitpoint_bonus(rows, index, town_hall, charge):
    """Return None for an ineligible building and the exact HP bonus otherwise."""
    family = rows[0]["raw_fields"].get("MiniLevels")
    if not family or index != len(rows) - 1:
        return None
    levels = mini_level_rows()[family]
    required_th = 0
    bonus = 0
    for level in levels[:charge]:
        required_th = int(level["RequiredTownHallLevel"] or required_th)
        bonus = int(level["Hitpoints"] or bonus)
    if charge > len(levels) or town_hall < required_th:
        return None
    return bonus
