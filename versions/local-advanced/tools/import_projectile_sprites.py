"""Copy only Core-used projectile art from the version-pinned client render set.

Import: python tools/import_projectile_sprites.py --source-root PATH
Check:  python tools/import_projectile_sprites.py --check
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "data/game_database-18.600.3.zip"
GENERATED = ROOT / "src/core/generated_combat_source.inc"
MANIFEST = ROOT / "assets/projectile-sprites-18.600.5.json"
ASSETS = ROOT / "assets/images/projectiles/18.600.5"
REPORT = Path("analysis/rendered-visual-variants-745-sc-18.600.5.json")


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def required_names() -> set[str]:
    parts = re.findall(r'R"CBE_SOURCE\((.*?)\)CBE_SOURCE"', GENERATED.read_text(encoding="utf-8"), re.S)
    if not parts:
        raise ValueError("generated combat source is missing")
    source = json.loads("".join(parts))
    return {row["raw"]["Projectile"] for row in source["rows"] if row["raw"].get("Projectile")}


def archive_rows() -> tuple[str, dict[str, tuple[str, bytes, dict]]]:
    rows = {}
    with zipfile.ZipFile(ARCHIVE) as archive:
        for name in archive.namelist():
            if not name.startswith("projectiles/") or not name.endswith(".json"):
                continue
            contents = archive.read(name)
            item = json.loads(contents)
            key = item["identity"]["name"]
            if key in rows:
                raise ValueError(f"duplicate projectile source name: {key}")
            rows[key] = (name, contents, item)
    return sha256(ARCHIVE.read_bytes()), rows


def check() -> None:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    archive_hash, source_rows = archive_rows()
    if manifest["archive_sha256"] != archive_hash:
        raise ValueError("pinned game_database archive hash changed")
    records = manifest["records"]
    if {item["source_name"] for item in records} != required_names():
        raise ValueError("projectile asset manifest omits or adds a Core-used projectile")
    for item in records:
        source_path, source_bytes, source = source_rows[item["source_name"]]
        raw = source["rows"][0]["raw_fields"]
        if (item["source_record"] != source_path or item["source_record_sha256"] != sha256(source_bytes)
                or item["csv_row"] != source["rows"][0]["csv_row"]
                or item["swf"] != raw["SWF"] or item["export_name"] != raw["ExportName"]):
            raise ValueError(f"source join changed: {item['source_name']}")
        path = ROOT / item["local_path"]
        if not path.is_file() or sha256(path.read_bytes()) != item["image_sha256"]:
            raise ValueError(f"projectile sprite missing or changed: {path}")
    print(f"verified {len(records)} projectile source records and sprites")


def import_assets(source_root: Path) -> None:
    report_path = source_root / REPORT
    report_bytes = report_path.read_bytes()
    report = json.loads(report_bytes)
    renders = {(item["sc_path"], item["export_name"]): item for item in report["records"]}
    archive_hash, source_rows = archive_rows()
    records = []
    for name in sorted(required_names()):
        source_path, source_bytes, source = source_rows[name]
        row = source["rows"][0]
        raw = row["raw_fields"]
        swf, export_name = raw["SWF"], raw["ExportName"]
        render = renders.get((swf, export_name))
        if not render or not render.get("visible_bounds_xyxy"):
            raise ValueError(f"no verified visible export for {name}: {swf}/{export_name}")
        source_image = source_root / render["render_path"]
        image_bytes = source_image.read_bytes()
        if sha256(image_bytes) != render["sha256"]:
            raise ValueError(f"render hash mismatch: {source_image}")
        local = ASSETS / f"{name}.png"
        if local.exists() and local.read_bytes() != image_bytes:
            raise ValueError(f"refusing to overwrite changed sprite: {local}")
        local.parent.mkdir(parents=True, exist_ok=True)
        if not local.exists():
            shutil.copyfile(source_image, local)
        records.append({
            "source_name": name,
            "source_record": source_path,
            "source_record_sha256": sha256(source_bytes),
            "csv_row": row["csv_row"],
            "swf": swf,
            "export_name": export_name,
            "export_id": render["export_id"],
            "source_render_path": render["render_path"],
            "image_sha256": render["sha256"],
            "local_path": local.relative_to(ROOT).as_posix(),
        })
    manifest = {
        "format": "clash-battle-engine-projectile-sprites-v1",
        "apk_version": "18.600.5",
        "logic_data_version": "18.600.3",
        "archive_sha256": archive_hash,
        "render_report_path": str(report_path),
        "render_report_sha256": sha256(report_bytes),
        "scope": "visible first-frame render of exact SWF and ExportName; native frame, rotation and scale remain unverified",
        "records": records,
    }
    encoded = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    if MANIFEST.exists() and MANIFEST.read_bytes() != encoded:
        raise ValueError(f"refusing to overwrite changed manifest: {MANIFEST}")
    if not MANIFEST.exists():
        MANIFEST.write_bytes(encoded)
    check()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-root", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.check:
        check()
    elif args.source_root:
        import_assets(args.source_root)
    else:
        parser.error("provide --source-root or --check")


if __name__ == "__main__":
    main()
