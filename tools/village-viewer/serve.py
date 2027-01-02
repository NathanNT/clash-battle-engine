#!/usr/bin/env python3
"""Serve the local village viewer and its offline layout-to-village conversion."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import shutil
import socket
import subprocess
import sys
from contextlib import ExitStack
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from localization import MessageError, index_page, request_language, tr

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "tools/share-link-resolver"))
from jcl_layout import RUNTIME_ALIASES_19, build_jcl, database_for_record
from older_layouts import playable
from synthetic_village import generate, validate
from wall_progression import CORE_ORDER
from armies import DATABASE, import_army_link, read_army, troop_entity
import village_editor
from battle_modifiers import battle_modifiers
from battle_catalogue import build_battle_catalogue, shot_sources
from battle_signals import replay_signals
from composition_library import CompositionLibrary
from defense_profile import ANGLES, HERO_DATA, HERO_FLAG, LEGACY_HOME_HERO_ALTARS, REPLAY_ROLES, defense_for_replay, fill_defenses, guardians, layout_choice, placement_settings
from game_version import PROVENANCE as GAME_PROVENANCE
from local_replay import TEMPLATE, ReplayUnavailable, build_replay, sync_result
from recorded_replay import (SCORE as RECORDING_SCORE, make_recording, recording_input, recording_inventory, recording_orders, recording_ticks,
                             recording_village, set_recorded_defenses)
from replay_view import ReplayView
from supercharge import supercharge_hitpoint_bonus
from troop_progression import apply_army_progression, apply_troop_progression
sys.path.insert(0, str(ROOT / "tools/clash-replay"))
from clash_sim import DEFAULT_ADB, ReplayPool, SimulationError
import native_trial
from linux_runtime import DEFAULT_RUNTIME, linux_worker_command, restore_viewer_data
from export_bionic import DEFAULT_BIONIC
from prepare_game import DEFAULT_BUNDLE as PREPARED_BUNDLE, matching_database, prepare, ready_bundle
from public_layouts import PublicLayouts, describe_layout
from live_battle import LiveBattles, LiveOrders, live_speed

DERIVED = ROOT / "extracts/derived"
CATALOG = DERIVED / "clash-layout-db/data"
LAYOUTS = DERIVED / "layout-resolution-catalog/layouts"
BENCHMARK = DERIVED / "layout-resolution-benchmark-30"
WEB = HERE / "web"
REFERENCE_SPRITES = DERIVED / "village-viewer/reference-sprites"
BATTLE_CLIPS = DERIVED / "village-viewer/battle-clips"


@lru_cache(maxsize=1)
def clip_index(versions, trials=False):
    """Index only optional local art. Each pack can be rebuilt independently."""
    data = {"version": 1, "actors": {}, "buildings": {}, "settings": {}, "sheets": {}}
    for path, _ in versions:
        try:
            pack = json.loads(path.read_bytes())
        except (OSError, ValueError):
            continue
        if not isinstance(pack, dict) or pack.get("version") != 1:
            continue
        for section in ("actors", "settings"):
            for key, actions in pack.get(section, {}).items():
                data[section].setdefault(key, {}).update(actions)
        for section in ("buildings", "sheets"):
            data[section].update(pack.get(section, {}))
    if not trials:
        data.update(shot_sources())
    return json.dumps(data, separators=(",", ":")).encode()


def local_clips():
    files = ("index.json", "actors-extra.json", "scenery-extra.json", "models-extra.json")
    return clip_index(tuple((path, path.stat().st_mtime_ns) for name in files
                            if (path := BATTLE_CLIPS / name).is_file()))


COMPOSITION_EXAMPLES = HERE / "fixtures/composition-examples.json"
CATEGORIES = {"war", "farm", "defence", "trophy", "hybrid", "troll"}
LAYOUT_KEY = re.compile(r"th\d+-[a-zA-Z0-9-]+")
LIVE_ROUTE = re.compile(r"/api/live/([a-zA-Z0-9_-]{24})/(step|recording|replay)")
SLUGS = {"town hall": "town-hall", "bob's hut": "bobs-hut", "bob’s hut": "bobs-hut", "siege workshop": "workshop"}
SUPER_TROOP_SLUGS = {
    "sneaky-goblin": "goblin",
    "rocket-balloon": "balloon",
    "inferno-dragon": "baby-dragon",
    "ice-hound": "lava-hound",
}
ACTOR_SPRITE_ALIASES = {
    # IceSpirit and BouncingFrostmite use the same frostmite idle pose.
    "icemite": "bouncingfrostmite",
    "trap-skeleton": "skeleton",
    "spell-unshielded-skeleton": "skeleton",
    "defensive-ice-golem": "ice-golem",
    "defensive-meteor-golem": "meteor-golem",
    "defensive-super-minion": "super-minion",
    "guardian-builder": "defending-builder",
}
SUMMON_ICONS = {
    "bk-equipment-snake": "summon-snake.svg",
    "booger": "summon-bubble.svg",
}


def slug(name):
    normalized = (name or "").casefold()
    return SLUGS.get(normalized, re.sub(r"[^a-z0-9]+", "-", normalized).strip("-"))


def sprite_type(path):
    with path.open("rb") as stream:
        header = stream.read(12)
    return "image/webp" if header[:4] == b"RIFF" and header[8:12] == b"WEBP" else "image/png"


def landscape_assets(references):
    """Expose the installed art through the existing versioned sprite URLs."""
    scenes = {}
    for name in ("home", "builder", "cave", "capital", "war"):
        frame = references.get(("landscapes", name))
        detail = references.get(("landscapes", name + "-detail"))
        if frame and detail:
            scenes[name] = {"frame": frame, "detail": detail}
    emblems = {"dark": ("ui", "icon_gear_MP_DarkCrown"), "clash": ("landscapes", "ui-crown")}
    controls = ("play", "edit", "army", "settings", "close", "green", "orange", "blue", "brown")
    art = {name: references.get(("landscapes", "ui-" + name)) for name in controls}
    # A partial pack must not hide a working HTML control or its fallback icon.
    return {"scenes": scenes, "controls": art if all(art.values()) else {},
            "themes": {name: url for name, key in emblems.items() if (url := references.get(key))}}


class Sprites:
    def __init__(self, archive, rendered):
        self.files = {}
        self.archive = {}
        self.super_troops = {}
        self.hero_portraits = {}
        self.rendered = {}
        self.references = {}
        self.empty_hero_flag = None
        if archive and archive.is_dir():
            for path in sorted(archive.glob("images/home/**/normal/level-*.png")):
                level = path.stem.removeprefix("level-")
                if level.isdecimal():
                    self.archive.setdefault(path.parent.parent.name, {})[int(level)] = self.register(path)
            for path in sorted(archive.glob("images/home/troops/*/super/level-*.png")):
                level = path.stem.removeprefix("level-")
                if level.isdecimal():
                    self.super_troops.setdefault(path.parent.parent.name, {})[int(level)] = self.register(path)
            for path in sorted(archive.glob("images/home/heroes/*/icon.png")):
                self.hero_portraits[path.parent.name] = self.register(path)
            flag = archive / "images/home/army-buildings/hero-banner/empty.png"
            if flag.is_file():
                self.empty_hero_flag = self.register(flag)
        if rendered and rendered.is_dir():
            for path in sorted(rendered.glob("*/*.png")):
                self.rendered[path.parent.name, path.stem] = self.register(path)
        for path in sorted(REFERENCE_SPRITES.glob("*/*")):
            if path.is_file() and path.suffix in (".png", ".webp"):
                self.references[path.parent.name, path.stem] = self.register(path)
        # Only serve the bundled illustrations as SVG. Local battle poses take priority.
        for actor, filename in SUMMON_ICONS.items():
            if ("actors", actor) not in self.references:
                url = f"/{filename}"
                self.files[url] = (WEB / filename, "image/svg+xml")
                self.references["actors", actor] = url
        self.wall_styles = {}
        wall_manifest = REFERENCE_SPRITES / "walls/manifest.json"
        if wall_manifest.is_file():
            for level, styles in json.loads(wall_manifest.read_bytes())["levels"].items():
                self.wall_styles[int(level)] = {
                    style: {int(join): {"url": url, "kind": "export", "level": int(level), "fixedCrop": True,
                                       "x": pose["x"], "y": pose["y"]}
                            for join, pose in variants.items()
                            if (url := self.references.get(("walls", Path(pose["file"]).stem)))}
                    for style, variants in styles.items()
                }

    def register(self, path):
        stat = path.stat()
        identity = f"{path.resolve()}:{stat.st_size}:{stat.st_mtime_ns}"
        key = f"/sprites/{hashlib.blake2s(identity.encode(), digest_size=12).hexdigest()}"
        self.files[key] = (path, sprite_type(path))
        return key

    def troop_levels(self, name):
        key = slug(name)
        if key in self.archive:
            return self.archive[key]
        if key in SUPER_TROOP_SLUGS or key.startswith("super-"):
            return self.super_troops.get(SUPER_TROOP_SLUGS.get(key, key.removeprefix("super-")))
        return None

    def composition_images(self, group, name, fields):
        key = (Path(fields.get("IconSWF", "")).stem, fields.get("IconExportName"))
        exact = self.rendered.get(key) or self.references.get(key)
        if fields.get("VillageType") == "1" or "TroopLevel" in fields or group == "spells":
            exact = exact or self.references.get(("editor-ui", fields.get("IconExportName")))
        if group == "units":
            actor_key = slug(name)
            alias = ACTOR_SPRITE_ALIASES.get(actor_key, actor_key)
            exact = exact or self.references.get(("actors", actor_key)) or self.references.get(("actors", alias))
            if not exact and alias != actor_key:
                return self.troop_levels(alias) or {}
        if exact:
            return {"icon": exact}
        if group == "heroes" and (portrait := self.hero_portraits.get(slug(name))):
            return {"icon": portrait}
        if group in ("units", "sieges", "squads"):
            return self.troop_levels(name) or {}
        return {}

    def for_placement(self, name, level, fields, first):
        export = fields.get("ExportName") or fields.get("ExportNameDefault")
        swf = fields.get("SWF") or first.get("SWF")
        if swf and export:
            key = (Path(swf).stem, export)
            url = self.rendered.get(key)
            if url:
                return {"url": url, "kind": "export", "level": level}
            url = self.references.get(key)
            if url:
                return {"url": url, "kind": "reference", "level": level}
        if name == "EmptyHeroFlag" and self.empty_hero_flag:
            return {"url": self.empty_hero_flag, "kind": "archive", "level": None}
        choices = self.archive.get(slug(name))
        if not choices or level is None:
            return None
        image_level = min(choices, key=lambda value: (abs(value - level), value > level))
        return {"url": choices[image_level], "kind": "archive" if image_level == level else "neighbor", "level": image_level}

    def for_defense_state(self, export, level, *, container="buildings", approximate=False):
        if not export:
            return None
        url = self.rendered.get((container, export))
        if url:
            return {"url": url, "kind": "neighbor" if approximate else "export", "level": level}
        url = self.references.get(("defense-states", export))
        if url:
            return {"url": url, "kind": "neighbor" if approximate else "reference", "level": level, "fixedCrop": True}
        return None


def defense_state_sprites(sprites, settings, rows, index, level):
    role = settings["role"]
    fields = rows[index]["raw_fields"]
    base = fields.get("ExportName")
    variants = {}

    def add(key, export):
        if sprite := sprites.for_defense_state(export, level):
            variants[key] = sprite

    if role in ("air_sweeper", "firespitter"):
        for direction in settings["options"]:
            add(direction, f"{base}_angle{ANGLES[direction]}")
    elif role == "spell_tower":
        for spell in settings["options"]:
            add(spell, f"spell_tower_lvl{level}_{spell}")
    elif role in ("inferno", "x_bow", "gear_tower"):
        for position, field in enumerate(("ExportName", "AlternateExportName")):
            option = settings["options"][position]
            for candidate in reversed(rows[:index + 1]):
                export = candidate["raw_fields"].get(field)
                source_level = candidate["explicit_level_markers"].get("BuildingLevel")
                if sprite := sprites.for_defense_state(export, source_level, approximate=source_level != level):
                    variants[option] = sprite
                    if "ammo" in settings and (empty := sprites.for_defense_state(
                            f"{export}_empty", source_level, approximate=source_level != level)):
                        variants[f"{option}_empty"] = empty
                    break
    elif role == "skeleton_trap":
        add("ground", base)
        add("air", fields.get("ExportNameAir"))
    return variants


def csv_rows(path):
    if path.is_file():
        with path.open(encoding="utf-8-sig", newline="") as stream:
            yield from csv.DictReader(stream)


def layout_source_details(row):
    source = urlsplit(row.get("source_url", ""))
    if source.scheme != "https" or source.netloc != "clashofclans-layouts.com":
        return {}
    details = {"url": source.geturl()}
    rating = row.get("rating_stars", "").strip()
    if re.fullmatch(r"[0-5](?:\.\d+)?", rating) and (value := float(rating)) <= 5:
        details["rating"] = value
    for field in ("votes", "year"):
        value = row.get(field, "").strip()
        if value.isdecimal():
            details[field] = int(value)
    if views := row.get("views_display", "").strip():
        details["viewsDisplay"] = views
    return details


def layout_metadata():
    records = {}
    for level in range(4, 20):
        for row in csv_rows(CATALOG / f"th{level}-layouts.csv"):
            layout_id = row.get("layout_id")
            if not layout_id:
                continue
            sample = f"th{level}-{hashlib.sha256(layout_id.encode('ascii')).hexdigest()[:16]}"
            category = row.get("category")
            records[sample] = {"th": level, "category": category if category in CATEGORIES else "layout",
                               "number": row.get("layout_number"),
                               "tags": row.get("tags", "").replace("|", " · "), "layoutId": layout_id,
                               "source": layout_source_details(row)}
    return records


class LayoutPreviews:
    def preview_for(self, key):
        path = self.path_for(key)
        if path is None:
            return None
        level = int(key.split("-", 1)[0][2:]) if key.startswith("th") else self.available()[key][1]["th"]
        return village_editor.home_preview(path, path.stat().st_mtime_ns, level, RUNTIME_ALIASES_19)


class BundledLayouts(LayoutPreviews, PublicLayouts):
    """Give the prepared viewer previews without loading any local layout directory."""


class Layouts(LayoutPreviews):
    def __init__(self, folder, public=None):
        self.folder = folder
        self.public = public
        self.public_index = dict(public.metadata()) if public else {}
        self.metadata = {**self.public_index, **layout_metadata()}
        self.benchmark = list(csv_rows(BENCHMARK / "inputs-compatible.csv"))
        self.names_by_id = {row["layoutId"]: row for row in self.metadata.values()}

    def available(self):
        entries = {key: (None, info) for key, info in self.public_index.items()}
        seen = {info["layoutId"] for info in self.public_index.values()}
        for path in sorted(self.folder.glob("th*.json")):
            if not LAYOUT_KEY.fullmatch(path.stem):
                continue
            level = int(path.stem.split("-", 1)[0][2:])
            info = self.metadata.get(path.stem, {"name": path.stem, "th": level, "category": "layout"})
            entries[path.stem] = (path, {**info, "id": path.stem})
            seen.add(info.get("layoutId"))
        for row in self.benchmark:
            path = BENCHMARK / "results" / (row["sample"] + ".json")
            if not path.is_file() or row["layout_id"] in seen:
                continue
            key = "sample-" + row["sample"]
            info = self.names_by_id.get(row["layout_id"], {"name": row["sample"], "th": int(row["town_hall"]), "category": "layout"})
            entries[key] = (path, {**info, "id": key})
        return entries

    def path_for(self, key):
        if not isinstance(key, str):
            return None
        if LAYOUT_KEY.fullmatch(key):
            path = self.folder / (key + ".json")
            if path.is_file():
                return path
            return self.public.path_for(key) if self.public else None
        if key.startswith("sample-") and (entry := self.available().get(key)):
            return entry[0]
        return None


def to_jcl(data):
    if not isinstance(data, dict):
        raise MessageError("invalid_layout_document")
    if data.get("format") == "json-clash-layout":
        return data
    if data.get("format") == "json-clash-village":
        validate(data)
        return {"format": "json-clash-layout", "jcl_version": "1.0", "resolution": {"status": "resolved"},
                "provenance": data["provenance"], "layout": data["source_layout"], "definitions": data["definitions"]}
    return build_jcl(data, database_for_record(data))


def document_village(source, th, mode, seed, progress, options):
    if isinstance(source, dict) and source.get("format") == village_editor.FORMAT:
        return village_editor.home_village(source, th)
    return generate(playable(to_jcl(source), th), th, mode, seed=seed, progress=progress, **options)


@lru_cache(maxsize=10)
def saved_jcl(path, modified):
    return to_jcl(json.loads(path.read_bytes()))


def positive_size(value):
    if isinstance(value, int) and not isinstance(value, bool) and 0 < value <= 256:
        return value
    if isinstance(value, str) and value.isdecimal() and 0 < int(value) <= 256:
        return int(value)
    return None


def visual_scene(village, sprites):
    layout = village["village"]["layout"]
    th = village["village"]["town_hall_level"]
    pinned = village["provenance"]["source_apk_sha256"] == GAME_PROVENANCE["apk_sha256"]
    default_charge = village["generation"].get("supercharge_level")
    objects = []
    walls = {}
    for item in layout["objects"]:
        definition = village["definitions"][item["definition_key"]]["entity"]
        rows = definition["rows"]
        first = rows[0]["raw_fields"]
        index = item.get("level_index", 0)
        fields = rows[index]["raw_fields"]
        width = positive_size(fields.get("Width")) or positive_size(first.get("Width"))
        height = positive_size(fields.get("Height")) or positive_size(first.get("Height"))
        name = item["data"]["name"]
        kind = item["kind"]
        if item["definition_key"] == "buildings:1000010":
            kind = "wall"
        elif item["data"].get("table") == "traps":
            kind = "trap"
        hitpoints = fields.get("Hitpoints")
        x, y = item["x"], item["y"]
        if not (-256 <= x <= 256 and -256 <= y <= 256):
            raise MessageError("position_out_of_bounds")
        hidden = fields.get("Hidden") or first.get("Hidden")
        retired = item["data"]["global_id"] in LEGACY_HOME_HERO_ALTARS
        blocks_deployment = item["data"]["global_id"] == HERO_FLAG or (
            kind in ("building", "wall") and hidden != "TRUE" and not retired)
        obj = {"id": item["record_index"], "name": name, "kind": kind, "x": x, "y": y,
                        "width": width, "height": height, "level": item["level"], "orientation": item.get("orientation"),
                        "buildingClass": fields.get("BuildingClass") or first.get("BuildingClass") or None,
                        "blocksDeployment": blocks_deployment,
                        "hitpoints": int(hitpoints) if hitpoints and hitpoints.isdecimal() and not retired else None,
                        "sprite": sprites.for_placement(name, item["level"], fields, first)}
        charge = item.get("supercharge", default_charge)
        if charge and item["data"]["table"] == "buildings":
            bonus = supercharge_hitpoint_bonus(rows, index, th, charge)
            if bonus is not None:
                obj["supercharge"] = charge
                if obj["hitpoints"] is not None:
                    obj["hitpoints"] += bonus
        if kind == "wall" and (style := sprites.wall_styles.get(item["level"])):
            walls[item["level"]] = {**style, "caps": fields.get("WallCornerPieces") == "Synced"}
            obj["sprite"] = style["standard"].get(0) or obj["sprite"]
        if settings := placement_settings(item["data"]["global_id"], th, rows, index):
            if settings["role"] == "crafting_station":
                settings["crafted"] = {
                    defense: {
                        "modules": choice["modules"], "thresholds": choice["thresholds"],
                        "hitpoints": choice["hitpoints"],
                        "sprites": [sprites.for_placement(defense, stage, {"SWF": swf, "ExportName": export}, {})
                                    for stage, (swf, export) in enumerate(choice["stages"], 1)],
                    }
                    for defense, choice in settings["crafted"].items()
                }
            if settings["role"] == "gear_tower":
                settings["visuals"] = {level: {
                    "hitpoints": int(rows[position]["raw_fields"]["Hitpoints"]),
                    "sprite": sprites.for_placement(name, level, rows[position]["raw_fields"], first),
                    "modes": defense_state_sprites(sprites, settings, rows, position, level),
                } for level, position in settings["levels"].items()}
            if (value := layout_choice(item, settings, pinned)) is not None:
                settings["layout"] = value
                if settings["role"] == "spell_tower" and value not in settings["options"]:
                    settings["options"].append(value)
            if settings["role"] != "gear_tower":
                if variants := defense_state_sprites(sprites, settings, rows, index, item["level"]):
                    settings["sprites"] = variants
            obj["defense"] = settings
        if item["data"]["global_id"] == 1_000_086:
            obj["stageSprites"] = {stage: sprite for stage in range(1, 5)
                                   if (sprite := sprites.for_defense_state(
                                       f"revenge_tower_lvl{item['level']}_t{stage}", item["level"]))}
        if kind == "trap" and (broken := fields.get("ExportNameBroken") or first.get("ExportNameBroken")):
            if broken != fields.get("ExportName") and (sprite := sprites.for_defense_state(
                    broken, item["level"], container=Path(fields.get("SWF") or first.get("SWF") or "buildings").stem)):
                obj["spentSprite"] = sprite
        objects.append(obj)
    if not objects:
        raise MessageError("empty_layout")
    # OpenLayout omits the map dimensions. The 50-cell home grid is the
    # display baseline and is extended if the observed footprints require it.
    left = min(0, *(item["x"] for item in objects))
    top = min(0, *(item["y"] for item in objects))
    right = max(positive_size(layout.get("width")) or 50, *(item["x"] + (item["width"] or 1) for item in objects))
    bottom = max(positive_size(layout.get("height")) or 50, *(item["y"] + (item["height"] or 1) for item in objects))
    play_area = {"left": 3, "top": 3, "right": 47, "bottom": 47} if (left, top, right, bottom) == (0, 0, 50, 50) else None
    generation = {k: v for k, v in village["generation"].items() if k != "decisions"}
    return {"board": {"left": left, "top": top, "right": right, "bottom": bottom},
            "defenseKey": f"{village['provenance']['source_jcl_sha256']}:{th}",
            "playArea": play_area, "objects": objects, "wallStyles": walls, "generation": generation}


@lru_cache(maxsize=8, typed=True)
def saved_scene(path, modified, th, mode, seed, progress, sprites, *, wall_progress=None,
                progression_range=None, building_order="random", wall_order=CORE_ORDER, supercharge=None):
    village = generate(playable(saved_jcl(path, modified), th), th, mode, seed=seed, progress=progress,
                       wall_progress=wall_progress, progression_range=progression_range,
                       building_order=building_order, wall_order=wall_order,
                       supercharge=supercharge)
    scene = visual_scene(village, sprites)
    scene["layoutRevision"] = layout_revision(path, modified)
    return village, scene


def layout_revision(path, modified):
    return hashlib.sha256(f"{path}:{modified}".encode()).hexdigest()


def upgrade_options(request):
    limits = request.get("progressionRange")
    if limits is not None:
        if (not isinstance(limits, dict) or set(limits) != {"from", "to"}
                or any(type(value) is not int for value in limits.values())):
            raise MessageError("invalid_progression_range")
        limits = limits["from"], limits["to"]
    return {"wall_progress": request.get("wallProgress"), "progression_range": limits,
            "building_order": request.get("buildingOrder", "random"),
            "wall_order": request.get("wallOrder", CORE_ORDER), "supercharge": request.get("supercharge")}


battle_art = lru_cache(maxsize=1)(build_battle_catalogue)


@lru_cache(maxsize=1)
def compositions(sprites):
    examples = [{"name": "army_starter", "document": {"format_version": 1, "units": [
        {"source_id": 4_000_000, "level": 1, "count": 12},
        {"source_id": 4_000_001, "level": 1, "count": 12},
    ]}}]
    examples.extend(json.loads(COMPOSITION_EXAMPLES.read_bytes()))
    troops = DERIVED / "game-data-19.32.4/game_database/troops"
    if not troops.is_dir():
        troops = ROOT / "game_database/troops"
    names = {}
    portraits = {}
    poses, bearings = {}, {}
    for path in troops.glob("4*.json"):
        entity = json.loads(path.read_bytes())
        identity = entity["identity"]
        source_id = identity.get("global_id")
        if source_id is None:
            continue
        names[source_id] = identity["name"]
        levels = sprites.composition_images("units", identity["name"], entity["rows"][0]["raw_fields"])
        if levels:
            portraits[source_id] = levels
        key = slug(identity["name"])
        variants = sprites.troop_levels(ACTOR_SPRITE_ALIASES.get(key, key))
        if variants:
            poses[source_id] = variants
            # The archive's normal troop poses face camera-right. Icons, siege
            # machines and unverified variants keep their original bearing.
            if key in {"archer", "barbarian", "dragon", "healer", "hog-rider", "miner", "root-rider", "wizard", "yeti"}:
                bearings[source_id] = 1
    return {"examples": examples, "troops": names, "troopSprites": portraits,
            "hasBattleClips": (BATTLE_CLIPS / "index.json").is_file(),
            "battleArt": {**battle_art(), "sprites": poses, "bearings": bearings}}


class Viewer(BaseHTTPRequestHandler):
    @property
    def lang(self):
        return request_language(self.path, self.headers)

    def reply(self, body, content_type, status=200, cache="no-store", *, lang=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        if lang:
            self.send_header("Content-Language", lang)
            self.send_header("Vary", "Cookie" if content_type.startswith("text/html") else "Accept-Language")
        self.end_headers()
        self.wfile.write(body)

    def json(self, data, status=200):
        self.reply(json.dumps(data, ensure_ascii=False).encode(), "application/json; charset=utf-8", status, lang=self.lang)

    def do_GET(self):
        url = urlsplit(self.path)
        path = url.path
        if path == "/api/trial-clips":
            packs = (BATTLE_CLIPS / "trials.json", BATTLE_CLIPS / "trial-models.json", BATTLE_CLIPS / "trial-scenery.json")
            self.reply(clip_index(tuple((p, p.stat().st_mtime_ns) for p in packs if p.is_file()), trials=True),
                       "application/json")
            return
        if path == "/api/battle-clips":
            self.reply(local_clips(), "application/json")
            return
        if re.fullmatch(r"/battle-clips/[a-f0-9]{20}\.png", path):
            sheet = BATTLE_CLIPS / path.rsplit("/", 1)[1]
            if sheet.is_file() and not sheet.is_symlink():
                self.reply(sheet.read_bytes(), "image/png", cache="private, max-age=3600")
            else:
                self.send_error(404)
            return
        if path == "/replay-stage":
            body = index_page(self.lang, "index.html").replace(b"<html ", b"<html data-replay-stage ", 1)
            self.reply(body, "text/html; charset=utf-8", lang=self.lang)
            return
        if path in ("/", "/army-editor", "/village-editor"):
            lang = self.lang
            page = "index.html" if path == "/" else path[1:] + ".html"
            self.reply(index_page(lang, page), "text/html; charset=utf-8", lang=lang)
            return
        if path == "/api/landscapes":
            self.json(landscape_assets(self.server.sprites.references))
            return
        if path == "/api/village-catalogue":
            self.json(village_editor.catalogue(self.server.sprites)[0])
            return
        if path == "/api/trial-engine":
            pool = self.server.replay
            self.json({"engine": "preview" if pool is None else
                       "libg" if getattr(pool, "district_available", False) else "unsupported"})
            return
        if path == "/api/army-catalogue":
            self.json(self.server.army_library.catalogue())
            return
        if path == "/api/army-library":
            self.json(self.server.army_library.list())
            return
        if path in ("/api/army-library/builder", "/api/army-library/capital"):
            self.json(self.server.army_library.list(path.rsplit("/", 1)[1]))
            return
        if path == "/api/defense-catalogue":
            groups = self.server.army_library.catalogue()["groups"]
            self.json({"guardians": guardians(), "heroes": [hero for hero in groups["heroes"] if hero["id"] in HERO_DATA],
                       "applied": sorted(REPLAY_ROLES),
                       "units": [unit for unit in groups["units"] if unit["canDonate"]]})
            return
        if path == "/api/layouts":
            self.json([describe_layout(info, self.lang) for _, info in self.server.layouts.available().values()])
            return
        if path == "/api/layout-preview":
            key = parse_qs(url.query).get("layout", [""])[0]
            try:
                preview = self.server.layouts.preview_for(key)
            except (OSError, KeyError, TypeError, ValueError, AttributeError):
                preview = None
            if preview is None:
                self.json({"error": tr(self.lang, "layout_missing")}, 404)
            else:
                self.reply(preview, "application/json; charset=utf-8")
            return
        if path == "/api/compositions":
            data = compositions(self.server.sprites)
            examples = [{**example, "name": tr(self.lang, example["name"])} for example in data["examples"]]
            modifiers = [{key: value for key, value in profile.items() if key != "nativeId"}
                         for profile in battle_modifiers().values()]
            self.json({**data, "examples": examples, "battleModifiers": modifiers, "localReplay": self.server.replay is not None,
                       "actorFramesAvailable": getattr(self.server.replay, "actor_frames_available", False),
                       "liveReplayAvailable": getattr(self.server.replay, "live_available", False),
                       "actorVisualsAvailable": getattr(self.server.replay, "actor_visuals_available", False),
                       "projectileFramesAvailable": getattr(self.server.replay, "projectile_frames_available", False),
                       "spellFramesAvailable": getattr(self.server.replay, "spell_frames_available", False),
                       "defenseFramesAvailable": getattr(self.server.replay, "defense_frames_available", False)})
            return
        if (match := LIVE_ROUTE.fullmatch(path)) and match[2] == "recording":
            try:
                document, _, _, _ = self.server.live_battles.get(match[1]).recording()
                self.json(document)
            except MessageError as exc:
                self.json({"error": exc.localized(self.lang)}, 404 if exc.key == "live_missing" else 409)
            return
        pages = {
            "/i18n.js": ("i18n.js", "text/javascript; charset=utf-8"),
            "/viewer.css": ("viewer.css", "text/css; charset=utf-8"),
            "/settings.css": ("settings.css", "text/css; charset=utf-8"),
            "/themes.css": ("themes.css", "text/css; charset=utf-8"),
            "/settings.js": ("settings.js", "text/javascript; charset=utf-8"),
            "/battle-ui.js": ("battle-ui.js", "text/javascript; charset=utf-8"),
            "/battle-ui.css": ("battle-ui.css", "text/css; charset=utf-8"),
            "/landscapes.js": ("landscapes.js", "text/javascript; charset=utf-8"),
            "/fonts/lilita-one-latin.woff2": ("fonts/lilita-one-latin.woff2", "font/woff2"),
            "/fonts/source-sans-3-latin.woff2": ("fonts/source-sans-3-latin.woff2", "font/woff2"),
            "/viewer.js": ("viewer.js", "text/javascript; charset=utf-8"),
            "/battle-art.js": ("battle-art.js", "text/javascript; charset=utf-8"),
            "/battle-fx.js": ("battle-fx.js", "text/javascript; charset=utf-8"),
            "/battle-actors.js": ("battle-actors.js", "text/javascript; charset=utf-8"),
            "/battle-clips.js": ("battle-clips.js", "text/javascript; charset=utf-8"),
            "/battle-actions.js": ("battle-actions.js", "text/javascript; charset=utf-8"),
            "/spell-effects.js": ("spell-effects.js", "text/javascript; charset=utf-8"),
            "/village-depth.js": ("village-depth.js", "text/javascript; charset=utf-8"),
            "/defense-profile.js": ("defense-profile.js", "text/javascript; charset=utf-8"),
            "/inference.js": ("inference.js", "text/javascript; charset=utf-8"),
            "/live-mode.js": ("live-mode.js", "text/javascript; charset=utf-8"),
            "/replay-playback.js": ("replay-playback.js", "text/javascript; charset=utf-8"),
            "/studio.js": ("studio.js", "text/javascript; charset=utf-8"),
            "/studio-export.js": ("studio-export.js", "text/javascript; charset=utf-8"),
            "/studio.css": ("studio.css", "text/css; charset=utf-8"),
            "/army-editor.js": ("army-editor.js", "text/javascript; charset=utf-8"),
            "/army-editor.css": ("army-editor.css", "text/css; charset=utf-8"),
            "/village-editor.css": ("village-editor.css", "text/css; charset=utf-8"),
            "/village-editor.js": ("village-editor.js", "text/javascript; charset=utf-8"),
            "/village-model.js": ("village-model.js", "text/javascript; charset=utf-8"),
            "/village-library.js": ("village-library.js", "text/javascript; charset=utf-8"),
            "/public-plans.json": ("public-plans.json", "application/json; charset=utf-8"),
            "/mode-nav.js": ("mode-nav.js", "text/javascript; charset=utf-8"),
            "/village-terrain.js": ("village-terrain.js", "text/javascript; charset=utf-8"),
            "/village-labels.js": ("village-labels.js", "text/javascript; charset=utf-8"),
            "/village-art.js": ("village-art.js", "text/javascript; charset=utf-8"),
            "/village-trial.js": ("village-trial.js", "text/javascript; charset=utf-8"),
            "/trial-controls.js": ("trial-controls.js", "text/javascript; charset=utf-8"),
            "/native-trial.js": ("native-trial.js", "text/javascript; charset=utf-8"),
            "/trial-abilities.js": ("trial-abilities.js", "text/javascript; charset=utf-8"),
            "/trial-combat.js": ("trial-combat.js", "text/javascript; charset=utf-8"),
            "/trial.css": ("trial.css", "text/css; charset=utf-8"),
            "/preparation.js": ("preparation.js", "text/javascript; charset=utf-8"),
            "/rating-star.svg": ("rating-star.svg", "image/svg+xml"),
            "/playground-logo.svg": ("playground-logo.svg", "image/svg+xml"),
            "/papicons.svg": ("papicons.svg", "image/svg+xml"),
            "/preparation.gif": ("preparation.gif", "image/gif"),
        }
        if path in pages:
            name, content_type = pages[path]
            cache = "public, max-age=3600" if content_type == "font/woff2" else "no-store"
            self.reply((WEB / name).read_bytes(), content_type, cache=cache)
            return
        if path in self.server.sprites.files:
            sprite, content_type = self.server.sprites.files[path]
            self.reply(sprite.read_bytes(), content_type, cache="public, max-age=3600")
            return
        self.send_error(404)

    def do_POST(self):
        route = urlsplit(self.path).path
        live_route = LIVE_ROUTE.fullmatch(route)
        if (route not in ("/api/scene", "/api/inference", "/api/army", "/api/army-library", "/api/live", "/api/replay", "/api/trial", "/api/studio")
                and (not live_route or live_route[2] == "recording")):
            self.send_error(404)
            return
        if self.headers.get_content_type() != "application/json":
            self.json({"error": tr(self.lang, "json_expected")}, 415)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 16 * 1024 * 1024:
                raise MessageError("file_too_large")
            req = json.loads(self.rfile.read(length))
            if route == "/api/studio":
                from replay_studio import dispatch
                self.json(dispatch(self, req))
                return
            if route == "/api/trial":
                if not getattr(self.server.replay, "district_available", False):
                    raise ReplayUnavailable("trial_upgrade")
                self.json(native_trial.simulate(self.server.replay, req, village_editor.catalogue()[0],
                                                self.server.army_library.local, DATABASE, TEMPLATE))
                return
            if route == "/api/army-library":
                self.json(self.server.army_library.save(req))
                return
            if route == "/api/army":
                if "composition" in req:
                    composition, army_town_hall = self.attack_composition(req, validate=True)
                    response = {"composition": composition}
                    if army_town_hall is not None:
                        response["armyTownHall"] = army_town_hall
                    if (army_town_hall is not None or req.get("troopProgression") is not None) and composition["format_version"] == 1:
                        response["displayLevels"] = {
                            row["source_id"]: int(troop_entity(row["source_id"])["rows"][row["level"] - 1]
                                                  ["raw_fields"]["VisualLevel"])
                            for row in composition["units"]
                        }
                    self.json(response)
                else:
                    self.json(import_army_link(req.get("url")))
                return
            if route == "/api/inference":
                self.run_inference(req)
                return
            if route == "/api/replay":
                self.run_recorded_replay(req)
                return
            if route == "/api/live":
                self.start_live(req)
                return
            if live_route:
                self.live_command(live_route[1], live_route[2], req)
                return
            th, mode, seed, progress = req["th"], req["mode"], req.get("seed"), req.get("progress")
            options = upgrade_options(req)
            if req.get("document") is None:
                path = self.server.layouts.path_for(req.get("layout"))
                if path is None:
                    raise MessageError("layout_missing")
                modified = path.stat().st_mtime_ns
                if mode not in ("in-between", "progress") or seed is not None:
                    _, scene = saved_scene(path, modified, th, mode, seed, progress, self.server.sprites, **options)
                    self.json(fill_defenses(scene, self.server.army_library.groups, req.get("defenseSeed")))
                    return
                jcl = playable(saved_jcl(path, modified), th)
                village = generate(jcl, th, mode, seed=seed, progress=progress, **options)
            else:
                village = document_village(req["document"], th, mode, seed, progress, options)
            scene = visual_scene(village, self.server.sprites)
            self.json(fill_defenses(scene, self.server.army_library.groups, req.get("defenseSeed")))
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            return
        except MessageError as exc:
            status = {"live_missing": 404, "live_busy": 409, "live_recording_pending": 409}.get(exc.key, 400)
            self.json({"error": exc.localized(self.lang)}, status)
        except ReplayUnavailable as exc:
            self.json({"error": tr(self.lang, exc.key)}, 503)
        except SimulationError as exc:
            print(str(exc), file=sys.stderr, flush=True)
            self.json({"error": tr(self.lang, "native_failure")}, 503)
        except (ValueError, KeyError, TypeError, AttributeError, OSError) as exc:
            self.json({"error": str(exc)}, 400)

    def attack_composition(self, req, *, validate=False):
        composition = req["composition"]
        troop_progression, army_progression = req.get("troopProgression"), req.get("armyProgression")
        if troop_progression is not None and army_progression is not None:
            raise MessageError("army_progression_invalid")
        if validate or troop_progression is not None or army_progression is not None:
            if isinstance(composition, dict) and composition.get("format_version") == 2:
                composition = self.server.army_library.normalize(composition)
            else:
                read_army(composition)
        if army_progression is not None:
            return apply_army_progression(composition, army_progression, self.server.army_library, req.get("th"))
        if troop_progression is not None:
            composition = apply_troop_progression(composition, troop_progression, req.get("th"))
        return composition, None

    def replay_scene(self, req):
        th, mode, seed, progress = req["th"], req["mode"], req.get("seed"), req.get("progress")
        options = upgrade_options(req)
        if mode in ("in-between", "progress") and type(seed) is not int:
            raise MessageError("seed_required")
        if req.get("document") is not None:
            village = document_village(req["document"], th, mode, seed, progress, options)
            scene = visual_scene(village, self.server.sprites)
        else:
            path = self.server.layouts.path_for(req.get("layout"))
            if path is None:
                raise MessageError("layout_missing")
            modified = path.stat().st_mtime_ns
            if req.get("layoutRevision") != layout_revision(path, modified):
                raise MessageError("layout_changed")
            village, scene = saved_scene(path, modified, th, mode, seed, progress, self.server.sprites, **options)
        groups = self.server.army_library.groups
        scene = fill_defenses(scene, groups, req.get("defenseSeed"))
        defense = defense_for_replay(req.get("defense"), scene, groups)
        return village, scene, defense

    def replay_output(self, document, deployments, ticks, placed, view):
        end_tick = document["end_tick"]
        actor_visuals = (view.synchronized and "actors" in view.layers and view.capture == "timeline"
                         and getattr(self.server.replay, "actor_visuals_available", False))
        capacity = getattr(self.server.replay, "visual_samples", 512) if actor_visuals else 512
        ticks = view.ticks(ticks, end_tick, capacity)
        actor_ticks = view.actor_ticks(end_tick, capacity)
        if actor_ticks or view.projectiles or view.spells or view.defenses:
            if actor_ticks and not getattr(self.server.replay, "actor_frames_available", False):
                raise ReplayUnavailable("actor_frames_unavailable")
            if view.projectiles and not getattr(self.server.replay, "projectile_frames_available", False):
                raise ReplayUnavailable("projectile_frames_unavailable")
            if view.spells and not getattr(self.server.replay, "spell_frames_available", False):
                raise ReplayUnavailable("spell_frames_unavailable")
            if view.defenses and not getattr(self.server.replay, "defense_frames_available", False):
                raise ReplayUnavailable("defense_frames_unavailable")
            options = {"projectiles": True} if view.projectiles else {}
            if actor_visuals:
                options["actor_visuals"] = True
            if view.spells:
                options["spells"] = True
            if view.defenses:
                options["defenses"] = True
            native = self.server.replay.run(document, ticks, view=view.fields, actor_ticks=actor_ticks,
                                            actor_health=view.actor_health, **options)
        else:
            native = self.server.replay.run(document, ticks, view=view.fields)
        response = view.result(native, deployments, ticks, placed, end_tick, actor_ticks)
        if actor_visuals or view.defenses:
            response["motionEvents"] = replay_signals(document, deployments)
        response["inventory"] = recording_inventory(document, deployments, self.server.army_library.groups)
        return response

    def start_live(self, req):
        if not getattr(self.server.replay, "live_available", False):
            raise ReplayUnavailable("live_unavailable")
        projectiles = req.get("projectiles", False)
        spells = req.get("spells", False)
        defenses = req.get("defenses", False)
        actor_visuals = req.get("actorVisuals", False)
        if any(type(value) is not bool for value in (projectiles, spells, defenses, actor_visuals)):
            raise MessageError("invalid_replay_visualization")
        speed = live_speed(req.get("speed", 1))
        village, scene, defense = self.replay_scene(req)
        library = self.server.army_library
        composition, army_town_hall = self.attack_composition(req)
        live_orders = LiveOrders(composition, library, req.get("siege"), squads=True, equipment_town_hall=army_town_hall or req["th"])
        document, _, _, placed = build_replay(village, scene, composition, defense=defense, library=library,
                                               battle_modifier=req.get("battleModifier"), live_orders=live_orders,
                                               army_town_hall=army_town_hall)
        self.json(self.server.live_battles.start(self.server.replay, document, placed, live_orders,
                                                 projectiles=projectiles, spells=spells, defenses=defenses, speed=speed,
                                                 actor_visuals=actor_visuals))

    def live_command(self, identity, operation, req):
        battle = self.server.live_battles.get(identity)
        if operation == "step":
            response = battle.step(req)
            if response.get("recordingAvailable") and req.get("control") != "close" and hasattr(self.server, "studio"):
                from replay_studio import remember
                doc, _, _, _ = battle.recording()
                remember(self, response, doc)
            self.json(response)
            return
        view = ReplayView.parse(req["visualization"])
        document, events, placed, original = battle.recording()
        response = self.replay_output(document, events, recording_ticks(document["end_tick"]), placed, view)
        if req.get("studio"):
            from replay_studio import remember
            remember(self, response, document)
        response["matchesRecording"] = all(response["result"][key] == original[key] for key in RECORDING_SCORE)
        self.json(response)

    def run_recorded_replay(self, req):
        if self.server.replay is None:
            raise ReplayUnavailable("engine_unconfigured")
        view = ReplayView.parse(req.get("visualization"))
        document, expected = recording_input(req.get("recording"))
        response = self.render_recording(document, expected, view, *self.recorded_scene(document))
        if req.get("studio"):
            from replay_studio import remember
            remember(self, response, document)
        self.json(response)

    def recorded_scene(self, document):
        village, placed, crafted = recording_village(document)
        town_hall = village["village"]["town_hall_level"]
        scene = visual_scene(village, self.server.sprites)
        if not scene["playArea"]:
            raise MessageError("requires_home_village")
        set_recorded_defenses(scene, town_hall, crafted)
        return scene, placed, town_hall

    def render_recording(self, document, expected, view, scene, placed, town_hall):
        orders = recording_orders(document, self.server.army_library.groups)
        response = self.replay_output(document, orders, recording_ticks(document["end_tick"]), placed, view)
        response.update(scene=scene, townHall=town_hall)
        if expected is not None:
            response["matchesRecording"] = all(response["result"][key] == expected[key] for key in RECORDING_SCORE)
        return response

    def run_inference(self, req):
        if self.server.replay is None:
            raise ReplayUnavailable("engine_unconfigured")
        snapshots = req.get("snapshots", "timeline")
        if snapshots not in ("timeline", "final", "none"):
            raise MessageError("invalid_snapshot_mode")
        view = ReplayView.parse(req["visualization"]) if "visualization" in req else None
        if view and "snapshots" in req:
            raise MessageError("invalid_replay_visualization")
        if "orders" in req and req["orders"] is None:
            raise MessageError("orders_required")
        village, scene, defense = self.replay_scene(req)
        composition, army_town_hall = self.attack_composition(req)
        document, deployments, ticks, placed = build_replay(
            village, scene, composition, req.get("orders"), defense=defense, library=self.server.army_library,
            battle_modifier=req.get("battleModifier"), army_town_hall=army_town_hall)
        end_tick = document["end_tick"]
        if view:
            response = self.replay_output(document, deployments, ticks, placed, view)
        else:
            ticks = {"timeline": ticks, "final": [end_tick], "none": []}[snapshots]
            native = self.server.replay.run(document, ticks)
            response = sync_result(native, deployments, ticks, placed, end_tick)
        if defense:
            roles = {role for role, _ in defense.values()}
            response["defense"] = {"applied": sorted(roles & REPLAY_ROLES),
                                   "pending": sorted(roles - REPLAY_ROLES), "seed": scene["defenseSeed"]}
        if "battleModifier" in document:
            response["battleModifier"] = req["battleModifier"]
        if req.get("studio"):
            from replay_studio import remember
            remember(self, response, document)
        if req.get("recording") is True:
            response["recording"] = make_recording(document, response["result"])
        self.json(response)


class ViewerServer(ThreadingHTTPServer):
    allow_reuse_address = sys.platform != "win32"
    # A cold replay opens parallel connections for the board and army sprites.
    request_queue_size = 64

    def __init__(self, *args, **kwargs):
        from replay_studio import Studio
        self.studio = Studio()
        self.live_battles = LiveBattles()
        super().__init__(*args, **kwargs)

    def server_close(self):
        self.live_battles.close()
        super().server_close()

    def server_bind(self):
        if sys.platform == "win32":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8788)
    parser.add_argument("--layouts", type=Path, help="directory of personal layouts")
    parser.add_argument("--public-layouts", action=argparse.BooleanOptionalAction,
                        help="Include the villages shipped with the Playground")
    parser.add_argument("--offline-layouts", action="store_true", help="Use the bundled offline selection")
    parser.add_argument("--prefetch-layouts", action="store_true", help="Check all bundled layout documents before startup")
    parser.add_argument("--army-library", type=Path, default=DERIVED / "village-viewer/compositions")
    parser.add_argument("--sprite-archive", type=Path, default=DERIVED / "village-viewer/assets")
    parser.add_argument("--rendered-sprites", type=Path, help="version-matched renders in SWF-name/export-name.png folders")
    parser.add_argument("--replay-adb", type=Path, help="ADB executable for the dedicated offline x86-64 VM")
    parser.add_argument("--apk", type=Path, help="prepare the game engine from the pinned universal APK")
    parser.add_argument("--android-serial", help="run the engine in this offline Android x86-64 VM")
    parser.add_argument("--resident-workers", type=int, help="resident x86-64 workers (0 selects automatically)")
    parser.add_argument("--resident-backend", choices=("linux", "adb"), help="defaults to Linux on Linux, ADB elsewhere")
    parser.add_argument("--resident-bundle", type=Path, help="reuse a prebuilt x86-64 bundle")
    parser.add_argument("--resident-runtime", type=Path, help="local Bionic archive or RL rootfs.tar for Docker")
    parser.add_argument("--resident-data", type=Path, help="restore viewer data from the RL workspace.tar.gz")
    args = parser.parse_args()
    if args.resident_workers is None and (args.apk or args.android_serial):
        args.resident_workers = 2
    if args.resident_workers is None and (args.resident_backend or args.resident_bundle or args.resident_runtime or args.resident_data):
        parser.error("resident backend, bundle and data options require --resident-workers")
    backend = args.resident_backend or ("adb" if args.android_serial or args.replay_adb or sys.platform != "linux" else "linux")
    if args.resident_runtime and backend != "linux":
        parser.error("--resident-runtime uses the Linux backend")
    if backend == "linux" and (args.replay_adb or args.android_serial):
        parser.error("ADB options select the Android backend")
    if args.apk and args.resident_bundle:
        parser.error("Choose an APK to prepare or a prebuilt bundle")
    if args.apk:
        try:
            args.resident_bundle = prepare(args.apk)
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
            parser.exit(1, f"Could not prepare the game runtime: {error}\n")
    elif args.resident_workers is not None and args.resident_bundle is None and ready_bundle(PREPARED_BUNDLE):
        if backend == "adb" or args.resident_runtime or DEFAULT_BIONIC.is_file():
            args.resident_bundle = PREPARED_BUNDLE
    if backend == "linux" and args.resident_bundle == PREPARED_BUNDLE and args.resident_runtime is None:
        if not DEFAULT_BIONIC.is_file():
            parser.error("Prepare the Android userland with tools/clash-replay/export_bionic.py or supply --resident-runtime.")
        args.resident_runtime = DEFAULT_BIONIC
    if args.resident_data or (args.resident_workers is not None and not args.apk
                              and not matching_database(DATABASE.parent)):
        archive = args.resident_data or (args.resident_runtime or DEFAULT_RUNTIME).with_name("workspace.tar.gz")
        if not archive.is_file() and not args.resident_data:
            parser.error("Provide the universal game APK with --apk to prepare local combat data.")
        try:
            restore_viewer_data(archive)
            if not matching_database(DATABASE.parent):
                raise SimulationError("The archive does not contain the supported game database.")
        except (OSError, ValueError, SimulationError) as error:
            parser.exit(1, f"Could not prepare Clash Playground data: {error}\n")
    with ExitStack() as resources:
        server = resources.enter_context(ViewerServer(("127.0.0.1", args.port), Viewer))
        try:
            use_public = args.public_layouts if args.public_layouts is not None else args.layouts is None
            public = BundledLayouts() if use_public or args.offline_layouts or args.prefetch_layouts else None
            if args.prefetch_layouts:
                for key in public.index:
                    json.loads(public.path_for(key).read_bytes())
            if public is not None and args.layouts is None:
                server.layouts = public
            else:
                server.layouts = Layouts(args.layouts or LAYOUTS, public)
        except (OSError, ValueError) as error:
            parser.exit(1, f"Could not load Playground villages: {error}\n")
        server.sprites = Sprites(args.sprite_archive, args.rendered_sprites)
        server.army_library = CompositionLibrary(args.army_library, server.sprites)
        server.replay = None
        if args.resident_workers is not None:
            try:
                if backend == "linux":
                    worker_command = linux_worker_command(archive=args.resident_runtime, bundle=args.resident_bundle)
                    pool = ReplayPool(args.resident_workers, worker_command=worker_command)
                else:
                    adb = args.replay_adb or shutil.which("adb") or DEFAULT_ADB
                    pool = ReplayPool(args.resident_workers, adb=adb, bundle=args.resident_bundle,
                                      android_serial=args.android_serial)
                server.replay = resources.enter_context(pool)
            except (OSError, ValueError, SimulationError, subprocess.SubprocessError) as error:
                parser.exit(1, f"Could not start the simulation engine: {error}\n")
        resources.callback(server.live_battles.close)
        print(f"{tr('en', 'app_title')} — http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
