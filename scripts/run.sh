#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
contained_node="$project_dir/../legendkeeper-mcp/.runtime/node/bin"
if ! command -v node >/dev/null 2>&1 && [[ -x "$contained_node/node" ]]; then
  export PATH="$contained_node:$PATH"
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22.13+ is required. Install Node or use the existing LegendKeeper runtime."
  exit 1
fi
cd "$project_dir"
if [[ ! -d node_modules ]]; then
  npm ci
fi
exec npm run "${1:-dev}"
