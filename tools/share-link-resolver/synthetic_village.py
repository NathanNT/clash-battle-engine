"""Offline village variants from a JCL or a resolved OpenLayout JSON."""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import random
import secrets
from collections import Counter
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from itertools import islice
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

from jcl_layout import ROOT, build_jcl, database_for_record, validate_jcl
from wall_progression import CORE_ORDER, WALL_ORDERS, wall_upgrade_order


MODES = ("minimum", "low", "in-between", "progress", "max", "supercharge")
BUILDING_ORDERS = ("random", "grouped")
SCHEMA = ROOT / "analysis" / "schemas" / "synthetic-village.schema.json"
LEVEL_COLUMNS = {"buildings": "BuildingLevel", "traps": "Level"}
TH19_RELEASE_NOTES = "https://supercell.com/en/games/clashofclans/blog/release-notes/the-clash-of-titans-update-is-rolling-out/"
TH19_APK = "99b5441d2a85602801d3eedb14f37240641716f6e295c1c8a8dac5809d210bb0"
TH19_CONTENT = "19.32.2"
# Firecracker Tower level 2 has an empty TownHallLevel in this exact export.
FIRECRACKER_LEVEL_2 = (TH19_APK, TH19_CONTENT, "buildings:1000108", 808, 2)
WALL_KEY = "buildings:1000010"
LEVEL_20_WALL_LIMIT = 150
CRAFTING_STATION = (TH19_APK, TH19_CONTENT, "buildings:1000097", 497, 1)
CRAFTING_STATION_EVENT_NOTES = "https://supercell.com/en/games/clashofclans/blog/news/the-awesome-quest-is-here/"


def _integer(value: Any, label: str) -> int:
    if type(value) is not int:
        raise ValueError(f"{label} must be an integer")
    return value


def _progression(definition: dict[str, Any], table: str, key: str) -> list[dict[str, int]]:
    column = LEVEL_COLUMNS.get(table)
    rows = definition["entity"].get("rows")
    if not isinstance(rows, list) or not rows:
        raise ValueError(f"{key} has no source rows")
    if column is None:
        if any(row.get("explicit_level_markers") for row in rows):
            raise ValueError(f"{key} has an unsupported level family")
        return []

    levels: list[dict[str, int]] = []
    for index, row in enumerate(rows):
        markers = row.get("explicit_level_markers", {})
        raw = row.get("raw_fields", {})
        level = _integer(markers.get(column), f"{key} row {index} {column}")
        if str(level) != raw.get(column):
            raise ValueError(f"{key} row {index} has contradictory level markers")
        csv_row = _integer(row.get("csv_row"), f"{key} row {index} csv_row")
        required_raw = raw.get("TownHallLevel")
        provenance = definition["entity"]["provenance"]
        if required_raw == "" and (provenance.get("apk_sha256"), provenance.get("content_version"),
                                    key, csv_row, level) == FIRECRACKER_LEVEL_2:
            required_raw = "19"
        if not isinstance(required_raw, str) or not required_raw.isdecimal():
            raise ValueError(f"{key} row {index} has no explicit TownHallLevel")
        required = int(required_raw)
        if required < 0 or (levels and (level <= levels[-1]["level"] or required < levels[-1]["required_th"])):
            raise ValueError(f"{key} has nonmonotonic level/progression rows")
        levels.append({
            "level": level,
            "level_index": index,
            "required_th": required,
            "csv_row": csv_row,
        })
    return levels


def _level_20_wall_slots(layout: dict[str, Any], provenance: dict[str, Any], target: int,
                         wall_order: list[int] | None = None) -> set[int] | None:
    if (target, provenance["source_apk_sha256"], provenance["source_content_version"]) != (19, TH19_APK, TH19_CONTENT):
        return None
    if wall_order is None:
        wall_order = [placement["record_index"] for placement in layout["objects"] if placement["definition_key"] == WALL_KEY]
    return set(wall_order[:LEVEL_20_WALL_LIMIT])


