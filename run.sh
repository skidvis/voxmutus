#!/usr/bin/env sh
# VoxMutus server for macOS / Linux: installs on first run, then starts.
set -e
cd "$(dirname "$0")/server"
if [ ! -f .venv/installed ]; then
  "${PYTHON:-python3}" -m venv .venv
  CMAKE_POLICY_VERSION_MINIMUM=3.5 .venv/bin/python -m pip install -r requirements.txt
  touch .venv/installed
fi
exec .venv/bin/python server.py
