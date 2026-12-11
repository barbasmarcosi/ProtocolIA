#!/usr/bin/env bash
set -euo pipefail
# Explicitly frozen semantic baseline including #244, never a moving main ref.
baseline=de527bc842d37d77da1873c0e555613d959ea8f3
root="$(git rev-parse --show-toplevel)"
scratch="$(mktemp -d)"
before="$scratch/before"
cleanup() {
  git -C "$root" worktree remove --force "$before" 2>/dev/null || true
  rm -rf "$scratch"
}
trap cleanup EXIT
git -C "$root" worktree add --detach "$before" "$baseline"
fixtures=(gauge dynamic-order-versioned coffee-holdout-partial credit-atomic-boundary)
for fixture in "${fixtures[@]}"; do
  git -C "$root" diff --exit-code "$baseline" HEAD -- "examples/vnext/$fixture"
done
for dir in "$before" "$root"; do
  (
    cd "$dir"
    npm ci
    npm run build:vnext
    for fixture in "${fixtures[@]}"; do
      ./node_modules/.bin/tsp compile "examples/vnext/$fixture"
    done
  )
done
for fixture in "${fixtures[@]}"; do
  # Compare all emitted files, including canonical IR, OpenAPI, JDL and
  # adapter capability report. Any missing/extra file or byte is a failure.
  diff -qr "$before/examples/vnext/$fixture/tsp-output" "$root/examples/vnext/$fixture/tsp-output"
  echo "IDENTICAL_COMPILER_ARTIFACTS $fixture"
done
for target in nestjs modular-spring; do
  (
    cd "$before"
    npm run app:build -- examples/vnext/coffee-holdout-partial --target "$target" --out "$scratch/before-$target"
  )
  (
    cd "$root"
    npm run app:build -- examples/vnext/coffee-holdout-partial --target "$target" --out "$scratch/after-$target"
  )
  test -d "$scratch/before-$target/src"
  test -d "$scratch/after-$target/src"
  diff -qr "$scratch/before-$target/src" "$scratch/after-$target/src"
  echo "IDENTICAL_GENERATED_SERVER_SOURCE $target"
done
