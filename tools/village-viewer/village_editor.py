"""Editor palette and conversion of authored Home Villages for the existing viewer."""
import hashlib
import json
from functools import lru_cache
from pathlib import Path

from armies import DATABASE
from trial_stats import building_stats

FORMAT = "clash-playground-village"
HOME_SIZE = 44
HOME_TRAPS = {"Bomb", "Spring Trap", "Air Bomb", "Giant Bomb", "Seeking Air Mine",
              "Skeleton Trap", "Tornado Trap", "Giga Bomb"}
HALLS = {"Town Hall", "BB Builder Hall", "BB OTTOs Outpost", "Capital Hall", "District Hall"}


def _placement_art(sprites, mode, name, rows, entry):
    """Resolve the actual export for each level. Names are shared across villages."""
    entry["images"] = []
    for level, row in enumerate(rows, 1):
        source = Path(row.get("SWF") or rows[0]["SWF"]).stem
        export = row.get("ExportName") or row.get("ExportNameDefault")
        folder = "editor-" + source
        url = sprites.references.get((folder, export))
        if entry["group"] == "wall":
            if mode == "home":
                styles = sprites.wall_styles.get(level, {})
            else:
                # The fixed viewport in render_editor_sprites.py preserves the wall anchor.
                styles = {}
                for style, middle in (("standard", ""), ("corner", "_corner")):
                    styles[style] = {
                        join: {"url": pose, "x": -128, "y": -160}
                        for join, suffix in enumerate(("", "_1", "_2", "_3"))
                        if (pose := sprites.references.get((folder, export + middle + suffix)))
                    }
            if styles.get("standard", {}).get(0):
                entry.setdefault("walls", {})[level] = styles
                url = styles["standard"][0]["url"]
        if not url:
            # Never substitute a Home graphic for a same-named Capital or Builder object.
            url = sprites.rendered.get((source, export)) or sprites.references.get((source, export))
            if not url and mode == "home":
                url = (sprites.for_placement(name, level, row, rows[0]) or {}).get("url")
        entry["images"].append(url)


