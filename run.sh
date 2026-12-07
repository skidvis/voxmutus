#!/usr/bin/env sh
# VoxMutus server for macOS / Linux / Git Bash on Windows: installs on first run, then starts.
set -e
cd "$(dirname "$0")/server"
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) WIN=1; PY=.venv/Scripts/python; : "${PYTHON:=python}" ;;
  *) WIN=; PY=.venv/bin/python ;;
esac
if [ ! -f .venv/installed ]; then
  "${PYTHON:-python3}" -m venv .venv
  # Same as run.bat: NVIDIA build of PyTorch on Windows when a GPU driver is present.
  if [ -n "$WIN" ] && command -v nvidia-smi >/dev/null 2>&1; then
    "$PY" -m pip install torch --index-url "${TORCH_INDEX:-https://download.pytorch.org/whl/cu126}"
  fi
  CMAKE_POLICY_VERSION_MINIMUM=3.5 "$PY" -m pip install -r requirements.txt
  touch .venv/installed
fi
# Git Bash's terminal is a pipe to Windows Python, so output would be buffered without this.
PYTHONUNBUFFERED=1 exec "$PY" server.py
