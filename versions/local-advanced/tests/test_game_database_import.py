"""Independent completeness checks for the imported game catalogue and coverage."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile


ROOT = Path(__file__).resolve().parents[1]
RECEIPT = json.loads((ROOT / "data" / "game_database-import.json").read_text(encoding="utf-8"))
ARCHIVE = ROOT / "data" / RECEIPT["archive_file"]
TYPE_FOLDERS = {
    "buildings": ("buildings", "BuildingLevel"),
    "troops": ("troops", "VisualLevel"),
    "siege-machines": ("troops", "VisualLevel"),
    "spells": ("spells", "Level"),
    "traps": ("traps", "Level"),
    "pets": ("pets", "TroopLevel"),
    "heroes": ("heroes", "VisualLevel"),
    "equipment": ("character_items", "Level"),
    "projectiles": ("projectiles", None),
    "weapons": ("weapons", "Level"),
    "abilities": ("special_abilities", "Level"),
}


class ImportedGameDatabaseTests(unittest.TestCase):
    def test_home_village_attack_duration_source(self) -> None:
        path = "globals/attack-length-sec-1200bd28f2.json"
        with zipfile.ZipFile(ARCHIVE) as archive:
            contents = archive.read(path)
        self.assertEqual(hashlib.sha256(contents).hexdigest(),
                         "08585bd81e9443d5242c166827198b54900066e6dff80cd5106238cb41fdadea")
        record = json.loads(contents)
        self.assertEqual(record["identity"]["source_table"], "globals.csv")
        self.assertEqual(record["identity"]["record_start_csv_row"], 48)
        self.assertEqual(record["rows"][0]["raw_fields"]["NumberValue"], "180")

    def test_archive_and_generated_files_are_current(self) -> None:
        result = subprocess.run(
            [sys.executable, str(ROOT / "tools" / "import_game_database.py"), "--check"],
            cwd=ROOT, capture_output=True, text=True, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_every_source_entity_and_explicit_level_is_in_inventory(self) -> None:
        coverage = json.loads((ROOT / "state/integration/coverage.json").read_text(encoding="utf-8"))["entities"]
        self.assertEqual(hashlib.sha256(ARCHIVE.read_bytes()).hexdigest(), RECEIPT["archive_sha256"])
        with zipfile.ZipFile(ARCHIVE) as archive:
            manifest = json.loads(archive.read("manifest.json"))
            self.assertEqual(len(archive.namelist()), RECEIPT["file_count"])
            self.assertEqual(len(manifest["table_folders"]), manifest["counts"]["tables"])
            names = archive.namelist()
            all_entity_paths = [
                name for name in names
                if name.count("/") == 1 and name.endswith(".json")
                and name.split("/")[0] in set(manifest["table_folders"].values())
            ]
            self.assertEqual(len(all_entity_paths), manifest["counts"]["entities"])
            physical_rows = sum(len(json.loads(archive.read(name))["rows"]) for name in all_entity_paths)
            self.assertEqual(physical_rows, manifest["counts"]["physical_rows"])

            counts = {}
            implemented_counts = {}
            for slug, (folder, marker) in TYPE_FOLDERS.items():
                markdown = (ROOT / "state" / f"{slug}.md").read_text(encoding="utf-8")
                records = {}
                statuses = {}
                for line in markdown.splitlines():
                    if not line.startswith("| ") or "`" not in line:
                        continue
                    cells = [cell.strip() for cell in re.split(r"(?<!\\)\|", line)[1:-1]]
                    if not cells[-1].startswith("`"):
                        continue
                    levels = cells[2]
                    path = cells[-1].strip("`")
                    self.assertNotIn(path, records, path)
                    records[path] = levels
                    statuses[path] = cells[-2]
                expected = {}
                for name in all_entity_paths:
                    if not name.startswith(folder + "/"):
                        continue
                    entity = json.loads(archive.read(name))
                    first = entity["rows"][0]["raw_fields"]
                    siege = first.get("ProductionBuilding") == "Siege Workshop"
                    if folder == "troops" and siege != (slug == "siege-machines"):
                        continue
                    levels = []
                    for row in entity["rows"]:
                        if marker is None:
                            self.assertEqual(row["explicit_level_markers"], {}, (name, row["csv_row"]))
                        else:
                            self.assertIn(marker, row["explicit_level_markers"], (name, row["csv_row"]))
                            level = str(row["explicit_level_markers"][marker])
                            if level not in levels:
                                levels.append(level)
                    expected[name] = ", ".join(levels) if levels else "— (no explicit level marker)"
                self.assertEqual(records, expected, f"Missing entity or level in {slug}")
                counts[slug] = len(expected)
                implemented_counts[slug] = 0
                for path, status in statuses.items():
                    entity = json.loads(archive.read(path))
                    source_id = str(entity["identity"].get("global_id"))
                    if source_id in coverage:
                        implemented_counts[slug] += 1
                        self.assertIn("Implemented (policy)", status, path)
                        sheet = ROOT / "state/integration" / coverage[source_id]["sheet"]
                        self.assertTrue(sheet.is_file(), path)
                    else:
                        self.assertEqual(status, "Not implemented", path)
            self.assertEqual(counts["troops"] + counts["siege-machines"],
                             sum(name.startswith("troops/") for name in all_entity_paths))

            summary = (ROOT / "state" / "README.md").read_text(encoding="utf-8")
            for slug, count in counts.items():
                active = implemented_counts[slug]
                self.assertRegex(summary, rf"\]\({re.escape(slug)}\.md\) \| {count} \| {count} \| {active} \| {count-active} \|")
            grand_total = sum(counts.values())
            active_total = sum(implemented_counts.values())
            self.assertEqual(active_total, len(coverage))
            self.assertIn(f"| **Total across listed types** | **{grand_total}** | **{grand_total}** | **{active_total}** | **{grand_total-active_total}** |", summary)

    def test_local_source_matches_import_when_available(self) -> None:
        source = Path(RECEIPT["source_root"])
        if not source.is_dir():
            self.skipTest("Original source directory is unavailable on this machine")
        result = subprocess.run(
            [sys.executable, str(ROOT / "tools" / "import_game_database.py"),
             "--check", "--source", str(source)],
            cwd=ROOT, capture_output=True, text=True, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_weapon_building_links_are_exact_and_bidirectional(self) -> None:
        building_markdown = (ROOT / "state" / "buildings.md").read_text(encoding="utf-8")
        weapon_markdown = (ROOT / "state" / "weapons.md").read_text(encoding="utf-8")
        with zipfile.ZipFile(ARCHIVE) as archive:
            weapon_files = {
                json.loads(archive.read(name))["identity"]["name"]: name
                for name in archive.namelist()
                if name.startswith("weapons/") and name.count("/") == 1 and name.endswith(".json")
            }
            self.assertEqual(len(weapon_files), 14)
            referenced = set()
            link_count = 0
            for name in archive.namelist():
                if not (name.startswith("buildings/") and name.count("/") == 1 and name.endswith(".json")):
                    continue
                building = json.loads(archive.read(name))
                building_id = building["identity"]["global_id"]
                building_name = building["identity"]["name"]
                building_line = next(line for line in building_markdown.splitlines() if line.endswith(f"`{name}` |"))
                self.assertIn(f'<a id="building-{building_id}"></a>', building_line)
                for row in building["rows"]:
                    level = row["explicit_level_markers"]["BuildingLevel"]
                    for column in ("Weapon", "UnlockWeaponMode"):
                        weapon_name = row["raw_fields"].get(column, "")
                        if not weapon_name:
                            continue
                        self.assertIn(weapon_name, weapon_files, (name, row["csv_row"], column))
                        referenced.add(weapon_name)
                        link_count += 1
                        weapon_path = weapon_files[weapon_name]
                        weapon_line = next(line for line in weapon_markdown.splitlines() if line.endswith(f"`{weapon_path}` |"))
                        self.assertIn(
                            f"[{weapon_name}](weapons.md#weapon-{Path(weapon_path).stem}) (level {level}; `{column}`)",
                            building_line,
                        )
                        self.assertIn(
                            f"[{building_name}](buildings.md#building-{building_id}) (level {level}; `{column}`)",
                            weapon_line,
                        )
            self.assertEqual(link_count, 12)
            self.assertEqual(set(weapon_files) - referenced, {"Townhall18", "Unused"})
            for name in set(weapon_files) - referenced:
                path = weapon_files[name]
                line = next(line for line in weapon_markdown.splitlines() if line.endswith(f"`{path}` |"))
                self.assertIn("— (no source building reference)", line)

    def test_ability_troop_level_markers_are_preserved(self) -> None:
        markdown = (ROOT / "state" / "abilities.md").read_text(encoding="utf-8")
        with zipfile.ZipFile(ARCHIVE) as archive:
            for name in archive.namelist():
                if not (name.startswith("special_abilities/") and name.count("/") == 1 and name.endswith(".json")):
                    continue
                entity = json.loads(archive.read(name))
                levels = []
                for row in entity["rows"]:
                    value = row["explicit_level_markers"].get("TroopLevel")
                    if value is not None and value not in levels:
                        levels.append(value)
                line = next(line for line in markdown.splitlines() if line.endswith(f"`{name}` |"))
                cells = [cell.strip() for cell in re.split(r"(?<!\\)\|", line)[1:-1]]
                self.assertEqual(cells[3], ", ".join(map(str, levels)) if levels else "—", name)

    def test_check_rejects_omitted_entity_and_level(self) -> None:
        sys.path.insert(0, str(ROOT))
        from tools import import_game_database as importer

        with tempfile.TemporaryDirectory() as directory:
            state = Path(directory)
            for slug in (*TYPE_FOLDERS, "README"):
                name = f"{slug}.md"
                (state / name).write_bytes((ROOT / "state" / name).read_bytes())
            with patch.object(importer, "STATE", state):
                path = state / "siege-machines.md"
                original = path.read_text(encoding="utf-8")
                lines = original.splitlines(keepends=True)
                path.write_text("".join(line for line in lines if "`troops/4000051-" not in line), encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "Inventory is missing or stale"):
                    importer.run(None, True)
                path.write_text(original, encoding="utf-8")

                path = state / "heroes.md"
                original = path.read_text(encoding="utf-8")
                self.assertIn("1, 2, 3", original)
                path.write_text(original.replace("1, 2, 3", "1, 3", 1), encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "Inventory is missing or stale"):
                    importer.run(None, True)
                path.write_text(original, encoding="utf-8")

                path = state / "weapons.md"
                original = path.read_text(encoding="utf-8")
                path.write_text("".join(line for line in original.splitlines(keepends=True)
                                        if "`weapons/townhall18-" not in line), encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "Inventory is missing or stale"):
                    importer.run(None, True)
                path.write_text(original, encoding="utf-8")

                path = state / "abilities.md"
                original = path.read_text(encoding="utf-8")
                self.assertIn("1, 2, 3", original)
                path.write_text(original.replace("1, 2, 3", "1, 3", 1), encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "Inventory is missing or stale"):
                    importer.run(None, True)


if __name__ == "__main__":
    unittest.main()
