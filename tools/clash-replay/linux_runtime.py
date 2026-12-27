"""Run the resident Android x86-64 worker on Linux without an emulator."""

import hashlib
import os
import platform
import shutil
import subprocess
import tarfile
from pathlib import Path, PurePosixPath

from clash_sim import SimulationError


DEFAULT_BUNDLE = Path("/data/local/tmp/clash-bundle")
DEFAULT_LINKER = Path("/apex/com.android.runtime/bin/linker64")
WORKSPACE = Path(__file__).resolve().parents[2]
DEFAULT_RUNTIME = WORKSPACE / "extracts/derived/clash-rl/vast/package/rootfs.tar"
PROJECT_WORKER = Path(__file__).resolve().parent / "bin/android-x86_64"
VIEWER_DATA = (
    "game-data-19.32.4/decoded/", "game-data-19.32.4/game_database/", "game-data-19.32.4/release.json",
    "clash-layout-db/data/", "layout-resolution-catalog/layouts/", "layout-resolution-benchmark-30/inputs-compatible.csv",
    "offline-replay-19.32.4/th19-yeti9-local.json", "village-viewer/compositions/",
)


def _arguments(bundle, linker):
    # Linux paths, even when this runs on Windows for a worker inside WSL.
    return [path.as_posix() for path in (linker, bundle / "replay-worker", bundle / "lib/libg.so", bundle / "assets")]


def local_worker_command(backend="linux", *, bundle=None):
    """Use the Bionic runtime already installed on Linux or inside WSL."""
    bundle = Path(bundle or os.environ.get("CLASH_BUNDLE", DEFAULT_BUNDLE))
    linker = Path(os.environ.get("CLASH_LINKER", DEFAULT_LINKER))
    command = ["env", "-i", f"LD_LIBRARY_PATH={bundle.as_posix()}/lib", *_arguments(bundle, linker)]
    if backend == "wsl":
        distro = os.environ.get("CLASH_WSL_DISTRO", "Ubuntu-24.04")
        return ["wsl.exe", "-d", distro, "-u", "root", "--", *command]
    if backend != "linux":
        raise ValueError(f"Unknown local worker backend: {backend!r}.")
    return command


def _installed_runtime(bundle):
    linker = Path(os.environ.get("CLASH_LINKER", DEFAULT_LINKER))
    return all(path.is_file() for path in (linker, Path("/linkerconfig/ld.config.txt"),
                                          Path("/system/lib64/libandroid.so"), bundle / "replay-worker",
                                          bundle / "lib/libg.so", bundle / "lib/libclash_sim.so"))


def _docker_runtime(archive, bundle=None):
    if not archive.is_file():
        raise SimulationError(f"Linux runtime not found at {archive}. Supply the RL engine’s rootfs.tar archive.")
    docker = shutil.which("docker")
    if docker is None:
        raise SimulationError("Docker is required to start from rootfs.tar without installing Bionic on the host.")
    with archive.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    image = f"clash-playground-local:{digest}"
    cached = subprocess.run([docker, "image", "inspect", image], stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, timeout=15)
    if cached.returncode != 0:
        print(f"Preparing the local Docker image from {archive.name}…", flush=True)
        imported = subprocess.run([docker, "image", "import", str(archive), image], capture_output=True,
                                  text=True, timeout=120)
        if imported.returncode != 0:
            raise SimulationError(f"Could not prepare the Docker runtime. {imported.stderr.strip()}")
    options = [docker, "run", "--rm", "-i", "--network", "none", "--read-only", "--cap-drop", "ALL",
               "--security-opt", "no-new-privileges"]
    if bundle is not None:
        if not (bundle / "lib/libg.so").is_file() or not (bundle / "assets/logic/buildings.csv").is_file():
            raise SimulationError(f"Incomplete game bundle at {bundle}.")
        options.extend(["--volume", f"{bundle.resolve()}:{DEFAULT_BUNDLE}:ro"])
    linker, worker, *arguments = _arguments(DEFAULT_BUNDLE, DEFAULT_LINKER)
    library_path = f"{DEFAULT_BUNDLE.as_posix()}/lib"
    prepared = bundle is not None and (bundle / "apk-sha256").is_file()
    if not prepared and all((PROJECT_WORKER / name).is_file() for name in ("replay-worker", "libclash_sim.so")):
        directory = "/data/local/tmp/clash-playground-worker"
        options.extend(["--volume", f"{PROJECT_WORKER}:{directory}:ro"])
        library_path = f"{directory}:{library_path}"
        worker = f"{directory}/replay-worker"
    return [*options, "--env", f"LD_LIBRARY_PATH={library_path}", "--entrypoint", linker, image, worker, *arguments]


def linux_worker_command(*, archive=None, bundle=None):
    """Prefer the installed runtime, or import the RL rootfs privately into Docker."""
    if platform.system() != "Linux" or platform.machine() not in ("x86_64", "AMD64"):
        raise SimulationError("The resident runtime requires Linux x86-64 or WSL2.")
    if archive is not None:
        return _docker_runtime(Path(archive).resolve(), Path(bundle) if bundle is not None else None)
    candidate = Path(bundle or os.environ.get("CLASH_BUNDLE", DEFAULT_BUNDLE))
    if _installed_runtime(candidate):
        return local_worker_command(bundle=candidate)
    if bundle is not None:
        raise SimulationError(f"Incomplete Bionic bundle at {candidate}.")
    return _docker_runtime(DEFAULT_RUNTIME)


def restore_viewer_data(archive):
    """Restore only the generated viewer data from the private RL workspace archive."""
    archive = Path(archive)
    if not archive.is_file():
        raise SimulationError(f"Clash Playground data not found. Supply the RL engine’s workspace.tar.gz archive at {archive}.")
    print(f"Preparing local data from {archive.name}…", flush=True)
    prefix = "extracts/derived/"

    def select(member, destination):
        if not member.isfile() or not member.name.startswith(prefix):
            return None
        name = member.name[len(prefix):]
        if not any(name.startswith(item) if item.endswith("/") else name == item for item in VIEWER_DATA):
            return None
        if ".." in PurePosixPath(name).parts:
            raise SimulationError(f"Unexpected path in the data archive: {member.name}")
        member = tarfile.data_filter(member, destination)
        target = Path(destination) / member.name
        return None if target.exists() else member

    try:
        with tarfile.open(archive, "r:gz") as workspace:
            workspace.extractall(WORKSPACE, filter=select)
    except tarfile.TarError as error:
        raise SimulationError(f"Invalid data archive at {archive}. {error}") from error
