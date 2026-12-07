"""Import a lossless game-data snapshot and render coverage inventories."""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
STATE = ROOT / "state"
RECEIPT = DATA / "game_database-import.json"
COVERAGE = STATE / "integration" / "coverage.json"
TYPES = (
    ("buildings", "Buildings", "buildings", "BuildingLevel"),
    ("troops", "Troops", "troops", "VisualLevel"),
    ("siege-machines", "Siege machines", "troops", "VisualLevel"),
    ("spells", "Spells", "spells", "Level"),
    ("traps", "Traps", "traps", "Level"),
    ("pets", "Pets", "pets", "TroopLevel"),
    ("heroes", "Heroes", "heroes", "VisualLevel"),
    ("equipment", "Equipment", "character_items", "Level"),
    ("projectiles", "Projectiles", "projectiles", None),
    ("weapons", "Weapons", "weapons", "Level"),
    ("abilities", "Abilities", "special_abilities", "Level"),
)


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def json_bytes(value: object) -> bytes:
    return (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def archive_name(manifest: dict) -> str:
    version = manifest["provenance"]["content_version"]
    if not version or any(c not in "0123456789." for c in version):
        raise ValueError("Invalid content version in source manifest")
    return f"game_database-{version}.zip"


def validate_source(source: Path) -> tuple[dict, list[Path]]:
    manifest_path = source / "manifest.json"
    manifest = json.loads(manifest_path.read_bytes())
    if manifest.get("format") != "game-database-v1":
        raise ValueError("Unsupported game database format")
    folders = manifest["table_folders"]
    if len(folders) != manifest["counts"]["tables"]:
        raise ValueError("Source table count differs from manifest")
    for _, _, folder, _ in TYPES:
        if folder not in folders.values():
            raise ValueError(f"Missing source folder: {folder}")
    files = sorted((p for p in source.rglob("*") if p.is_file()), key=lambda p: p.relative_to(source).as_posix())
    if not files or not (source / "raw_csv" / "manifest.json").is_file():
        raise ValueError("Source database is incomplete")
    entity_count = 0
    row_count = 0
    for folder in folders.values():
        for path in (source / folder).glob("*.json"):
            entity = json.loads(path.read_bytes())
            if entity.get("schema_version") != "game-database-entity-v1":
                raise ValueError(f"Unsupported entity schema: {path}")
            entity_count += 1
            row_count += len(entity["rows"])
    if entity_count != manifest["counts"]["entities"] or row_count != manifest["counts"]["physical_rows"]:
        raise ValueError("Source entities or physical rows differ from manifest")
    return manifest, files


def make_archive(source: Path, manifest: dict, files: list[Path]) -> tuple[Path, bytes]:
    output = DATA / archive_name(manifest)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in files:
            relative = path.relative_to(source).as_posix()
            info = zipfile.ZipInfo(relative, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    contents = buffer.getvalue()
    if output.exists() and output.read_bytes() != contents:
        raise ValueError(f"Existing version-pinned archive differs: {output}")
    return output, contents


def escaped(value: object) -> str:
    return str(value).replace("|", "\\|").replace("\n", " ")


def level_list(entity: dict, marker: str | None) -> list[int | str]:
    levels: list[int | str] = []
    for row in entity["rows"]:
        markers = row["explicit_level_markers"]
        if marker is None:
            if markers:
                raise ValueError(f"Unexpected level markers in {entity['identity']['name']} CSV row {row['csv_row']}: {markers}")
            continue
        if marker not in markers:
            raise ValueError(f"Missing {marker} marker in {entity['identity']['name']} CSV row {row['csv_row']}")
        level = markers[marker]
        if level not in levels:
            levels.append(level)
    return levels


def optional_marker_list(entity: dict, marker: str) -> list[int | str]:
    values: list[int | str] = []
    for row in entity["rows"]:
        value = row["explicit_level_markers"].get(marker)
        if value is not None and value not in values:
            values.append(value)
    return values


def building_weapon_references(
    buildings: list[tuple[str, dict]], weapons: list[tuple[str, dict]],
) -> tuple[dict[str, list[tuple[str, str, str]]], dict[str, list[tuple[str, str, str]]]]:
    """Return exact source-field links; do not inherit blank continuation cells."""
    weapon_names = {entity["identity"]["name"] for _, entity in weapons}
    building_links: dict[str, list[tuple[str, str, str]]] = {}
    weapon_links: dict[str, list[tuple[str, str, str]]] = {name: [] for name in weapon_names}
    for path, building in buildings:
        links = []
        for row in building["rows"]:
            for column in ("Weapon", "UnlockWeaponMode"):
                value = row["raw_fields"].get(column, "")
                if not value:
                    continue
                if value not in weapon_names:
                    raise ValueError(f"Unresolved {column} reference in {path} CSV row {row['csv_row']}: {value}")
                level = str(row["explicit_level_markers"]["BuildingLevel"])
                links.append((value, level, column))
                weapon_links[value].append((path, level, column))
        building_links[path] = links
    return building_links, weapon_links


def source_table(folder: str) -> str:
    return "characters.csv" if folder == "troops" else f"{folder}.csv"


def read_entities(archive: zipfile.ZipFile, folder: str) -> list[tuple[str, dict]]:
    entities = []
    for name in sorted(archive.namelist()):
        if name.startswith(folder + "/") and name.endswith(".json") and name.count("/") == 1:
            entity = json.loads(archive.read(name))
            entities.append((name, entity))
    return entities


def inventories(archive_path: Path, receipt: dict) -> dict[Path, bytes]:
    rendered: dict[Path, bytes] = {}
    totals = []
    coverage = json.loads(COVERAGE.read_text(encoding="utf-8"))
    if coverage.get("format") != "clash-battle-engine-coverage-v1":
        raise ValueError("Unsupported integration coverage format")
    implemented = coverage["entities"]
    seen_implemented: set[str] = set()
    with zipfile.ZipFile(archive_path) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        if digest(archive.read("manifest.json")) != receipt["source_manifest_sha256"]:
            raise ValueError("Archive manifest does not match import receipt")
        if len(archive.namelist()) != receipt["file_count"]:
            raise ValueError("Archive file count does not match import receipt")
        folders = {folder for _, _, folder, _ in TYPES}
        by_folder = {folder: read_entities(archive, folder) for folder in folders}
        all_entity_count = sum(len(read_entities(archive, folder)) for folder in manifest["table_folders"].values())
        if all_entity_count != manifest["counts"]["entities"]:
            raise ValueError("Archive entity count differs from source manifest")
        building_links, weapon_links = building_weapon_references(by_folder["buildings"], by_folder["weapons"])
        building_by_path = dict(by_folder["buildings"])
        weapon_file_by_name = {entity["identity"]["name"]: name for name, entity in by_folder["weapons"]}
        for slug, title, folder, marker in TYPES:
            records = []
            for name, entity in by_folder[folder]:
                expected_table = source_table(folder)
                if entity["identity"]["source_table"] != expected_table:
                    raise ValueError(f"Wrong source table in {name}")
                first = entity["rows"][0]["raw_fields"]
                siege = first.get("ProductionBuilding") == "Siege Workshop"
                if folder == "troops" and siege != (slug == "siege-machines"):
                    continue
                records.append((name, entity))
            records.sort(key=lambda pair: (pair[1]["identity"]["name"].casefold(), pair[0]))
            if marker is None:
                level_note = "No explicit level marker exists in this source table. Name suffixes are not treated as levels."
            else:
                level_note = f"Levels below are distinct explicit `{marker}` row markers in source order; each source row is a physical CSV row, not a resolved gameplay level. Repeated markers and blank source cells remain unchanged in the archive."
            lines = [
                f"# {title}", "",
                f"Source: [{archive_path.name}](../data/{archive_path.name}), game content {manifest['provenance']['content_version']} (APK {manifest['provenance']['apk_version']}).",
                f"Source table: `{source_table(folder)}`. {level_note}",
                "Combat status is per entity and level. Implemented entries use the scoped 16 ms Core combat ruleset and include documented simulator policies.", "",
            ]
            if slug == "weapons":
                lines += ["Building references below are exact, nonblank `Weapon` or `UnlockWeaponMode` source values. They do not establish when a weapon is active or how it behaves.", ""]
            elif slug == "abilities":
                lines += ["`TroopLevel` is shown separately when the source row marks it; it is not inferred from `Level`.", ""]
            extra_header = {"buildings": "Weapon references", "weapons": "Building references", "abilities": "TroopLevel markers"}.get(slug)
            headers = ["Entity", "Source ID", "Available explicit levels"]
            if extra_header:
                headers.append(extra_header)
            headers += ["Combat implementation", "Source record"]
            lines += ["| " + " | ".join(headers) + " |", "| " + " | ".join("---" for _ in headers) + " |"]
            for name, entity in records:
                identity = entity["identity"]
                values = level_list(entity, marker)
                levels = ", ".join(str(v) for v in values) if values else "— (no explicit level marker)"
                source_id = identity.get("global_id")
                status = "Not implemented"
                if source_id is not None and str(source_id) in implemented:
                    key = str(source_id)
                    if key in seen_implemented:
                        raise ValueError(f"Duplicate implemented entity {key}")
                    entry = implemented[key]
                    supported = entry["levels"]
                    if isinstance(supported, str):
                        start, end = map(int, supported.split("-"))
                        supported = list(range(start, end + 1))
                    if not supported or any(level not in values for level in supported):
                        raise ValueError(f"Implemented level absent from source: {key}")
                    sheet = COVERAGE.parent / entry["sheet"]
                    if not sheet.is_file():
                        raise ValueError(f"Implemented entity sheet missing: {sheet}")
                    seen_implemented.add(key)
                    selected = ", ".join(str(level) for level in supported)
                    status = f"[Implemented (policy): {selected}](integration/{entry['sheet']})"
                    unsupported = [str(level) for level in values if level not in supported]
                    if unsupported:
                        status += f"; unsupported: {', '.join(unsupported)}"
                display_name = escaped(identity["name"])
                extra = None
                if slug == "buildings":
                    display_name = f'<a id="building-{source_id}"></a>{display_name}'
                    links = []
                    for weapon_name, level, column in building_links[name]:
                        weapon_path = weapon_file_by_name[weapon_name]
                        links.append(f"[{escaped(weapon_name)}](weapons.md#weapon-{Path(weapon_path).stem}) (level {level}; `{column}`)")
                    extra = "; ".join(links) if links else "—"
                elif slug == "weapons":
                    display_name = f'<a id="weapon-{Path(name).stem}"></a>{display_name}'
                    links = []
                    for building_path, level, column in weapon_links[identity["name"]]:
                        building = building_by_path[building_path]
                        building_id = building["identity"]["global_id"]
                        building_name = building["identity"]["name"]
                        links.append(f"[{escaped(building_name)}](buildings.md#building-{building_id}) (level {level}; `{column}`)")
                    extra = "; ".join(links) if links else "— (no source building reference)"
                elif slug == "abilities":
                    other_levels = optional_marker_list(entity, "TroopLevel")
                    extra = ", ".join(str(v) for v in other_levels) if other_levels else "—"
                cells = [display_name, str(source_id) if source_id is not None else "—", levels]
                if extra is not None:
                    cells.append(extra)
                cells += [status, f"`{name}`"]
                lines.append("| " + " | ".join(cells) + " |")
            lines.append("")
            rendered[STATE / f"{slug}.md"] = "\n".join(lines).encode("utf-8")
            totals.append((slug, title, len(records), sum(str(entity["identity"].get("global_id")) in seen_implemented for _, entity in records)))
    if seen_implemented != set(implemented):
        raise ValueError(f"Coverage entries absent from listed source types: {set(implemented)-seen_implemented}")
    summary = [
        "# Game data inventory", "",
        f"Source: [{archive_path.name}](../data/{archive_path.name}) from `{receipt['source_root']}`. APK {receipt['apk_version']}; content {receipt['content_version']}. Import SHA-256: `{receipt['archive_sha256']}`. All source file bytes, blank cells, row-level reference candidates, schemas, CSVs, and asset fingerprints are retained in the archive.",
        "",
        f"The archive is the immutable source snapshot. Scoped rows are generated into the 16 ms Core from exact source identities; documented simulator policies remain distinct from native facts. Implemented counts mean independently supported scoped entities; linked projectile records are dependencies and are not counted as standalone projectile implementations. The counts below cover {len(TYPES)} inventory types; the archive contains {manifest['counts']['entities']} source entities across all {manifest['counts']['tables']} tables. Troops and siege machines partition `characters.csv` by its explicit `ProductionBuilding` value.",
        "",
        "| Type | Total entities | Imported entities | Implemented entities | Remaining entities |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for slug, title, count, active in totals:
        summary.append(f"| [{title}]({slug}.md) | {count} | {count} | {active} | {count-active} |")
    grand_total = sum(count for _, _, count, _ in totals)
    active_total = sum(active for _, _, _, active in totals)
    summary.append(f"| **Total across listed types** | **{grand_total}** | **{grand_total}** | **{active_total}** | **{grand_total-active_total}** |")
    summary += ["", "Regenerate from the source directory:", "", "```powershell", "python tools/import_game_database.py --source 'C:\\Users\\Utilisateur\\Desktop\\bugcrowd\\clash-of-clans\\game_database'", "```", "", "Check the committed archive and inventories:", "", "```powershell", "python tools/import_game_database.py --check", "```", "", "[Current](current.md) · [Backlog](backlog.md)", ""]
    rendered[STATE / "README.md"] = "\n".join(summary).encode("utf-8")
    return rendered


def write_if_changed(path: Path, contents: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and path.read_bytes() == contents:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
        temporary.write(contents)
        temporary_path = Path(temporary.name)
    os.replace(temporary_path, path)


def run(source: Path | None, check: bool) -> None:
    if check:
        if not RECEIPT.is_file():
            raise ValueError("No imported database receipt exists")
        receipt = json.loads(RECEIPT.read_bytes())
        archive_path = DATA / receipt["archive_file"]
        if digest(archive_path.read_bytes()) != receipt["archive_sha256"]:
            raise ValueError("Imported archive SHA-256 differs from receipt")
        expected = inventories(archive_path, receipt)
        for path, contents in expected.items():
            if not path.exists() or path.read_bytes() != contents:
                raise ValueError(f"Inventory is missing or stale: {path}")
        if source is not None:
            manifest, files = validate_source(source)
            if digest((source / "manifest.json").read_bytes()) != receipt["source_manifest_sha256"]:
                raise ValueError("Source manifest differs from imported snapshot")
            with zipfile.ZipFile(archive_path) as archive:
                archived_names = set(archive.namelist())
            source_names = {p.relative_to(source).as_posix() for p in files}
            if not archived_names.issubset(source_names):
                raise ValueError("Original source files are missing from source directory")
            with zipfile.ZipFile(archive_path) as archive:
                for name in archived_names:
                    path = source / name
                    if archive.read(name) != path.read_bytes():
                        raise ValueError(f"Archive differs from source: {name}")
            if archive_name(manifest) != receipt["archive_file"]:
                raise ValueError("Archive version differs from source")
        print("Game database archive and inventories verified")
        return
    if source is None:
        raise ValueError("--source is required for import; use --check to verify the existing import")
    source = source.resolve(strict=True)
    manifest, files = validate_source(source)
    existing_archive = DATA / archive_name(manifest)
    if existing_archive.is_file():
        # Regeneration preserves the established version-pinned file set.
        # New files in the external working directory cannot silently change it.
        with zipfile.ZipFile(existing_archive) as archive:
            pinned_names = set(archive.namelist())
        files = [path for path in files if path.relative_to(source).as_posix() in pinned_names]
        if len(files) != len(pinned_names):
            raise ValueError("Original source files are missing from source directory")
    archive_path, contents = make_archive(source, manifest, files)
    receipt = {
        "format": "clash-battle-engine-game-database-import-v1",
        "source_root": str(source),
        "source_manifest_sha256": digest((source / "manifest.json").read_bytes()),
        "apk_version": manifest["provenance"]["apk_version"],
        "content_version": manifest["provenance"]["content_version"],
        "archive_file": archive_path.name,
        "archive_sha256": digest(contents),
        "file_count": len(files),
    }
    write_if_changed(archive_path, contents)
    write_if_changed(RECEIPT, json_bytes(receipt))
    for path, markdown in inventories(archive_path, receipt).items():
        write_if_changed(path, markdown)
    print(f"Imported {len(files)} source files into {archive_path.name}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Path to the complete game_database directory")
    parser.add_argument("--check", action="store_true", help="Verify the imported archive and generated inventories")
    args = parser.parse_args()
    try:
        run(args.source, args.check)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        print(f"game database import: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