def _placement_levels(levels: list[dict[str, int]], placement: dict[str, Any], wall_slots: set[int] | None,
                      target: int, provenance: dict[str, Any]) -> list[dict[str, int]]:
    if wall_slots is not None and placement["definition_key"] == WALL_KEY and placement["record_index"] not in wall_slots:
        return [row for row in levels if row["level"] < 20]
    if 11 <= target < 17 and len(levels) == 1:
        row, = levels
        if (provenance["source_apk_sha256"], provenance["source_content_version"], placement["definition_key"],
                row["csv_row"], row["level"]) == CRAFTING_STATION:
            return [{**row, "required_th": 11}]
    return levels


def _validate_jcl(jcl: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any], int]:
    if jcl.get("format") != "json-clash-layout" or jcl.get("jcl_version") != "1.0":
        raise ValueError("input must be a JCL 1.0 layout")
    if jcl.get("resolution", {}).get("status") != "resolved":
        raise ValueError("input JCL is not resolved")
    layout, definitions = jcl.get("layout"), jcl.get("definitions")
    if not isinstance(layout, dict) or not isinstance(layout.get("objects"), list) or not isinstance(definitions, dict):
        raise ValueError("resolved JCL has no layout or definitions")
    provenance = jcl.get("provenance", {})
    apk_hash = provenance.get("source_apk_sha256")
    if not isinstance(apk_hash, str) or len(apk_hash) != 64 or not isinstance(provenance.get("source_content_version"), str):
        raise ValueError("JCL has no versioned source provenance")
    source = jcl.get("source_resolution")
    if isinstance(source, dict) and source.get("resolution", {}).get("status") == "resolved":
        validate_jcl(jcl)

    halls = []
    for index, placement in enumerate(layout["objects"]):
        if not isinstance(placement, dict) or placement.get("record_index") != index:
            raise ValueError(f"JCL placement {index} is out of order")
        if placement.get("level") is not None:
            raise ValueError(f"JCL placement {index} is not level-neutral")
        data = placement.get("data", {})
        if not isinstance(data, dict) or type(data.get("global_id")) is not int:
            raise ValueError(f"JCL placement {index} has no exact GlobalID")
        key = f"{data.get('table')}:{data['global_id']}"
        if placement.get("definition_key") != key or key not in definitions:
            raise ValueError(f"JCL placement {index} lacks an exact definition")
        definition = definitions[key]
        identity = definition.get("entity", {}).get("identity", {})
        if identity.get("source_table") != data["table"] + ".csv" or identity.get("name") != data.get("name"):
            raise ValueError(f"JCL definition {key} disagrees with placement")
        alias = definition.get("runtime_alias")
        if alias is None and identity.get("global_id") != data["global_id"]:
            raise ValueError(f"JCL definition {key} GlobalID disagrees")
        if alias is not None and alias.get("runtime_global_id") != data["global_id"]:
            raise ValueError(f"JCL definition {key} runtime alias disagrees")
        if definition["entity"].get("provenance", {}).get("apk_sha256") != apk_hash:
            raise ValueError(f"JCL definition {key} belongs to a different APK")
        content_version = definition["entity"].get("provenance", {}).get("content_version")
        if content_version is not None and content_version != provenance["source_content_version"]:
            raise ValueError(f"JCL definition {key} belongs to different game content")
        if data["table"] == "buildings" and data.get("name") == "Town Hall":
            halls.append(index)
    if len(halls) != 1:
        raise ValueError("a synthetic home village requires exactly one Town Hall")
    return layout, definitions, halls[0]


def _select(levels: list[dict[str, int]], target: int, mode: str, rng: random.Random | None) -> dict[str, int]:
    available = [row for row in levels if row["required_th"] <= target]
    if not available:
        raise ValueError("a layout contains a structure unavailable at the target Town Hall")
    previous = [row for row in levels if row["required_th"] <= target - 1]
    if mode == "minimum":
        return available[0]
    if mode in ("max", "supercharge"):
        return available[-1]
    floor = previous[-1]["level"] if previous else available[0]["level"]
    if mode == "low":
        return next(row for row in available if row["level"] == floor)
    candidates = [row for row in available if row["level"] >= floor]
    assert rng is not None
    return rng.choice(candidates)


def _progression_bounds(mode: str, target: int, limits: tuple[int, int] | None) -> tuple[int, int]:
    if limits is None:
        return target - 1, target
    if mode != "progress":
        raise ValueError("the Town Hall range applies only to progress mode")
    start, end = limits
    if type(start) is not int or type(end) is not int or not 1 <= start <= end <= target:
        raise ValueError("the Town Hall range must be ordered and end at or below the village Town Hall")
    return start, end


