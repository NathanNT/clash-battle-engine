#!/usr/bin/env python3
"""Play a resolved village through the local Playground API."""

import argparse
import json
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen


DRAGON = 4_000_008


def post(server, endpoint, data):
    request = Request(server.rstrip("/") + endpoint, json.dumps(data).encode("utf-8"),
                      headers={"Content-Type": "application/json", "Accept-Language": "en"})
    with urlopen(request, timeout=60) as response:
        return json.load(response)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("layout", type=Path, help="resolved layout JSON, for example from examples/villages")
    parser.add_argument("--server", default="http://127.0.0.1:8788")
    parser.add_argument("--output", type=Path, default=Path("attack-replay.json"))
    args = parser.parse_args()

    try:
        layout = json.loads(args.layout.read_bytes())
        town_hall = layout["village"]["town_hall_level"]
        if town_hall < 7 or layout["resolution"]["status"] != "resolved":
            raise ValueError("Choose a resolved TH7 or higher layout for this Dragon army.")
        if args.output.exists():
            raise FileExistsError(args.output)
        army = {"format_version": 1, "units": [{"source_id": DRAGON, "level": 1, "count": 8}]}
        orders = [{"source_id": DRAGON, "count": 1, "x": 25, "y": 1, "second": second}
                  for second in range(1, 9)]
        attack = post(args.server, "/api/inference", {
            "th": town_hall, "mode": "minimum", "document": layout, "composition": army, "orders": orders,
            "snapshots": "none", "recording": True,
        })
        recording = attack["recording"]
        replay = post(args.server, "/api/replay", {
            "recording": recording, "visualization": {"layers": [], "capture": "final"},
        })
        if replay.get("matchesRecording") is not True:
            raise ValueError("The replay result differs from the original attack.")
        with args.output.open("x", encoding="utf-8") as file:
            json.dump(recording, file, ensure_ascii=False, separators=(",", ":"))
            file.write("\n")
    except HTTPError as error:
        parser.exit(1, f"Playground returned HTTP {error.code}: {error.read().decode('utf-8', errors='replace')}\n")
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"Could not record the demo attack: {error}\n")
    print(json.dumps(recording["result"]))
    print(f"Open {args.output} with Open replay file in Clash Playground.")


if __name__ == "__main__":
    main()