@lru_cache(maxsize=2)
def catalogue(sprites=None):
    # Capital records have no GlobalID. Keep keys local to a mode and join by table and name.
    modes = {"home": {}, "builder": {}, "capital": {}}
    files = {}
    preview_only = {}
    for table in ("buildings", "traps", "hero_flags", "capital_buildings", "capital_traps"):
        for path in sorted((DATABASE / table).glob("*.json")):
            entity = json.loads(path.read_bytes())
            name = entity["identity"]["name"]
            rows = [row["raw_fields"] for row in entity["rows"]]
            first = rows[0]
            category = first.get("BuildingClass", "")
            if table.startswith("capital_"):
                mode = "capital"
            elif name.startswith("BB "):
                mode = "builder"
            else:
                mode = "home"
                if (category.startswith("Npc") or name.startswith("Unused") or
                        name in {"Town Hall 18 Teaser", "Town Hall 17 Upgrading"} or
                        (table == "traps" and name not in HOME_TRAPS)):
                    continue
            group = {"Defense": "defense", "Wall": "wall", "Resource": "resource", "Army": "army"}.get(category, "other")
            if table.endswith("traps"):
                group = "trap"
            if name in HALLS:
                group = "hall"
            key = name.removeprefix("BB ")
            if key in modes[mode]:
                raise ValueError(f"Duplicate editor entry {mode}/{key}")
            modes[mode][key] = {
                "w": int(first["Width"]), "h": int(first["Height"]), "group": group,
                "hp": [int(row.get("Hitpoints") or 0) for row in rows],
                "stage": int(first.get("Stage") or 0) if mode == "builder" else 0,
            }
            if sprites is not None:
                _placement_art(sprites, mode, name, rows, modes[mode][key])
            if mode == "home" and name == "Sour Elixir Cauldron":
                # Present in some old layouts but no longer buildable.
                preview_only[key] = modes[mode].pop(key)
                continue
            if mode != "home":
                entry = modes[mode][key]
                if key == "Healing Hut":
                    entry["recovery"] = [int(row.get("HealthRecoveryPercent") or 0) for row in rows]
                if group == "trap" or first.get("AttackRange"):
                    entry["combat"] = building_stats(rows, group == "trap")
                if first.get("Hidden") == "TRUE":
                    entry["hidden"] = True
                if first.get("DirectionCount") == "4":
                    entry["modes"] = ["se", "sw", "nw", "ne"]
                elif first.get("HasAltMode") == "TRUE":
                    entry["modes"] = ["ground", "air"]
                elif first.get("AltAttackMode") == "TRUE":
                    entry["modes"] = ["long", "fast"] if key == "Archer Tower" else ["ground", "air"]
                if sprites is not None and "modes" in entry:
                    folder = "editor-" + Path(first["SWF"]).stem
                    if first.get("DirectionCount") == "4":
                        entry["modeImages"] = {
                            direction: [sprites.references.get((folder, f"{row['ExportName']}_{i}")) for row in rows]
                            for i, direction in enumerate(entry["modes"])
                        }
                    else:
                        field = "ExportNameAir" if group == "trap" else "AlternateExportName"
                        entry["modeImages"] = {
                            entry["modes"][1]: [sprites.references.get((folder, row.get(field))) for row in rows]
                        }
                if first.get("AttackRange"):
                    entry["weapon"] = {
                        "range": int(first["AttackRange"]) / 100, "min": int(first.get("MinAttackRange") or 0) / 100,
                        "ground": first.get("GroundTargets") == "TRUE", "air": first.get("AirTargets") == "TRUE",
                        "speed": int(first.get("AttackSpeed") or 800),
                    }
                    if first.get("AltAttackMode") == "TRUE":
                        entry["weapon"]["altRange"] = int(first["AltAttackRange"]) / 100
                        entry["weapon"]["altSpeed"] = int(first["AltAttackSpeed"])
                if group == "trap":
                    entry["air"] = first.get("AirTrigger") == "TRUE"
                    entry["ground"] = first.get("GroundTrigger") == "TRUE"
            if mode == "home":
                files[key] = (table, path)
    districts = sorted((json.loads(p.read_bytes())
                        for p in (DATABASE / "capital_districts").glob("*.json")),
                       key=lambda item: item["identity"]["record_start_csv_row"])
    areas = {}
    for district in districts:
        fields = district["rows"][0]["raw_fields"]
        areas[district["identity"]["name"]] = [
            int(fields["DeployArea" + key]) for key in ("X", "Y", "Width", "Height")]
    terrain = {}
    for path in sorted((DATABASE / "capital_obstacles").glob("*.json")):
        row = json.loads(path.read_bytes())["rows"][0]["raw_fields"]
        if row.get("IsTombstone") == "TRUE":
            continue
        terrain[int(row["GlobalID"]) - 65_000_000] = {
            "w": int(row["Width"]), "h": int(row["Height"]),
            "passable": row["Passable"] == "TRUE", "water": row["IsWater"] == "TRUE",
            "buildable": row["IsBuildable"] == "TRUE", "jumpable": row.get("Jumpable") == "TRUE",
            "url": sprites.references.get(("editor-decos_cc", row["ExportName"])) if sprites else None,
        }
    margin = next((DATABASE / "globals").glob("capital-building-no-deploy-margin-*.json"))
    data = {"modes": modes, "previewOnly": preview_only, "districts": list(areas), "deployAreas": areas, "terrainArt": terrain,
            "deployMargin": int(json.loads(margin.read_bytes())["rows"][0]["raw_fields"]["NumberValue"])}
    return data, files


@lru_cache(maxsize=64)
def _entity(path):
    return json.loads(path.read_bytes())


@lru_cache(maxsize=32)
def _preview_levels(th):
    """Choose representative artwork once per TH, independent of trial settings."""
    _, files = catalogue()
    levels = {}
    for name, (_, path) in files.items():
        rows = _entity(path)["rows"]
        levels[name] = max((i for i, row in enumerate(rows, 1)
                            if int(row["raw_fields"].get("TownHallLevel") or 0) <= th), default=1)
    levels["Town Hall"] = th
    return levels


