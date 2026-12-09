"""Load the public Clash Layout DB snapshot into a local, verified cache."""

import gzip
import hashlib
import json
import re
from pathlib import Path
from threading import RLock
from urllib.request import urlopen
from uuid import uuid4

from game_version import PROVENANCE


REVISION = "dd5892920fe70f23240f6c065d819fcfd7ad627c"
BASE_URL = f"https://raw.githubusercontent.com/NathanNT/clash-layout-db/{REVISION}/layouts/v1/"
MANIFEST = "5e01410b827d6eed6cfc3604c056909ef744e8d4bfe0d05f614380154743b0ef"
DEFAULT_CACHE = Path(__file__).resolve().parents[2] / ".tools/clash-layout-db" / REVISION
LAYOUT_KEY = re.compile(r"th(?:[4-9]|1[0-9])-[a-f0-9]{16}")
MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_PACK_BYTES = 8 * 1024 * 1024


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write_cache(path, data):
    temporary = path.with_name(f".{path.name}-{uuid4().hex}")
    try:
        temporary.write_bytes(data)
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


class PublicLayouts:
    def __init__(self, path=DEFAULT_CACHE, *, offline=False):
        self.path = Path(path)
        self.path.mkdir(parents=True, exist_ok=True)
        self.offline = offline
        self.lock = RLock()
        self.manifest = json.loads(self.cached("manifest.json", MANIFEST, MAX_FILE_BYTES))
        if (self.manifest.get("format") != "clash-layout-db" or self.manifest.get("version") != 1
                or self.manifest.get("game") != PROVENANCE):
            raise ValueError("The public layout snapshot uses incompatible game data.")
        self.types = json.loads(self.file("types.json"))
        self.index = {}
        for row in self.lines("index.jsonl.gz"):
            if row["resolved"] and LAYOUT_KEY.fullmatch(row["id"]):
                self.index[row["id"]] = row
        self.current_level = None
        self.current_pack = {}

    def cached(self, name, sha256, limit, exact=None):
        path = self.path / name
        if path.is_file() and path.stat().st_size <= limit:
            data = path.read_bytes()
            if digest(data) == sha256 and (exact is None or len(data) == exact):
                return data
        if self.offline:
            raise OSError(f"Missing or invalid layout cache file {name}. Run again with catalog downloads enabled.")
        with urlopen(BASE_URL + name, timeout=20) as stream:
            data = stream.read(limit + 1)
        if len(data) > limit or digest(data) != sha256 or (exact is not None and len(data) != exact):
            raise OSError(f"Public layout file failed its size or SHA-256 check: {name}")
        write_cache(path, data)
        return data

    def file(self, name):
        metadata = self.manifest["files"][name]
        return self.cached(name, metadata["sha256"], min(metadata["bytes"], MAX_FILE_BYTES), metadata["bytes"])

    def lines(self, name):
        # The compressed file already passed the snapshot's pinned checksum.
        data = gzip.decompress(self.file(name))
        if len(data) > MAX_PACK_BYTES:
            raise ValueError(f"Oversized layout catalog pack: {name}")
        return map(json.loads, data.splitlines())

    def preload(self):
        for name in self.manifest["files"]:
            if re.fullmatch(r"th\d{2}\.jsonl\.gz", name):
                self.file(name)

    def metadata(self):
        for key, entry in self.index.items():
            source = {"url": entry["source_url"]}
            for field in ("year", "votes", "rating"):
                if field in entry:
                    source[field] = entry[field]
            if "views" in entry:
                source["viewsDisplay"] = entry["views"]
            yield key, {"id": key, "th": entry["town_hall"], "category": entry["category"],
                        "number": entry.get("number"), "tags": entry.get("tags", "").replace("|", " · "),
                        "layoutId": entry["layout_id"], "source": source}

    def path_for(self, key):
        entry = self.index.get(key)
        if entry is None:
            return None
        with self.lock:
            level = entry["town_hall"]
            if self.current_level != level:
                self.current_pack = {row[0]: row for row in self.lines(f"th{level:02d}.jsonl.gz")}
                self.current_level = level
            _, width, height, rows = self.current_pack[key]
            objects = []
            for row in rows:
                kind, x, y = row[:3]
                objects.append({**self.types[kind], "x": x, "y": y, "wire_fields": {},
                                "level": row[3] if len(row) > 3 else None,
                                "orientation": row[4] if len(row) > 4 else None,
                                "state": row[5] if len(row) > 5 else {}})
            plan = {"schema_version": "0.2-static-draft", "provenance": PROVENANCE,
                    "input": {"kind": "layout_id", "raw": entry["layout_id"],
                              "action": "OpenLayout", "normalized_identifier": entry["layout_id"]},
                    "resolution": {"status": "resolved"},
                    "village": {"village_type": "home", "town_hall_level": level,
                                "layout": {"width": width, "height": height, "objects": objects}}}
            path = self.path / f"{key}.json"
            content = (json.dumps(plan, separators=(",", ":"), ensure_ascii=False) + "\n").encode()
            if not path.is_file() or path.read_bytes() != content:
                write_cache(path, content)
            return path
