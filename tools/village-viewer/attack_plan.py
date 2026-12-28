"""Compile workshop orders and a saved army into native replay inputs."""

from collections import Counter

from armies import MAX_UNITS
from localization import MessageError
from troop_progression import available_kit_levels, available_levels, default_equipment, squad_members, super_troop_licences, troop_ids_by_name


TICK_MS = 16
TILE_UNITS = 512
BATTLE_SECONDS = 180
PLACE_ATTACKER = 0x1F1A
PLACE_HERO = 0x1E33
CAST_SPELL = 0x1D47
HERO_ABILITY = 0x1B94
SIEGE_RELEASE = 0x1EAF
REDEPLOY_RECALL = 0x1E50
# The Clan Castle card (measured on 19.32.4, e-clan-castle): one command places the castle at (x, y) and every
# castle troop walks out; a second one does nothing. The engine needs castle_lvl and castle_total set.
CASTLE_PORTAL = 0x1EA0
CASTLE_DATA = 16_000_000
RECALL_SPELL = 26_000_053
RECALL_GROUP_LIMIT = 4096

DEPLOYMENTS = {"troop": ("units", PLACE_ATTACKER), "hero": ("heroes", PLACE_HERO),
               "spell": ("spells", CAST_SPELL), "siege": ("sieges", PLACE_ATTACKER)}
ACTIVATIONS = {"hero_ability": ("hero", "heroes", HERO_ABILITY),
               "siege_release": ("siege", "sieges", SIEGE_RELEASE)}


def tick_at_second(second):
    return (second * 1000 + TICK_MS - 1) // TICK_MS


def deployable(scene, x, y):
    return not any(
        item["blocksDeployment"] and item["x"] - 1 <= x < item["x"] + (item["width"] or 1) + 1
        and item["y"] - 1 <= y < item["y"] + (item["height"] or 1) + 1
        for item in scene["objects"]
    )


def avatar_entry(identity, count):
    return {"id": identity, "cnt": count}


