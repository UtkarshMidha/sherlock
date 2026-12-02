#!/usr/bin/env bash
# A4 acceptance: full journey against a running backend. Usage: bash scripts/smoke_api.sh [base_url]
set -euo pipefail
cd "$(dirname "$0")/.."
uv run python -m scripts.smoke_api "${1:-${API:-http://localhost:8000}}"