@lru_cache(maxsize=192)
def home_preview(path, modified, th, aliases_path):
    """Only return editor placements from the indexed file. A preview is never a battle input."""
    data = json.loads(path.read_bytes())
    source = data if data.get("format") == "json-clash-layout" else data["village"]
    objects = source["layout"]["objects"]
    if not isinstance(objects, list) or not 1 <= len(objects) <= HOME_SIZE ** 2:
        raise ValueError("Invalid preview")
    catalog = catalogue()[0]
    palette = catalog["modes"]["home"]
    levels = _preview_levels(th)
    provenance = data.get("provenance", {})
    aliases = _entity(aliases_path)
    names = {}
    if (provenance.get("apk_sha256") == aliases["apk_sha256"]
            and provenance.get("content_version") == aliases["content_version"]):
        names = {alias["runtime_global_id"]: alias["name"] for alias in aliases["aliases"]}
    items = []
    for item in objects:
        ref = item["data"]
        name = names[ref["global_id"]] if ref.get("table") == "runtime_unmapped" else ref["name"]
        definition = palette.get(name) or catalog["previewOnly"][name]
        x, y = item["x"], item["y"]
        if (type(x) is not int or type(y) is not int or
                not 3 <= x <= 3 + HOME_SIZE - definition["w"] or
                not 3 <= y <= 3 + HOME_SIZE - definition["h"]):
            raise ValueError("Outside Home board")
        level = item.get("level")
        if level is None:
            level = levels.get(name, 1)
        if type(level) is not int or not 1 <= level <= len(definition["hp"]):
            raise ValueError("Invalid preview level")
        items.append({"key": name, "x": x - 3, "y": y - 3, "level": level})
    return json.dumps(items, separators=(",", ":")).encode()


def home_village(document, th):
    """Only allow authored Home layouts through to the Home simulation.

    Never accept raw native IDs, dimensions, definitions or level indexes from a client.
    Coordinates refer to the buildable area, inside the three-tile deployment border.
    """
    if (not isinstance(document, dict) or document.get("format") != FORMAT or
            type(document.get("version")) is not int or document["version"] != 1 or
            document.get("kind") != "home" or type(th) is not int):
        raise ValueError("Expected an editor Home Village")
    boards = document.get("boards")
    if (not isinstance(boards, list) or len(boards) != 1 or not isinstance(boards[0], dict)
            or boards[0].get("id") != "home"):
        raise ValueError("Expected one Home board")
    items = boards[0].get("items")
    if not isinstance(items, list) or not 1 <= len(items) <= HOME_SIZE ** 2:
        raise ValueError("Invalid editor layout")
    data, files = catalogue()
    palette = data["modes"]["home"]
    objects, definitions, occupied, halls = [], {}, set(), []
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            raise ValueError("Invalid placement")
        key, x, y, level = (item.get(k) for k in ("key", "x", "y", "level"))
        if not isinstance(key, str) or key not in palette or any(type(v) is not int for v in (x, y, level)):
            raise ValueError("Invalid Home placement")
        spec = palette[key]
        if (not 1 <= level <= len(spec["hp"]) or not 0 <= x <= HOME_SIZE - spec["w"]
                or not 0 <= y <= HOME_SIZE - spec["h"]):
            raise ValueError(f"Invalid position or level for {key}")
        cells = {(x + dx, y + dy) for dx in range(spec["w"]) for dy in range(spec["h"])}
        if not cells.isdisjoint(occupied):
            raise ValueError(f"Overlapping placement of {key}")
        occupied.update(cells)
        if key == "Town Hall":
            halls.append(level)
        table, path = files[key]
        entity = _entity(path)
        # The existing Home pipeline has a separate, verified alias for the flag.
        gid = 94_000_000 if table == "hero_flags" else entity["identity"]["global_id"]
        definition = f"{table}:{gid}"
        definitions[definition] = {"entity": entity}
        objects.append({"record_index": i, "x": x + 3, "y": y + 3, "level": level,
                        "level_index": level - 1, "definition_key": definition, "state": {},
                        "kind": "trap" if table == "traps" else "building",
                        "data": {"table": table, "global_id": gid, "name": key}})
    if halls != [th]:
        raise ValueError("Expected exactly one matching Town Hall")
    provenance = json.loads((DATABASE / "manifest.json").read_bytes())["provenance"]
    digest = hashlib.sha256(json.dumps(objects, sort_keys=True).encode()).hexdigest()
    return {"generation": {"mode": "editor", "target_town_hall_level": th},
            "provenance": {"source_apk_sha256": provenance["apk_sha256"], "source_jcl_sha256": digest,
                           "source_content_version": provenance["content_version"], "origin": FORMAT},
            "definitions": definitions, "village": {"layout": {"objects": objects}, "town_hall_level": th}}
