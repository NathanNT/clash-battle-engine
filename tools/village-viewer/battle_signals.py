"""Translate recorded orders into presentation hints. Never change a replay."""
from functools import lru_cache

from battle_catalogue import DECODED, _groups


@lru_cache(maxsize=1)
def signal_catalogue(decoded=DECODED):
    multipliers = {g[0]["Name"]: int(g[0]["NumberValue"]) for g in _groups(decoded, "globals")
                   if (g[0].get("NumberValue") or "").isdecimal()}
    costs = {}
    heroes = {}
    for table, prefix in (("heroes", "HERO"), ("characters", "UNIT"), ("spells", "SPELL")):
        multiplier = multipliers.get(prefix + "_HOUSING_COST_MULTIPLIER", 0)
        for i, group in enumerate(_groups(decoded, table)):
            row = group[0]
            if table == "heroes":
                identity = heroes[row["Name"]] = 28_000_000 + i
            elif (row.get("GlobalID") or "").isdecimal():
                identity = int(row["GlobalID"])
            else:
                continue
            if (row.get("HousingSpace") or "").isdecimal():
                costs[identity] = int(row["HousingSpace"]) * multiplier
    thresholds = {}
    for group in _groups(decoded, "buildings"):
        if group[0]["Name"] == "Eagle Artillery":
            for level, row in enumerate(group, 1):
                if (row.get("WakeUpSpace") or "").isdecimal():
                    thresholds[level] = int(row["WakeUpSpace"]) * 100
                elif level - 1 in thresholds:
                    thresholds[level] = thresholds[level - 1]
    manual = {g[0]["Name"] for g in _groups(decoded, "special_abilities")
              if g[0].get("ActiveAfterPlayerInput") == "TRUE"}
    gear = {90_000_000 + i for i, group in enumerate(_groups(decoded, "character_items"))
            if any(row.get("MainAbilities") in manual for row in group)}
    return heroes, costs, thresholds, gear


class BattleSignals:
    """Only store threshold crossings and manual powers, not the full order stream."""

    def __init__(self, document):
        self.heroes, self.costs, self.thresholds, manual = signal_catalogue()
        self.spent = 0
        self.wake = {}
        self.powers = {}
        self.gear = {}
        attacker = document.get("attacker") or {}
        levels = {item["id"]: item["cnt"] + 1 for item in attacker.get("character_item_upgrades", ())
                  if isinstance(item, dict) and type(item.get("id")) is int and type(item.get("cnt")) is int}
        for item in attacker.get("character_item_equipped_characters", ()):
            if (isinstance(item, dict) and type(item.get("s")) is int and type(item.get("f")) is int
                    and item["f"] in manual):
                self.gear.setdefault(item["s"], []).append([item["f"], levels.get(item["f"], 1)])

    def add(self, event, command):
        if event.get("status", "applied") != "applied":
            return
        kind = event.get("kind")
        tick = event.get("tick")
        if type(tick) is not int or tick < 0:
            return
        source = event.get("sourceId")
        identity = self.heroes.get(source, source)
        if kind == "hero_ability" and identity in self.heroes.values():
            self.powers.setdefault(identity, [tick, self.gear.get(identity, [])[:2]])
        elif kind in ("spell", "siege", "troop", "hero") and not command.get("c", {}).get("a"):
            # Estimate only. Saved commands do not include live application receipts.
            self.spent += self.costs.get(identity, 0)
            for level, threshold in self.thresholds.items():
                if self.spent >= threshold:
                    self.wake.setdefault(level, tick)

    def snapshot(self):
        return {"powers": self.powers.copy(), "wake": self.wake.copy()}


def replay_signals(document, orders):
    signals = BattleSignals(document)
    for event, command in zip(orders, document.get("cmd", ())):
        signals.add(event, command)
    return signals.snapshot()
