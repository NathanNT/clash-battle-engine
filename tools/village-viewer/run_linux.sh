#!/usr/bin/env bash
# Start the full local Playground with the Linux workers shared with Clash RL.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
python=${CLASH_PLAYGROUND_PYTHON:-python3}

if [[ $(uname -s) != Linux || $(uname -m) != x86_64 ]]; then
    echo "This launcher requires Linux x86-64 or WSL2." >&2
    exit 1
fi
if ! command -v "$python" > /dev/null; then
    echo "Install Python 3.11 or later." >&2
    exit 1
fi
if ! "$python" -c 'import sys; sys.exit(sys.version_info < (3, 11))'; then
    echo "Clash Playground requires Python 3.11 or later." >&2
    exit 1
fi
if ! "$python" -c 'import jsonschema' 2>/dev/null; then
    venv="$root/.tools/clash-playground-linux-venv"
    if [[ ! -x "$venv/bin/python" ]]; then
        "$python" -m venv "$venv" || {
            echo "Install python3-venv and run the command again." >&2
            exit 1
        }
    fi
    python="$venv/bin/python"
    if ! "$python" -c 'import jsonschema' 2>/dev/null; then
        "$python" -m pip install 'jsonschema==4.25.1'
    fi
fi

exec "$python" -B "$here/serve.py" --resident-backend linux --resident-workers 2 "$@"
