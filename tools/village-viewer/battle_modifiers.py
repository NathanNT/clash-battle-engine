"""The battle modifier profiles registered by the 19.32.4 replay engine."""

import json
from functools import lru_cache

from armies import DATABASE
from localization import MessageError


PROFILE_IDS = {"Hard Mode": "hard_mode", "Minus One": "legend_one",
               "Minus Two": "legend_two", "Minus Three": "legend_three"}
# Native table slot 91 was verified in the standalone replay registry.
NATIVE_BASE = 92_000_000


@lru_cache(maxsize=1)
def battle_modifiers():
    entries = [json.loads(path.read_bytes()) for path in (DATABASE / "battle_modifiers").glob("*.json")]
    entries.sort(key=lambda entry: entry["identity"]["record_start_csv_row"])
    profiles = {}
    for index, entry in enumerate(entries):
        profile = PROFILE_IDS.get(entry["identity"]["name"])
        if profile is None:
            continue
        defense, attack_heroes, defense_heroes, guardians = [row["parsed_scalar_fields"] for row in entry["rows"]]
        profiles[profile] = {"id": profile, "nativeId": NATIVE_BASE + index,
                             "defenseDamage": defense["DamageMultiplier"],
                             "attackingHeroes": attack_heroes["DamageMultiplier"],
                             "defendingHeroes": defense_heroes["DamageMultiplier"],
                             "guardians": guardians["DamageMultiplier"],
                             "commonEquipmentPenalty": defense.get("CommonEquipmentMinusLevels", 0),
                             "epicEquipmentPenalty": defense.get("EpicEquipmentMinusLevels", 0)}
    return profiles


def native_modifier(profile):
    if profile is None:
        return None
    if not isinstance(profile, str) or profile not in battle_modifiers():
        raise MessageError("battle_modifier_unknown")
    return battle_modifiers()[profile]["nativeId"]