def _upgrade_path(levels: list[dict[str, int]], target: int, start: int, end: int) -> list[dict[str, int]]:
    """Keep later unlocks at their first level until the range reaches them."""
    if levels[0]["required_th"] > target:
        raise ValueError("a layout contains a structure unavailable at the target Town Hall")
    available = [row for row in levels if row["required_th"] <= end] or levels[:1]
    floor = next((row["level_index"] for row in reversed(available) if row["required_th"] <= start),
                 available[0]["level_index"])
    return [row for row in available if row["level_index"] >= floor]


def _percentage(value: Decimal | int | float | None, label: str = "progress") -> Decimal:
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError) as error:
        raise ValueError(f"{label} must be a finite percentage from 0 to 100") from error
    if not result.is_finite() or not 0 <= result <= 100:
        raise ValueError(f"{label} must be a finite percentage from 0 to 100")
    return result


def _upgrade_steps(possible, percentage):
    return int((Decimal(possible) * percentage / 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def random_upgrade_positions(upgrade_paths, applied, rng):
    positions = dict.fromkeys(upgrade_paths, 0)
    active = [index for index, path in upgrade_paths.items() if len(path) > 1]
    for _ in range(applied):
        active_index = rng.randrange(len(active))
        index = active[active_index]
        positions[index] += 1
        if positions[index] == len(upgrade_paths[index]) - 1:
            active.pop(active_index)
    return positions


def _apply_progress(upgrade_paths, selections, percentage, rng):
    possible = sum(len(path) - 1 for path in upgrade_paths.values())
    applied = _upgrade_steps(possible, percentage)
    positions = random_upgrade_positions(upgrade_paths, applied, rng)
    for index, path in upgrade_paths.items():
        selections[index] = ("progression-level", path[positions[index]])
    return possible, applied


def _grouped_steps(upgrade_paths, placements, rng):
    families = {}
    for index, path in upgrade_paths.items():
        if len(path) > 1:
            family = placements[index]["definition_key"]
            families.setdefault(family, []).append(index)
    ordered_families = list(families.values())
    rng.shuffle(ordered_families)
    for family in ordered_families:
        ranks = max(len(upgrade_paths[index]) for index in family)
        for rank in range(1, ranks):
            for index in family:
                if rank < len(upgrade_paths[index]):
                    yield index


def _apply_grouped_progress(upgrade_paths, selections, placements, percentage, rng):
    possible = sum(len(path) - 1 for path in upgrade_paths.values())
    applied = _upgrade_steps(possible, percentage)
    positions = Counter(islice(_grouped_steps(upgrade_paths, placements, rng), applied))
    for index, path in upgrade_paths.items():
        selections[index] = ("progression-level", path[positions[index]])
    return possible, applied


def _apply_wall_progress(wall_paths, selections, percentage):
    possible = sum(len(path) - 1 for path in wall_paths.values())
    applied = remaining = _upgrade_steps(possible, percentage)
    for index, path in wall_paths.items():
        steps = min(remaining, len(path) - 1)
        selections[index] = ("progression-level", path[steps])
        remaining -= steps
    return possible, applied


def _validate_supercharge(mode, level, target_th, provenance):
    if mode != "supercharge" and not (mode in ("progress", "max") and level is not None):
        if level is not None:
            raise ValueError("the charge level applies only to progress, max or Supercharge mode")
        return
    if type(level) is not int or level not in (0, 1, 2):
        raise ValueError("Supercharge requires an integer charge level from 0 to 2")
    if target_th < 18 or (provenance["source_apk_sha256"], provenance["source_content_version"]) != (TH19_APK, TH19_CONTENT):
        raise ValueError("Supercharge requires Town Hall 18 or higher and the 19.32.4 game data")


def generate(jcl: dict[str, Any], target_th: int, mode: str, *, seed: int | None = None,
             progress: Decimal | int | float | None = None,
             wall_progress: Decimal | int | float | None = None,
             progression_range: tuple[int, int] | None = None,
             building_order: str = "random", wall_order: str = CORE_ORDER,
             supercharge: int | None = None,
             source_bytes: bytes | None = None) -> dict[str, Any]:
    """Generate a synthetic home village; never claim an official player state."""
    target_th = _integer(target_th, "target Town Hall")
    if target_th < 1:
        raise ValueError("target Town Hall must be positive")
    if mode not in MODES:
        raise ValueError(f"unsupported generation mode {mode!r}")
    if seed is not None and (_integer(seed, "seed") < 0):
        raise ValueError("seed must be nonnegative")
    if seed is not None and mode not in ("in-between", "progress"):
        raise ValueError("seed applies only to in-between or progress mode")
    if (mode == "progress") != (progress is not None):
        raise ValueError("progress percentage is required only for progress mode")
    start_th, end_th = _progression_bounds(mode, target_th, progression_range)
    if wall_progress is not None and mode != "progress":
        raise ValueError("wall progress applies only to progress mode")
    if building_order not in BUILDING_ORDERS or wall_order not in WALL_ORDERS:
        raise ValueError("unknown building or wall upgrade order")
    if wall_progress is None and (building_order != "random" or wall_order != CORE_ORDER):
        raise ValueError("custom upgrade orders require separate building and wall progress percentages")
    # Canonicalize to the JSON number that will be emitted so validation uses
    # exactly the same decimal percentage, even for high-precision CLI input.
    percentage = _percentage(float(_percentage(progress))) if progress is not None else None
    wall_percentage = _percentage(float(_percentage(wall_progress, "wall progress"))) if wall_progress is not None else None
    layout, definitions, hall_index = _validate_jcl(jcl)
    _validate_supercharge(mode, supercharge, end_th, jcl["provenance"])
    hall_key = layout["objects"][hall_index]["definition_key"]
    hall_levels = _progression(definitions[hall_key], "buildings", hall_key)
    if target_th not in {row["level"] for row in hall_levels}:
        raise ValueError(f"Town Hall level {target_th} is not present in the embedded content version")

    actual_seed = (seed if seed is not None else secrets.randbits(128)) if mode in ("in-between", "progress") else None
    rng = random.Random(actual_seed) if actual_seed is not None else None
    generated_layout = copy.deepcopy(layout)
    generated_layout["town_hall_level"] = target_th
    wall_indices = []
    if actual_seed is not None or mode == "supercharge":
        walls = (placement for placement in layout["objects"] if placement["definition_key"] == WALL_KEY)
        wall_indices = wall_upgrade_order(walls, wall_order, actual_seed)
    ordered_wall_slots = mode == "supercharge" or wall_percentage is not None
    wall_slots = _level_20_wall_slots(layout, jcl["provenance"], target_th, wall_indices if ordered_wall_slots else None)
    selections = []
    cache: dict[str, list[dict[str, int]]] = {}
    upgrade_paths: dict[int, list[dict[str, int]]] = {}
    for index, placement in enumerate(layout["objects"]):
        key = placement["definition_key"]
        table = placement["data"]["table"]
        if key not in cache:
            cache[key] = _progression(definitions[key], table, key)
        levels = _placement_levels(cache[key], placement, wall_slots, target_th, jcl["provenance"])
        if index == hall_index:
            selected = next(row for row in levels if row["level"] == target_th)
            classification = "town-hall-fixed"
        elif levels:
            if mode == "progress":
                upgrade_paths[index] = _upgrade_path(levels, target_th, start_th, end_th)
                selected = upgrade_paths[index][0]
            else:
                selected = _select(levels, target_th, mode, rng)
            classification = "progression-level"
        else:
            selected = None
            classification = "non-levelled"
        selections.append((classification, selected))

    possible_steps = applied_steps = None
    wall_budget = {}
    if mode == "progress":
        assert percentage is not None and rng is not None
        if wall_percentage is not None:
            wall_paths = {index: upgrade_paths.pop(index) for index in wall_indices}
            possible, applied = _apply_wall_progress(wall_paths, selections, wall_percentage)
            wall_budget = {"wall_progress_percent": float(wall_percentage),
                           "possible_wall_upgrade_steps": possible, "applied_wall_upgrade_steps": applied}
        if building_order == "grouped":
            possible_steps, applied_steps = _apply_grouped_progress(upgrade_paths, selections, layout["objects"],
                                                                   percentage, rng)
        else:
            possible_steps, applied_steps = _apply_progress(upgrade_paths, selections, percentage, rng)

    if actual_seed is not None and wall_percentage is None:
        # Keep the original draws, budgets and levels for every other object.
        # Only relocate the sampled wall levels along the spatial order.
        wall_levels = sorted((selections[index][1] for index in wall_indices), key=lambda row: row["level"], reverse=True)
        for index, row in zip(wall_indices, wall_levels, strict=True):
            selections[index] = ("progression-level", row)

    decisions = []
    for index, (placement, (classification, selected)) in enumerate(zip(generated_layout["objects"], selections, strict=True)):
        if selected is not None:
            placement["level"] = selected["level"]
            placement["level_index"] = selected["level_index"]
        decisions.append({
            "record_index": index,
            "definition_key": placement["definition_key"],
            "classification": classification,
            "selected_level": selected["level"] if selected else None,
            "level_index": selected["level_index"] if selected else None,
            "required_town_hall_level": selected["required_th"] if selected else None,
            "source_csv_row": selected["csv_row"] if selected else None,
        })

    canonical = source_bytes if source_bytes is not None else json.dumps(
        jcl, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode("utf-8")
    result = {
        "format": "json-clash-village",
        "version": "1.0-synthetic",
        "provenance": {
            "classification": "synthetic; not an observed official village",
            "source_jcl_sha256": hashlib.sha256(canonical).hexdigest(),
            "source_apk_sha256": jcl["provenance"]["source_apk_sha256"],
            "source_content_version": jcl["provenance"]["source_content_version"],
        },
        "generation": {
            "target_town_hall_level": target_th,
            "mode": mode,
            "seed": actual_seed,
            "progress_percent": float(percentage) if percentage is not None else None,
            "possible_upgrade_steps": possible_steps,
            "applied_upgrade_steps": applied_steps,
            **wall_budget,
            "progression_basis": "embedded JCL explicit level markers and per-row TownHallLevel; Town Hall fixed to target",
            "decisions": decisions,
        },
        "village": {"village_type": "home", "town_hall_level": target_th, "layout": generated_layout},
        "source_layout": copy.deepcopy(layout),
        "definitions": copy.deepcopy(definitions),
        "field_provenance": {
            "village.layout.objects[].data/x/y/orientation/state/wire_fields": "unchanged from source JCL placement",
            "village.layout.objects[].level/level_index": "synthetic selection from exact embedded entity row",
            "village.town_hall_level": "operator-selected target; Town Hall placement forced to same level",
            "generation.decisions": "selected source CSV row and its explicit TownHallLevel; not an observed player upgrade",
            "source_layout": "unaltered source JCL layout",
            "definitions": "unaltered version-pinned JCL game-data definitions",
        },
    }
    firecracker_apk, firecracker_content, firecracker_key, _, _ = FIRECRACKER_LEVEL_2
    if (firecracker_key in definitions and jcl["provenance"]["source_apk_sha256"] == firecracker_apk
            and jcl["provenance"]["source_content_version"] == firecracker_content):
        result["field_provenance"]["generation.firecracker_tower_level_2"] = (
            "Town Hall 19 confirmed by the release notes; the source CSV cell is empty. " + TH19_RELEASE_NOTES
        )
    if wall_slots:
        order = "the selected wall upgrade order" if wall_indices else "layout order"
        eligibility = f"The first 150 walls in {order} are eligible for level 20 under the TH19 cap. "
        result["field_provenance"]["generation.wall_level_20"] = eligibility + TH19_RELEASE_NOTES
    if wall_indices or wall_percentage is not None:
        result["generation"]["wall_upgrade_order"] = wall_order
    if wall_percentage is not None:
        result["generation"]["building_upgrade_order"] = building_order
    if progression_range is not None:
        result["generation"]["progression_range"] = {"from": start_th, "to": end_th}
    if supercharge is not None:
        result["generation"]["supercharge_level"] = supercharge
    if "buildings:1000097" in definitions and target_th < 17 and result["provenance"]["source_apk_sha256"] == TH19_APK:
        result["field_provenance"]["generation.crafting_station"] = (
            "The layout already contains the station. Historical crafting phases unlocked it from TH11. "
            + CRAFTING_STATION_EVENT_NOTES
        )
    validate(result)
    return result


def validate(record: dict[str, Any]) -> None:
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    errors = list(Draft202012Validator(schema).iter_errors(record))
    if errors:
        raise ValueError("synthetic-village schema: " + "; ".join(error.message for error in errors))
    source, generated = record["source_layout"], record["village"]["layout"]
    definitions = record["definitions"]
    target = record["village"]["town_hall_level"]
    progression = record["generation"]
    limits = progression.get("progression_range")
    start_th, end_th = _progression_bounds(progression["mode"], target,
                                          (limits["from"], limits["to"]) if limits is not None else None)
    _validate_supercharge(progression["mode"], progression.get("supercharge_level"), end_th, record["provenance"])
    wall_fields = {"wall_progress_percent", "possible_wall_upgrade_steps", "applied_wall_upgrade_steps"}
    supplied_wall_fields = wall_fields & progression.keys()
    if supplied_wall_fields and (supplied_wall_fields != wall_fields or progression["mode"] != "progress"):
        raise ValueError("wall progress requires both wall upgrade step counts in progress mode")
    wall_percentage = _percentage(progression["wall_progress_percent"], "wall progress") if supplied_wall_fields else None
    wall_method = progression.get("wall_upgrade_order")
    if wall_percentage is None and (wall_method not in (None, CORE_ORDER)
                                    or "building_upgrade_order" in progression):
        raise ValueError("custom upgrade orders require separate building and wall progress percentages")
    wall_order = None
    if wall_method is not None:
        if progression["mode"] not in ("in-between", "progress", "supercharge"):
            raise ValueError("a wall order requires in-between, progress, or Supercharge mode")
        walls = (placement for placement in source["objects"] if placement["definition_key"] == WALL_KEY)
        wall_order = wall_upgrade_order(walls, wall_method, progression["seed"])
    wall_slots = _level_20_wall_slots(source, record["provenance"], target, wall_order)
    cache: dict[str, list[dict[str, int]]] = {}
    possible_steps = applied_steps = 0
    possible_wall_steps = applied_wall_steps = 0
    if target != record["generation"]["target_town_hall_level"]:
        raise ValueError("generated Town Hall and generation target disagree")
    if len(source["objects"]) != len(generated["objects"]):
        raise ValueError("generated village changed the placement count")
    for index, (before, after, decision) in enumerate(zip(
        source["objects"], generated["objects"], record["generation"]["decisions"], strict=True
    )):
        unchanged = {key: value for key, value in after.items() if key not in ("level", "level_index")}
        original = {key: value for key, value in before.items() if key != "level"}
        if unchanged != original or decision["record_index"] != index:
            raise ValueError(f"generated placement {index} changed source layout data")
        if after["level"] != decision["selected_level"] or after.get("level_index") != decision["level_index"]:
            raise ValueError(f"generated placement {index} disagrees with its decision")
        key = before["definition_key"]
        if key != decision["definition_key"] or key not in definitions:
            raise ValueError(f"generated placement {index} lacks its source definition")
        if key not in cache:
            cache[key] = _progression(definitions[key], before["data"]["table"], key)
        levels = _placement_levels(cache[key], before, wall_slots, target, record["provenance"])
        if decision["classification"] == "non-levelled":
            if levels or decision["selected_level"] is not None or decision["level_index"] is not None:
                raise ValueError(f"non-levelled placement {index} received a level")
            continue
        if not levels:
            raise ValueError(f"generated placement {index} has no level rows")
        if decision["classification"] == "town-hall-fixed" and decision["selected_level"] != target:
            raise ValueError("Town Hall placement differs from target")
        matching = [row for row in levels if row["level"] == decision["selected_level"]]
        if len(matching) != 1 or any(decision[field] != matching[0][source_field] for field, source_field in (
            ("level_index", "level_index"), ("required_town_hall_level", "required_th"),
            ("source_csv_row", "csv_row")
        )) or matching[0]["required_th"] > target:
            raise ValueError(f"generated placement {index} has an illegal progression row")
        if progression["mode"] == "supercharge" and decision["classification"] == "progression-level":
            maximum = _select(levels, target, "max", None)
            if matching[0] != maximum:
                raise ValueError(f"generated placement {index} is below its Supercharge baseline")
        if progression["mode"] == "progress" and decision["classification"] == "progression-level":
            path = _upgrade_path(levels, target, start_th, end_th)
            if matching[0] not in path:
                raise ValueError(f"generated placement {index} is outside the progress range")
            if wall_percentage is not None and key == WALL_KEY:
                possible_wall_steps += len(path) - 1
                applied_wall_steps += path.index(matching[0])
            else:
                possible_steps += len(path) - 1
                applied_steps += path.index(matching[0])
    if progression["mode"] == "progress":
        percentage = _percentage(progression["progress_percent"])
        expected = _upgrade_steps(possible_steps, percentage)
        if (progression["possible_upgrade_steps"] != possible_steps or
                progression["applied_upgrade_steps"] != applied_steps or applied_steps != expected):
            raise ValueError("progress percentage disagrees with selected upgrades")
    if wall_percentage is not None and (
        progression["possible_wall_upgrade_steps"] != possible_wall_steps
        or progression["applied_wall_upgrade_steps"] != applied_wall_steps
        or applied_wall_steps != _upgrade_steps(possible_wall_steps, wall_percentage)
    ):
        raise ValueError("wall progress percentage disagrees with selected wall upgrades")
    if generated["town_hall_level"] != record["village"]["town_hall_level"]:
        raise ValueError("generated Town Hall fields disagree")
    if wall_order:
        wall_levels = [generated["objects"][index]["level"] for index in wall_order]
        if wall_levels != sorted(wall_levels, reverse=True):
            raise ValueError("generated wall levels disagree with the compartment upgrade order")


def generate_file(source: Path, output: Path, target_th: int, mode: str, *, seed: int | None = None,
                  progress: Decimal | int | float | None = None, wall_progress: Decimal | int | float | None = None,
                  progression_range: tuple[int, int] | None = None,
                  building_order: str = "random", wall_order: str = CORE_ORDER, supercharge: int | None = None,
                  database: Path | None = None) -> dict[str, Any]:
    if source.resolve() == output.resolve():
        raise ValueError("output must not overwrite the source layout")
    raw = source.read_bytes()
    document = json.loads(raw)
    if not isinstance(document, dict):
        raise ValueError("input must be a JSON layout object")
    if document.get("format") == "json-clash-layout":
        result = generate(document, target_th, mode, seed=seed, progress=progress, wall_progress=wall_progress,
                          progression_range=progression_range, building_order=building_order, wall_order=wall_order,
                          supercharge=supercharge, source_bytes=raw)
    else:
        jcl = build_jcl(document, database or database_for_record(document))
        result = generate(jcl, target_th, mode, seed=seed, progress=progress, wall_progress=wall_progress,
                          progression_range=progression_range, building_order=building_order, wall_order=wall_order,
                          supercharge=supercharge)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("layout", type=Path, help="input .jcl or resolved .json")
    parser.add_argument("--th", type=int, required=True, help="target Town Hall level")
    parser.add_argument("--mode", choices=MODES, required=True)
    parser.add_argument("--seed", type=int, help="reproduce in-between or progress mode")
    parser.add_argument("--progress", type=_percentage, help="progress mode percentage from 0 to 100")
    parser.add_argument("--wall-progress", type=_percentage, help="independent wall percentage from 0 to 100")
    parser.add_argument("--progression-range", nargs=2, type=int, metavar=("FROM", "TO"),
                        help="Town Hall levels whose maximums define 0%% and 100%%")
    parser.add_argument("--building-order", choices=BUILDING_ORDERS, default="random")
    parser.add_argument("--wall-order", choices=WALL_ORDERS, default=CORE_ORDER)
    parser.add_argument("--supercharge", type=int, choices=(0, 1, 2), help="charge level in progress, max or Supercharge mode")
    parser.add_argument("--output", type=Path, required=True, help="output .cjson file")
    parser.add_argument("--database", type=Path, help="override the version-matched database for raw JSON")
    args = parser.parse_args()
    try:
        result = generate_file(args.layout, args.output, args.th, args.mode, seed=args.seed,
                               progress=args.progress, wall_progress=args.wall_progress,
                               progression_range=tuple(args.progression_range) if args.progression_range else None,
                               building_order=args.building_order, wall_order=args.wall_order,
                               supercharge=args.supercharge, database=args.database)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(f"TH{args.th} {args.mode}: {len(result['village']['layout']['objects'])} placements written to {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
