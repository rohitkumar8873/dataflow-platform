#!/usr/bin/env bash
# Runs every automated check for DataFlow. Stops at the first failure.
# Usage (from the project root): ./scripts/check.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "== 1/4 Backend tests (pytest, no Databricks) =="
cd "$ROOT/backend"
./venv/bin/python -m pytest -q

echo "== 2/4 Frontend lint (ESLint) =="
cd "$ROOT/frontend"
npx eslint src

echo "== 3/4 Frontend tests (Vitest) =="
npm test --silent

echo "== 4/4 Frontend production build =="
npm run build --silent

echo "All checks passed."