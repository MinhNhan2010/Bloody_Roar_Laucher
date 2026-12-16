#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if ! command -v node >/dev/null 2>&1; then
  echo "[LOI] Vui long cai Node.js 22+ truoc khi chay."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "[1/3] Dang cai dat thu vien..."
  npm install
fi

if [ ! -d dist ]; then
  echo "[2/3] Dang build giao dien Web..."
  npm run build
fi

mkdir -p games runtimes
echo "[3/3] Khoi dong Desktop Companion (:19970) + Web Arena (:8080)..."
node desktop/launcher.mjs --games ./games --runtimes ./runtimes --server http://localhost:8080 &
DESKTOP_PID=$!
trap 'kill "$DESKTOP_PID" 2>/dev/null || true' EXIT

exec node server.js
