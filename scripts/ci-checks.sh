#!/usr/bin/env bash
# Every fast check of a change, side by side on one machine (.github/workflows/ci.yml, docs/testing.md).
#   BASE  the commit to compare with. Empty: check everything.
#   FULL  "true": the whole lint and every unit test, whatever changed.
set -uo pipefail
logs="$(mktemp -d)"
full="${FULL:-false}"

# Everything the change touches that still exists (deleted files can't be linted or have tests related to them).
all="$logs/all"; present="$logs/present"
if [ -z "${BASE:-}" ] || ! git diff --name-only "$BASE...HEAD" > "$all" || ! git diff --name-only --diff-filter=d "$BASE...HEAD" > "$present"; then
  full=true
elif ! grep -qvE '^docs/|\.md$' "$all"; then
  echo "Only docs changed: nothing to build or test."; exit 0
# What every check depends on: dependencies, TypeScript, lint, test or build config, the test stubs, or CI itself.
elif grep -qE '^(package(-lock)?\.json|(apps|packages)/[^/]+/package\.json|tsconfig[^/]*\.json|apps/web/tsconfig[^/]*\.json|vitest\.config\.[cm]?[jt]s|eslint\.config\.[cm]?js|apps/web/eslint\.config\.[cm]?js|apps/web/next\.config\.[cm]?[jt]s|playwright\.config\.ts|tests/stubs/|scripts/ci-checks\.sh|\.github/)' "$all"; then
  full=true
fi
echo "Scope: $([ "$full" = true ] && echo 'the whole lint and every unit test' || echo 'the changed files and the unit tests related to them')"

# File names go through xargs, never the shell, so route folders like (studio)/[id] stay literal.
lint() {
  local cache=(--cache --cache-strategy content --cache-location node_modules/.cache/eslint/)
  if [ "$full" = true ]; then npx eslint . "${cache[@]}"; return; fi
  grep -E '\.(c|m)?(j|t)sx?$' "$present" > "$logs/lint-files" || { echo "No JavaScript or TypeScript files changed."; return 0; }
  xargs -d '\n' -a "$logs/lint-files" npx eslint --no-warn-ignored "${cache[@]}"
}
# Vitest follows the import graph from each changed file to the tests that reach it, across packages.
unit() {
  if [ "$full" = true ]; then npm test; return; fi
  [ -s "$present" ] || { echo "Nothing changed that tests could relate to."; return 0; }
  xargs -d '\n' -a "$present" npx vitest related --run --project unit --passWithNoTests
}
# Help is for signed-in creators (docs/help.md): none of its text may land in a public file of the build.
# And no large library may ride along in every server function (docs/performance.md).
build() { npm run build && node scripts/check-help-private.mjs && node scripts/check-function-size.mjs; }

declare -A pids
lint > "$logs/lint" 2>&1 & pids[lint]=$!
unit > "$logs/unit" 2>&1 & pids[unit]=$!
# One after the other: both write apps/web/.next.
{ build > "$logs/build" 2>&1; b=$?; npm run typecheck > "$logs/typecheck" 2>&1; t=$?; echo "$b $t" > "$logs/lane"; } & pids[lane]=$!

bad=0
result() {
  if [ "$2" = 0 ]; then echo "$1: passed"; return; fi
  bad=1; echo "::error::The $1 check failed. Its log is below."; echo "::group::$1"; tail -n 200 "$logs/$1"; echo "::endgroup::"
}
wait "${pids[lint]}"; result lint $?
wait "${pids[unit]}"; result unit $?
wait "${pids[lane]}"; read -r b t < "$logs/lane" || { b=1; t=1; }
result build "$b"; result typecheck "$t"
exit "$bad"
