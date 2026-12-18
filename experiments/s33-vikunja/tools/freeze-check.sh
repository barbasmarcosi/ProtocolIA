#!/usr/bin/env bash
# Proves the engine is the GEN-8 engine (0469ced) and optionally hashes a generated app.
# Usage: tools/freeze-check.sh [generated-app-dir ...]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
BASE=0469cedb2e4cc59eb3ae337b65fea4892966c70b
git diff --exit-code --stat "$BASE" HEAD -- packages scripts/vnext examples/vnext package.json package-lock.json
test -z "$(git status --porcelain -- packages scripts/vnext package.json package-lock.json)"
for p in packages scripts/vnext examples/vnext package.json package-lock.json; do
  printf '%s %s\n' "$(git rev-parse "HEAD:$p")" "$p"
done
for d in "$@"; do
  printf 'generated %s sha256-of-file-list %s files=%s\n' "$d" \
    "$( (cd "$d" && find . -type f ! -path '*/node_modules/*' ! -path '*/target/*' ! -path '*/dist/*' -print0 | sort -z | xargs -0 sha256sum) | sha256sum | cut -d' ' -f1)" \
    "$(cd "$d" && find . -type f ! -path '*/node_modules/*' ! -path '*/target/*' ! -path '*/dist/*' | wc -l)"
done
echo FROZEN-OK
