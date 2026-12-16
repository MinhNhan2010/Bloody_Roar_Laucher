#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p "${SCRIPT_DIR}/games" "${SCRIPT_DIR}/runtimes"
echo "Starting Bloody Roar 5-in-1 Desktop Companion (Bridge :19970 | UDP Tunnel :7777)..."
exec node "${SCRIPT_DIR}/launcher.mjs" \
  --games "${SCRIPT_DIR}/games" \
  --runtimes "${SCRIPT_DIR}/runtimes" \
  --server "__DEFAULT_SERVER_ORIGIN__" "$@"
