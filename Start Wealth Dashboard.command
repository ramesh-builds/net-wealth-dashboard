#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
PORT="${PORT:-8765}"
URL="http://127.0.0.1:${PORT}"

if command -v curl >/dev/null 2>&1 && curl -fsS "${URL}/api/health" >/dev/null 2>&1; then
  echo "Net Wealth Dashboard is already running at ${URL}"
  open "${URL}"
  exit 0
fi

echo "Starting Net Wealth Dashboard at ${URL}..."
echo "Keep this window open while using the dashboard (press Ctrl+C to stop)."
exec /usr/bin/python3 WealthDashboard.py --port "${PORT}" --open