def native_order(kind, source, tick, entry, library, x=None, y=None):
    if kind == "recall":
        event = {"kind": kind, "sourceId": RECALL_SPELL, "level": 1, "tick": tick, "x": x + .5, "y": y + .5}
        return recall_order(tick, entry["index"], entry["donated"], x, y), event
    if kind == "castle":
        event = {"kind": kind, "sourceId": source, "level": 1, "tick": tick, "x": x + .5, "y": y + .5}
        return {"ct": CASTLE_PORTAL, "c": {"base": {"t": tick}, "d": CASTLE_DATA, "x": x * TILE_UNITS + TILE_UNITS // 2,
                                           "y": y * TILE_UNITS + TILE_UNITS // 2}}, event
    group, code = ACTIVATIONS[kind][1:] if kind in ACTIVATIONS else DEPLOYMENTS[kind]
    native_id = (library.groups[group].get(source) or library.groups["squads"][source]).get("nativeId", source) if library else source
    payload = {"base": {"t": tick}, "d": native_id}
    event = {"kind": kind, "sourceId": source, "level": entry["level"], "tick": tick}
    if kind == "siege_release":
        payload = {"t": tick, "d": native_id}
    if x is not None:
        event.update(x=x + .5, y=y + .5)
        payload.update(x=x * TILE_UNITS + TILE_UNITS // 2, y=y * TILE_UNITS + TILE_UNITS // 2)
        if code == PLACE_ATTACKER:
            payload.update(a=False, s=0)
    return {"ct": code, "c": payload}, event


def recall_source(index, donated):
    """Group indices are local to the ordinary or donated spell inventory."""
    return f"recall:{int(donated)}:{index}"


def recall_order(tick, index, donated, x, y):
    return {"ct": REDEPLOY_RECALL, "c": {"base": {"t": tick}, "a": donated, "i": index,
            "x": x * TILE_UNITS + TILE_UNITS // 2, "y": y * TILE_UNITS + TILE_UNITS // 2}}


def castle_troops(army, siege):
    """Castle troops played through the castle card: the army's ``castle`` units when the played siege machine
    carries none (troops riding in a siege machine leave with it, as in the game)."""
    if siege and siege.get("garrison"):
        return []
    return (army.get("castle") or {}).get("units", [])


def merge_castle_spells(army):
    """The army with its castle spells added to the camp's spell cards (same id: same card, the camp's level).

    Measured: the engine casts no spell from alliance_units, but does not check the camp's spell housing, so a
    castle spell played as one more camp spell has the castle spell's effect."""
    spells = (army.get("castle") or {}).get("spells", [])
    if not spells:
        return army
    rows = {row["id"]: dict(row) for row in army["spells"]}
    for row in spells:
        if row["id"] in rows:
            rows[row["id"]]["count"] += row["count"]
        else:
            rows[row["id"]] = dict(row)
    return {**army, "spells": list(rows.values())}


def _native(levels, level):
    return levels[level if level in levels else max(levels)] - 1


def _levels_below_best(army, catalogue, town_hall):
    """How many levels below the Town Hall's best the army's troops are on average (its spells for an army without troops)."""
    gaps = [levels[-1][1] - row["level"] for row in army["units"] if (levels := available_levels(row["id"], town_hall))]
    if not army["units"]:
        gaps = [levels[-1] - row["level"] for row in army["spells"]
                if (levels := available_kit_levels("spells", catalogue["spells"][row["id"]], town_hall))]
    return max(0, round(sum(gaps) / len(gaps))) if gaps else 0


# Troops that a siege machine or a piece of equipment brings to the battle.
SUMMONS = {"Siege Barracks": ("PEKKA", "Wizard"), "Barbarian Puppet": ("Barbarian",), "Archer Puppet": ("Archer",)}


def laboratory_levels_read_by_engine(avatar, army, catalogue, town_hall, squads):
    """Levels the engine looks up in the attacker's Laboratory, for troops that are not cards of the army.

    Left out, these troops fight at level 1: a super troop (played at the level of its ordinary troop), the members of a
    Squad, the P.E.K.K.A and Wizards of a Siege Barracks, the troops of a hero's puppet. A troop that is also a card keeps
    its own level. Squad-only members can have explicit Laboratory levels.
    The rest are as far below the Town Hall's best as the rest of the army."""
    units, names, added = catalogue["units"], troop_ids_by_name(), {}
    known = {row["id"] for row in avatar["unit_upgrades"]}
    for row in army["units"]:
        licence = super_troop_licences().get(units[row["id"]]["name"])
        if licence and (base := names.get(licence[0])) is not None and base not in known:
            added[base] = avatar_entry(base, _native(units[base]["nativeLevels"], row["level"]))
    if squads:
        for key, level in army.get("laboratory", {}).items():
            source = int(key)
            if source in known:
                continue
            if town_hall is not None and level not in {shown for _, shown in available_levels(source, town_hall)}:
                raise MessageError("editor_invalid_level", name=units[source]["name"], level=level)
            added[source] = avatar_entry(source, units[source]["nativeLevels"][level] - 1)
    known |= added.keys()
    if town_hall is not None:
        cards = {catalogue["sieges"][row["id"]]["name"] for row in avatar.get("sieges", ()) if row["id"] in catalogue["sieges"]}
        cards |= {gear["name"] for gear in catalogue["equipment"].values() if gear.get("nativeId") in avatar["character_item_claimed"]}
        brought = [member for row in (army["squads"] if squads else ()) for member, _ in squad_members(row["id"])]
        brought += [names[troop] for card, troops in SUMMONS.items() if card in cards for troop in troops]
        drop = _levels_below_best(army, catalogue, town_hall)
        for source in dict.fromkeys(brought):
            if source not in known and (levels := available_levels(source, town_hall)):
                added[source] = avatar_entry(source, levels[max(0, len(levels) - 1 - drop)][0] - 1)
    return list(added.values())


def warden_flies(army, catalogue):
    """The player sets the Grand Warden's mode before the battle. By default he flies with an army that flies for more than
    half of its housing space, Healers left out."""
    total = flying = 0
    for row in army["units"]:
        unit = catalogue["units"][row["id"]]
        if unit["name"] != "Healer":
            total += unit["space"] * row["count"]
            flying += unit["space"] * row["count"] * unit["flying"]
    return 2 * flying > total


def populate_attacker(avatar, army, library, siege, *, army_town_hall=None, equipment_town_hall=None, castle=False,
                      squads=False, warden=None):
    """``equipment_town_hall`` (default ``army_town_hall``) decides the default equipment of a hero saved without any, and the
    level of the troops a Squad, a Siege Barracks or a puppet brings. ``squads`` adds the army's Squads to its troops.
    ``warden`` is "ground" or "air"; None follows the army (``warden_flies``)."""
    if warden not in (None, "ground", "air"):
        raise ValueError(f"Unknown Grand Warden mode {warden!r}.")
    catalogue = library.groups
    avatar.update(hero_upgrade=[], hero_states=[], home_village_hero_line_up=[], pets=[], pet_upgrades=[],
                  character_item_claimed=[], character_item_upgrades=[], character_item_equipped_characters=[],
                  character_item_equipped_slots=[], hero_modes=[])
    avatar["units"] = [avatar_entry(unit["id"], unit["count"]) for unit in army["units"]]
    avatar["unit_upgrades"] = [
        avatar_entry(row["id"], catalogue["units"][row["id"]]["nativeLevels"][row["level"]] - 1)
        for row in army["units"]
    ]
    if squads:
        avatar["units"] += [avatar_entry(row["id"], row["count"]) for row in army["squads"]]
        avatar["unit_upgrades"] += [avatar_entry(row["id"], catalogue["squads"][row["id"]]["nativeLevels"][row["level"]] - 1) for row in army["squads"]]
    avatar["spells"] = [avatar_entry(spell["id"], spell["count"]) for spell in army["spells"]]
    avatar["spell_upgrades"] = [
        avatar_entry(spell["id"], catalogue["spells"][spell["id"]]["nativeLevels"][spell["level"]] - 1)
        for spell in army["spells"]
    ]
    if siege:
        identity = siege["id"]
        upgrade = catalogue["sieges"][identity]["nativeLevels"][siege["level"]] - 1
        avatar["sieges"] = [avatar_entry(identity, 1)]
        avatar["sieges_upgrades"] = [avatar_entry(identity, upgrade)]
        garrison = siege.get("garrison", [])
        avatar["alliance_units"] = [
            {"id": row["id"], "cnt": row["count"], "lvl": catalogue["units"][row["id"]]["nativeLevels"][row["level"]] - 1}
            for row in garrison
        ]
        if garrison:
            castle_level, capacity = (library.garrison_limits(army_town_hall) if army_town_hall is not None
                                      else (library.garrison_level, library.garrison_capacity))
            used = sum(catalogue["units"][row["id"]]["space"] * row["count"] for row in garrison)
            if used > capacity:
                raise MessageError("editor_garrison_capacity", capacity=capacity)
            avatar.update(castle_lvl=castle_level, castle_total=capacity, castle_used=used)
    units = castle_troops(army, siege) if castle else []
    if units:
        castle_level, capacity = (library.garrison_limits(army_town_hall) if army_town_hall is not None
                                  else (library.garrison_level, library.garrison_capacity))
        used = sum(catalogue["units"][row["id"]]["space"] * row["count"] for row in units)
        if used > capacity:
            raise MessageError("editor_garrison_capacity", capacity=capacity)
        avatar["alliance_units"] = [
            {"id": row["id"], "cnt": row["count"], "lvl": catalogue["units"][row["id"]]["nativeLevels"][row["level"]] - 1}
            for row in units
        ]
        avatar.update(castle_lvl=castle_level, castle_total=capacity, castle_used=used)
    for hero in army["heroes"]:
        entry = catalogue["heroes"][hero["id"]]
        identity = entry["nativeId"]
        avatar["hero_upgrade"].append(avatar_entry(identity, entry["nativeLevels"][hero["level"]] - 1))
        avatar["hero_states"].append(avatar_entry(identity, 2))
        avatar["home_village_hero_line_up"].append(identity)
        equipment = hero["equipment"] or default_equipment(
            hero, catalogue, equipment_town_hall if equipment_town_hall is not None else army_town_hall)
        for slot, item in enumerate(equipment):
            gear = catalogue["equipment"][item["id"]]
            gear_id = gear["nativeId"]
            avatar["character_item_claimed"].append(gear_id)
            avatar["character_item_upgrades"].append(avatar_entry(gear_id, gear["nativeLevels"][item["level"]] - 1))
            avatar["character_item_equipped_characters"].append({"f": gear_id, "s": identity})
            avatar["character_item_equipped_slots"].append(avatar_entry(gear_id, slot))
        if pet := hero.get("pet"):
            animal = catalogue["pets"][pet["id"]]
            pet_id = animal["nativeId"]
            avatar["pet_upgrades"].append(avatar_entry(pet_id, animal["nativeLevels"][pet["level"]] - 1))
            avatar["pets"].append({"f": identity, "s": pet_id})
        if hero["id"] == "Grand Warden" and (warden == "air" or warden is None and warden_flies(army, catalogue)):
            avatar["hero_modes"] = [avatar_entry(identity, 1)]
    town_hall = equipment_town_hall if equipment_town_hall is not None else army_town_hall
    avatar["unit_upgrades"] += laboratory_levels_read_by_engine(avatar, army, catalogue, town_hall, squads)


def compile_attack(document, scene, composition, orders, library, *, army_town_hall=None, equipment_town_hall=None):
    army = library.normalize(composition)
    if not isinstance(orders, list) or not 1 <= len(orders) <= MAX_UNITS:
        raise MessageError("orders_required")
    inventory = {(kind, row["id"]): row for kind, (group, _) in DEPLOYMENTS.items() for row in army[group]}
    inventory.update({("troop", row["id"]): row for row in army["squads"]})
    remaining = Counter({key: row.get("count", 1) for key, row in inventory.items()})
    checked = []
    for order in orders:
        if not isinstance(order, dict):
            raise MessageError("order_values")
        kind = order.get("kind", "troop")
        source, second = order.get("source_id"), order.get("second")
        if (type(kind) is not str or type(source) not in (str, int) or type(second) is not int
                or not 0 <= second < BATTLE_SECONDS):
            raise MessageError("order_values")
        if kind not in DEPLOYMENTS and kind not in ACTIVATIONS and kind != "recall":
            raise MessageError("unsupported_attack_order")
        checked.append((second, source, kind, order))
    checked.sort(key=lambda item: item[0])

    events, commands = [], []
    deployed_heroes, activated = set(), set()
    siege = None
    siege_opened = False
    recall_index = 0
    for second, source, kind, order in checked:
        tick = tick_at_second(second)
        unit_kind = ACTIVATIONS[kind][0] if kind in ACTIVATIONS else kind
        entry = inventory.get((unit_kind, source))
        if entry is None:
            raise MessageError("order_army_limit", id=source)
        if kind == "recall" and tick <= entry["cast_tick"]:
            raise MessageError("live_recall_unavailable")
        x = y = None
        if kind == "hero_ability":
            if source not in deployed_heroes or source in activated:
                raise MessageError("invalid_hero_activation")
            activated.add(source)
            count = 1
        elif kind == "siege_release":
            if siege is None or siege["id"] != source or siege_opened:
                raise MessageError("invalid_siege_release")
            siege_opened = True
            count = 1
        else:
            count, x, y = (order.get(key) for key in ("count", "x", "y"))
            if any(type(value) is not int for value in (count, x, y)) or not (0 <= x < 50 and 0 <= y < 50 and count >= 1):
                raise MessageError("order_values")
            if kind != "spell" and not deployable(scene, x + .5, y + .5):
                raise MessageError("order_blocked", x=x, y=y)
            if count > remaining[kind, source]:
                raise MessageError("order_army_limit", id=source)
            if kind == "siege":
                if siege is not None or count != 1:
                    raise MessageError("one_siege_per_battle")
                siege = entry
            elif kind == "hero":
                deployed_heroes.add(source)
            elif kind == "spell" and source == RECALL_SPELL:
                # Workshop spells are on the ordinary bar. Each cast takes one
                # index, even a miss. Only the engine knows if it caught anyone.
                for _ in range(count):
                    key = ("recall", recall_source(recall_index, False))
                    inventory[key] = {"index": recall_index, "donated": False, "cast_tick": tick}
                    remaining[key] = 1
                    recall_index += 1
            remaining[kind, source] -= count
        if count + len(commands) > MAX_UNITS:
            raise MessageError("troop_count_limit", max_units=MAX_UNITS)
        command, event = native_order(kind, source, tick, entry, library, x, y)
        events.extend([event] * count)
        commands.extend([command] * count)
    populate_attacker(document["attacker"], army, library, siege, army_town_hall=army_town_hall,
                      equipment_town_hall=equipment_town_hall, squads=bool(army["squads"]))
    document["cmd"] = commands
    return events
