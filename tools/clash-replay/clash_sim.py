"""Resident Android x86-64 simulation workers and a local Python API."""

import json
import os
import re
import subprocess
import sys
import threading
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from pathlib import Path
from queue import Empty, Queue

from run_standalone import (
    LAB, LIBRARIES, SERIAL, TOOLS, adb_at, check_guest, command, prepare_guest,
    stage_assets, staging_directory, verified_bytes,
)


DEFAULT_ADB = TOOLS / "layout-benchmark-platform-tools/platform-tools/adb.exe"
DEFAULT_NDK = TOOLS / "android-ndk-r30"
DEFAULT_LIBRARIES = LAB / "standalone-libs"
MAX_TICKS = 11_250
MAX_DOCUMENT = 16 * 1024 * 1024
MAX_FRAMES = 512
MAX_VISUAL_SAMPLES = 1536
MAX_LIVE_COMMANDS = 400
MAX_LIVE_BYTES = 128 * 1024
REQUEST_SECONDS = 15
SOURCE = Path(__file__).parent


class SimulationError(RuntimeError):
    """The simulation rejected a request or its worker failed."""


def encode_document(document: dict | bytes) -> bytes:
    """Prepare a replay once for repeated submission to resident workers."""
    if isinstance(document, bytes):
        # Windows ADB collapses CRLF on stdin. Frame the normalized JSON bytes.
        data = document.replace(b"\r\n", b"\n")
    else:
        data = json.dumps(document, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    if not 0 < len(data) <= MAX_DOCUMENT:
        raise ValueError("A replay document must be between 1 byte and 16 MB.")
    return data


def _default_workers(adb, serial):
    cpuinfo = adb_at(adb, "shell", "cat", "/proc/cpuinfo", serial=serial).stdout
    available = adb_at(adb, "shell", "cat", "/proc/meminfo", serial=serial).stdout
    cores = len(re.findall(r"^processor\s*:", cpuinfo, re.MULTILINE))
    memory = re.search(r"^MemAvailable:\s*(\d+)", available, re.MULTILINE)
    memory_slots = int(memory[1]) // (192 * 1024) if memory else 1
    return max(1, min(64, cores, memory_slots))


def _build_payload(payload, ndk, libraries):
    lib = payload / "lib"
    lib.mkdir(parents=True)
    for name, digest in LIBRARIES.items():
        (lib / name).write_bytes(verified_bytes(libraries / name, digest))
    stage_assets(payload / "assets")
    build_worker(payload, ndk=ndk, library_dir=lib)


def build_worker(destination, *, ndk=DEFAULT_NDK, library_dir=None):
    """Compile only the project's worker and bridge, without game files."""
    destination = Path(destination).resolve()
    destination.mkdir(parents=True, exist_ok=True)
    library_dir = destination if library_dir is None else Path(library_dir)
    host = "windows-x86_64/bin/clang.exe" if sys.platform == "win32" else "linux-x86_64/bin/clang"
    clang = Path(ndk) / "toolchains/llvm/prebuilt" / host
    flags = [str(clang), "--target=x86_64-linux-android29", "-O2", "-Wall", "-Wextra", "-Werror"]
    command([*flags, "-fPIC", "-shared", "-DCLASH_SIM_LIBRARY", str(SOURCE / "standalone_replay.c"),
             "-ldl", "-o", str(library_dir / "libclash_sim.so")])
    command([*flags, "-fPIE", "-pie", str(SOURCE / "replay_worker.c"), f"-L{library_dir}",
             "-lclash_sim", "-o", str(destination / "replay-worker")])
    return destination


def build_bundle(destination, *, ndk=DEFAULT_NDK, libraries=DEFAULT_LIBRARIES):
    """Write a deployable Android x86-64 payload into a new directory."""
    destination = Path(destination).resolve()
    if destination.exists():
        raise FileExistsError(f"Bundle directory already exists: {destination}")
    with staging_directory(destination.parent) as staging:
        payload = staging / "payload"
        payload.mkdir()
        _build_payload(payload, Path(ndk), Path(libraries))
        payload.rename(destination)
    return destination


class _Worker:
    def __init__(self, worker_command):
        self.broken = False
        self._closed = False
        self._responses = Queue()
        self._errors = deque(maxlen=12)
        self._process = subprocess.Popen(worker_command, stdin=subprocess.PIPE,
                                         stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self._threads = [
            threading.Thread(target=self._read_stdout, daemon=True),
            threading.Thread(target=self._read_stderr, daemon=True),
        ]
        for thread in self._threads:
            thread.start()
        try:
            hello = self._receive()
            if hello.get("version") != 1:
                raise SimulationError("Unexpected resident worker protocol.")
            self.pid = hello["pid"]
            self.view_version = hello.get("viewVersion")
            self.district_version = hello.get("districtReplayVersion")
            self.actors_version = hello.get("actorsVersion")
            self.actor_visuals_version = hello.get("actorVisualsVersion")
            advertised = hello.get("visualSamples")
            self.visual_samples = (min(advertised, MAX_VISUAL_SAMPLES)
                                   if self.actor_visuals_version == 1 and type(advertised) is int
                                   and advertised >= MAX_FRAMES else MAX_FRAMES)
            self.projectiles_version = hello.get("projectilesVersion")
            self.spells_version = hello.get("spellsVersion")
            self.defenses_version = hello.get("defensesVersion")
            self.recall_version = hello.get("recallVersion")
            self.live_version = hello.get("liveVersion")
        except BaseException:
            self.close()
            raise

    def _read_stdout(self):
        try:
            for line in self._process.stdout:
                self._responses.put(line)
        finally:
            self._responses.put(None)

    def _read_stderr(self):
        for line in self._process.stderr:
            self._errors.append(line.decode("utf-8", errors="replace").strip())

    def _receive(self):
        try:
            line = self._responses.get(timeout=REQUEST_SECONDS)
            if line is None:
                raise EOFError
            result = json.loads(line)
        except (Empty, EOFError, ValueError) as error:
            self.broken = True
            detail = " ".join(self._errors.copy())
            raise SimulationError(f"Le processus natif a interrompu le rejeu. {detail}".rstrip()) from error
        if result.get("status") != 0:
            raise SimulationError(f"The engine rejected the request (status {result.get('status')}).")
        return result

    def request(self, header, data=b""):
        if self._closed:
            raise SimulationError("The connection to the native worker is closed.")
        try:
            self._process.stdin.write(header.encode("ascii") + b"\n" + data)
            self._process.stdin.flush()
        except (OSError, ValueError) as error:
            self.broken = True
            raise SimulationError("The connection to the native worker is closed.") from error
        return self._receive()

    def close(self):
        if self._closed:
            return
        self._closed = True
        self.broken = True
        try:
            if self._process.poll() is None:
                self._process.stdin.write(b"QUIT\n")
                self._process.stdin.flush()
        except OSError:
            pass
        finally:
            try:
                self._process.stdin.close()
            except OSError:
                pass
        try:
            self._process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            self._process.kill()
            self._process.wait()
        for thread in self._threads:
            thread.join(timeout=1)
        self._process.stdout.close()
        self._process.stderr.close()


class ReplaySession:
    """An interactive context backed by a leased worker."""

    def __init__(self, worker, document):
        self._worker = worker
        self._closed = False
        self._previous = None
        self.initial = self._update(worker.request(f"LOAD {len(document)}", document))

    def _request(self, command, data=b""):
        if self._closed:
            raise SimulationError("The simulation session is closed.")
        return self._worker.request(command, data)

    def _update(self, result, deployment=None):
        events = []
        frame = result["frame"]
        if self._previous is not None:
            previous_tick, previous_hp = self._previous
            if deployment is not None:
                events.append({"kind": "deploymentQueued", "tick": previous_tick,
                               "sourceId": deployment[0], "x": deployment[1], "y": deployment[2]})
            for building in frame["buildings"]:
                identity, health = building["id"], building["hp"]
                if identity in previous_hp and previous_hp[identity] != health:
                    events.append({"kind": "buildingHealthChanged", "tick": frame["tick"],
                                   "id": identity, "before": previous_hp[identity], "after": health})
        self._previous = frame["tick"], {building["id"]: building["hp"] for building in frame["buildings"]}
        return {**result, "events": events}

    def state(self):
        return self._update(self._request("STATE"))

    def reset(self):
        result = self._request("RESET")
        self._previous = None
        return self._update(result)

    def step_to(self, tick: int, deployment: tuple[int, int, int] | None = None):
        """Advance to an absolute tick. Deployment coordinates use native units."""
        if type(tick) is not int or not 0 <= tick <= MAX_TICKS:
            raise ValueError("Invalid target tick.")
        if deployment is None:
            return self._update(self._request(f"STEP {tick} 0"))
        if len(deployment) != 3 or any(type(value) is not int or value < 0 for value in deployment):
            raise ValueError("Expected (source_id, x, y) as nonnegative integers.")
        source, x, y = deployment
        if not 4_000_000 <= source < 5_000_000 or x >= 50 * 512 or y >= 50 * 512:
            raise ValueError("Deployment is outside the main-village range.")
        return self._update(self._request(f"STEP {tick} 1 {source} {x} {y}"), deployment)

    def live_step(self, target_tick, commands=(), *, buildings=True, actors=True, actor_health=True,
                  projectiles=False, spells=False, defenses=False, recalls=False, actor_visuals=False):
        """Queue native replay commands at the current tick and read optional native state.

        Commands use ``c.base.t``, or ``c.t`` for siege release. The target must
        advance if any commands are supplied. Without commands the current tick
        can be sampled again. The engine can finish before the target tick.
        """
        if self._worker.live_version != 1:
            raise SimulationError("The installed worker does not support live battles.")
        if actor_visuals and not actors:
            raise ValueError("Actor visuals require actor observations.")
        if actor_visuals and self._worker.actor_visuals_version != 1:
            raise SimulationError("The installed worker does not provide actor visuals.")
        if projectiles and self._worker.projectiles_version != 1:
            raise SimulationError("The installed worker does not provide projectile observations.")
        if spells and self._worker.spells_version != 1:
            raise SimulationError("The installed worker does not provide spell area observations.")
        if defenses and self._worker.defenses_version != 1:
            raise SimulationError("The installed worker does not provide defense state observations.")
        if recalls and self._worker.recall_version != 1:
            raise SimulationError("The installed worker does not provide recalled groups.")
        if type(target_tick) is not int or not 0 <= target_tick <= MAX_TICKS:
            raise ValueError("Invalid target tick.")
        commands = tuple(commands)
        if len(commands) > MAX_LIVE_COMMANDS:
            raise ValueError("Too many live replay commands.")
        data = encode_document({"cmd": commands}) if commands else b""
        if len(data) > MAX_LIVE_BYTES:
            raise ValueError("Live replay commands exceed the maximum size.")
        fields = int(bool(buildings)) | (int(bool(actors)) << 1) | (int(bool(actors and actor_health)) << 2)
        fields |= int(bool(projectiles)) << 3
        fields |= int(bool(spells)) << 4
        fields |= int(bool(defenses)) << 5
        fields |= int(bool(recalls)) << 6
        fields |= int(bool(actor_visuals)) << 7
        result = self._request(f"LIVE {target_tick} {fields} {len(data)}", data)
        if "frame" in result:
            return self._update(result)
        return result


class ReplayPool:
    """Share a staged engine across independent worker processes."""

    def __init__(self, workers=0, *, adb=DEFAULT_ADB, ndk=DEFAULT_NDK,
                 libraries=DEFAULT_LIBRARIES, bundle=None, worker_command=None, android_serial=None):
        limit = 64 if worker_command is None else 256
        if type(workers) is not int or not 0 <= workers <= limit:
            raise ValueError(f"Expected 0–{limit} replay workers. Zero selects automatically.")
        self.adb = Path(adb) if worker_command is None else None
        self.android_serial = android_serial or SERIAL
        self._resources = ExitStack()
        self._idle = Queue()
        self._lifecycle = threading.Lock()
        self._workers = set()
        self._closed = False
        try:
            if self.adb is None:
                self._command = list(worker_command)
                self.workers = workers or min(limit, os.cpu_count() or 1)
            else:
                if android_serial:
                    check_guest(self.adb, self.android_serial)
                else:
                    prepare_guest(self.adb)
                self.workers = workers or _default_workers(self.adb, self.android_serial)
                self._command = self._adb_worker_command(bundle, ndk, libraries)
            with ThreadPoolExecutor(max_workers=min(self.workers, 32)) as executor:
                futures = [executor.submit(self._new_worker) for _ in range(self.workers)]
                for future in futures:
                    self._idle.put(future.result())
            self.actor_frames_available = all(worker.actors_version == 1 for worker in self._workers)
            self.actor_visuals_available = all(worker.actor_visuals_version == 1 for worker in self._workers)
            self.visual_samples = min(worker.visual_samples for worker in self._workers)
            self.projectile_frames_available = all(worker.projectiles_version == 1 for worker in self._workers)
            self.spell_frames_available = all(worker.spells_version == 1 for worker in self._workers)
            self.defense_frames_available = all(worker.defenses_version == 1 for worker in self._workers)
            self.recall_available = all(worker.recall_version == 1 for worker in self._workers)
            self.live_available = all(worker.live_version == 1 for worker in self._workers)
        except BaseException:
            self.close()
            raise

    def _adb_worker_command(self, bundle, ndk, libraries):
        if bundle is None:
            payload = build_bundle(self._resources.enter_context(staging_directory()) / "payload",
                                   ndk=ndk, libraries=libraries)
        else:
            payload = Path(bundle).resolve()
            if not re.fullmatch(r"[a-zA-Z0-9._-]+", payload.name):
                raise ValueError("Bundle directory name must use ASCII letters, numbers, dots, dashes or underscores.")
            for name, digest in LIBRARIES.items():
                verified_bytes(payload / "lib" / name, digest)
            if not (payload / "replay-worker").is_file() or not (payload / "lib/libclash_sim.so").is_file():
                raise SimulationError("The Android x86-64 bundle is incomplete.")
        serial = self.android_serial
        remote = adb_at(self.adb, "shell", "mktemp", "-d", "/data/local/tmp/replay-check-XXXXXX", serial=serial).stdout.strip()
        if not re.fullmatch(r"/data/local/tmp/replay-check-[A-Za-z0-9]{6}", remote):
            raise SimulationError("Unexpected VM staging directory.")
        self._resources.callback(adb_at, self.adb, "shell", "rm", "-r", remote, check=False, serial=serial)
        adb_at(self.adb, "push", str(payload), remote, serial=serial, timeout=180)
        staged = f"{remote}/{payload.name}"
        adb_at(self.adb, "shell", "chmod", "700", f"{staged}/replay-worker", serial=serial)
        return [str(self.adb), "-s", serial, "shell", "-T", "env", f"LD_LIBRARY_PATH={staged}/lib",
                f"{staged}/replay-worker", f"{staged}/lib/libg.so", f"{staged}/assets"]

    @property
    def district_available(self):
        with self._lifecycle:
            return bool(self._workers) and all(w.district_version == 1 for w in self._workers)

    def _new_worker(self):
        worker = _Worker(self._command)
        with self._lifecycle:
            if not self._closed:
                self._workers.add(worker)
                return worker
        worker.close()
        raise SimulationError("The worker pool is closed.")

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def close(self):
        with self._lifecycle:
            if self._closed:
                return
            self._closed = True
            workers = self._workers.copy()
            self._workers.clear()
        for worker in workers:
            worker.close()
        self._resources.close()

    @contextmanager
    def _lease(self):
        if self._closed:
            raise SimulationError("The worker pool is closed.")
        try:
            worker = self._idle.get(timeout=REQUEST_SECONDS)
        except Empty as error:
            raise SimulationError("All simulation workers are busy.") from error
        try:
            if self._closed:
                raise SimulationError("The worker pool is closed.")
            if worker.broken:
                if self.adb is not None:
                    check_guest(self.adb, self.android_serial)
                replacement = self._new_worker()
                with self._lifecycle:
                    self._workers.discard(worker)
                    self.visual_samples = min((w.visual_samples for w in self._workers), default=MAX_FRAMES)
                worker.close()
                worker = replacement
            yield worker
        finally:
            self._idle.put(worker)

    def run(self, document, ticks=(), *, view=0, actor_ticks=(), actor_health=False, projectiles=False, spells=False,
            defenses=False, actor_visuals=False):
        """Run one replay with independent building and actor sample ticks.

        actor_visuals adds actorVisualFrames at actor_ticks. Rows are
        [id, team, level, elevation, angle, targetId, flags], unknown = -1.
        Team 0 attacks, team 1 defends. Level is one-based. Flag bit 0 is
        airborne. Targets can be friendly. live_step returns actorVisualFrame.
        With actor_visuals enabled, actor ticks can use pool.visual_samples
        when building ticks are omitted or identical.
        """
        data = encode_document(document)
        ticks = tuple(ticks)
        actor_ticks = tuple(actor_ticks)
        if actor_visuals and not actor_ticks:
            raise ValueError("Actor visuals require actor ticks.")
        limit = self.visual_samples if actor_visuals and (not ticks or ticks == actor_ticks) else MAX_FRAMES
        for series in (ticks, actor_ticks):
            if (len(series) > limit or any(type(tick) is not int or not 0 <= tick <= MAX_TICKS for tick in series)
                    or sorted(set(series)) != list(series)):
                raise ValueError(f"Expected up to {limit} ordered, unique frame ticks per collection.")
        if type(view) is not int or not 0 <= view <= 3:
            raise ValueError("Invalid replay visualization fields.")
        with self._lease() as worker:
            if projectiles or actor_ticks or spells or defenses:
                if projectiles and worker.projectiles_version != 1:
                    raise SimulationError("The installed worker does not provide projectile observations.")
                if actor_ticks and worker.actors_version != 1:
                    raise SimulationError("The installed worker does not provide actor observations.")
                if actor_visuals and worker.actor_visuals_version != 1:
                    raise SimulationError("The installed worker does not provide actor visuals.")
                if actor_visuals and len(actor_ticks) > worker.visual_samples:
                    raise SimulationError("The replacement worker does not support this many visual samples.")
                if spells and worker.spells_version != 1:
                    raise SimulationError("The installed worker does not provide spell area observations.")
                if defenses and worker.defenses_version != 1:
                    raise SimulationError("The installed worker does not provide defense state observations.")
                operation = "DEFENSES" if defenses else "SPELLS" if spells else "SHOTS" if projectiles else "ACTORS"
                capture = (int(projectiles), int(spells)) if defenses else (int(projectiles),) if spells else ()
                header = " ".join(map(str, (operation, len(data), view, len(ticks), len(actor_ticks),
                                            int(bool(actor_health)) | (int(bool(actor_visuals)) << 1),
                                            *capture, *ticks, *actor_ticks)))
                return worker.request(header, data)
            fields = ("VIEW", len(data), view) if view and ticks and worker.view_version == 1 else ("RUN", len(data))
            header = " ".join(map(str, (*fields, len(ticks), *ticks)))
            return worker.request(header, data)

    def run_many(self, documents, ticks=()):
        ticks = tuple(ticks)
        with ThreadPoolExecutor(max_workers=self.workers) as executor:
            return list(executor.map(lambda document: self.run(document, ticks), documents))

    @contextmanager
    def session(self, document):
        data = encode_document(document)
        with self._lease() as worker:
            session = None
            try:
                session = ReplaySession(worker, data)
                yield session
            finally:
                if session is not None:
                    session._closed = True
                if not worker.broken:
                    try:
                        worker.request("CLOSE")
                    except SimulationError:
                        worker.close()

    def memory(self):
        """Return per-worker RSS, peak RSS and accumulated CPU time while idle."""
        with ExitStack() as leases:
            workers = [leases.enter_context(self._lease()) for _ in range(self.workers)]
            return [worker.request("INFO") for worker in workers]


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Build the Android x86-64 replay worker or a bundle for local use.")
    output = parser.add_mutually_exclusive_group(required=True)
    output.add_argument("--bundle", type=Path, help="new bundle directory with local game data")
    output.add_argument("--worker-dir", type=Path, help="build only replay-worker and libclash_sim.so")
    parser.add_argument("--ndk", type=Path, default=DEFAULT_NDK)
    parser.add_argument("--libraries", type=Path, default=DEFAULT_LIBRARIES)
    args = parser.parse_args()
    if args.worker_dir:
        print(build_worker(args.worker_dir, ndk=args.ndk))
    else:
        print(build_bundle(args.bundle, ndk=args.ndk, libraries=args.libraries))
