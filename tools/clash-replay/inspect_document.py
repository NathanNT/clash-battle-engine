import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MODULE = ROOT / "extracts/derived/offline-replay-18.600.5/libreplay_document-arm64.so"
AGENT = Path(__file__).with_suffix(".js")
RESULT_FIELDS = ("stars", "destruction", "finalTick")


def check_offline_client(adb: Path, serial: str, pid: int) -> None:
    def shell(*command: str) -> str:
        return subprocess.check_output(
            [str(adb), "-s", serial, "shell", *command], text=True, timeout=10,
        ).strip()

    active_pid = shell("pidof", "com.supercell.clashofclans")
    if active_pid != str(pid):
        raise RuntimeError("The Android client PID differs from the requested Gadget PID.")
    if shell("settings", "get", "global", "airplane_mode_on") != "1":
        raise RuntimeError("Enable airplane mode before running a local replay.")
    if shell("settings", "get", "global", "wifi_on") != "0":
        raise RuntimeError("Turn off Wi-Fi before running a local replay.")

    connectivity = shell("dumpsys", "connectivity")
    if not re.search(r"^\s*Active default network:\s*(?:none|null)\s*$", connectivity, re.MULTILINE):
        raise RuntimeError("The Android device still has a default network.")


def attach_client(pid: int):
    local_frida = ROOT / ".tools/replay-frida-client"
    if local_frida.is_dir():
        sys.path.insert(0, str(local_frida))
    import frida

    gadget = frida.get_device_manager().add_remote_device("127.0.0.1:27043")
    if not any(process.pid == pid for process in gadget.enumerate_processes()):
        raise RuntimeError(f"The Gadget does not expose the requested process {pid}.")

    return gadget.attach(pid)


def inspect(
    document: bytes, module: Path, pid: int, run: bool, repeat: int, at_tick: int | None,
    build: str = "18.600.5",
) -> list[dict]:
    binary = list(module.read_bytes())
    payload = list(document)
    session = attach_client(pid)
    try:
        script = session.create_script(AGENT.read_text(encoding="utf-8"))
        script.load()
        try:
            if at_tick is not None:
                return [script.exports_sync.snapshot_document(binary, payload, at_tick, build) for _ in range(repeat)]
            if run:
                return [script.exports_sync.run_document(binary, payload, build) for _ in range(repeat)]
            return [script.exports_sync.inspect_document(binary, payload, build)]
        finally:
            script.unload()
    finally:
        session.detach()


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspect or run an Android ARM64 replay document.")
    parser.add_argument("document", type=Path)
    parser.add_argument("--pid", type=int, required=True, help="Android PID of the client exposed through Gadget.")
    parser.add_argument("--module", type=Path, help="Compiled replay module for the selected client build.")
    parser.add_argument("--build", choices=("18.600.5", "19.32.4"), default="18.600.5",
                        help="Select the Android client build.")
    parser.add_argument("--run", action="store_true", help="Run an ordinary Home Village replay on an offline client.")
    parser.add_argument("--reference", type=Path, help="Compare two runs with the result of the recorded combat.")
    parser.add_argument("--at-tick", type=int, help="Include Home Village building health at this tick.")
    parser.add_argument("--serial", help="ADB serial of the Android device, required with --run.")
    parser.add_argument("--adb", type=Path, default=Path("adb"))
    args = parser.parse_args()
    if args.at_tick is not None and (not args.run or not 0 <= args.at_tick <= 2**31 - 1):
        parser.error("--at-tick requires --run and a nonnegative game tick")
    module = args.module or ROOT / f"extracts/derived/offline-replay-{args.build}/libreplay_document-arm64.so"

    document = args.document.read_bytes()
    reference = None
    if args.reference:
        if not args.run:
            parser.error("--reference requires --run")
        reference = json.loads(args.reference.read_bytes())
        if not isinstance(reference, dict) or any(type(reference.get(key)) is not int for key in RESULT_FIELDS):
            parser.error("the reference needs integer stars, destruction and finalTick fields")

    if args.run:
        if not args.serial:
            parser.error("--run requires --serial to verify the offline Android device")
        check_offline_client(args.adb, args.serial, args.pid)

    runs = inspect(document, module, args.pid, args.run, repeat=2 if reference else 1,
                   at_tick=args.at_tick, build=args.build)
    if args.run:
        check_offline_client(args.adb, args.serial, args.pid)
    if reference is None:
        print(json.dumps(runs[0], indent=2))
        return int(runs[0]["status"] != 0)

    expected = {key: reference[key] for key in RESULT_FIELDS}
    matched = all(run["status"] == 0 and all(run[key] == expected[key] for key in RESULT_FIELDS) for run in runs)
    result = {"replaySha256": hashlib.sha256(document).hexdigest(), "reference": expected,
              "referenceMatched": matched, "runs": runs}
    print(json.dumps(result, indent=2))
    return int(not matched)


if __name__ == "__main__":
    raise SystemExit(main())
