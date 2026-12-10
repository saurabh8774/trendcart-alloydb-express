#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH="$HOME/.local/node/bin:$PATH"

if [ ! -d "$ROOT_DIR/frontend/dist" ]; then
  echo "Building TrendCart React frontend..."
  (cd "$ROOT_DIR/frontend" && npm run build)
fi

echo "Starting TrendCart on http://0.0.0.0:8000 ..."
cd "$ROOT_DIR/backend"
exec .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000
