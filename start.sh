#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js >= 18 is required. Install from https://nodejs.org/"
  exit 1
fi

if [ ! -f "app/engine/explanation-engine.wasm" ] || [ ! -f "app/data/eco.json" ]; then
  echo "[*] First run: downloading Stockfish 19 Full (95MB), CEE WASM & 61,195 ECO openings..."
  node scripts/setup-assets.js
fi

echo "[*] Starting Chess.com Diamond Mastery on http://localhost:${PORT:-4321} ..."
node viewer/server.js
