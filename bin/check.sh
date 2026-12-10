#!/usr/bin/env bash
# Run CI's checks here, before a push: validate and test on every Claude Code in the
# ci.yml matrix, then tsc against the types the `types: true` leg's engine writes.
# The versions are read from ci.yml, so this follows the matrix. Engines are kept in
# ~/.cache/flightdeck-ci/<version>; the first run of a version downloads it.
# Usage: bin/check.sh [<commit>]. It checks a copy of what is committed or pushed: the
# index (the next commit) by default, or <commit>; unstaged edits never reach it.
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
# A tree that passed is recorded, so the pre-push run after ship.sh's own skips the same tree.
stamp="$(git rev-parse --absolute-git-dir)/flightdeck-checked"
# Unstaged and untracked files are left out of the check: name them, so a pass is not read as covering them.
if [ $# -eq 0 ]; then
  left=$(git ls-files -m -o --exclude-standard)
  [ -z "$left" ] || printf 'check: not checked, unstaged (git add them first):\n%s\n' "$left" >&2
fi
if [ $# -ge 1 ]; then hash=$(git rev-parse "$1^{tree}"); else hash=$(git write-tree); fi
if [ "$(cat "$stamp" 2> /dev/null)" = "$hash" ]; then echo "== tree $hash checked already"; exit 0; fi
tree=$(mktemp -d)
trap 'rm -rf "$tree"' EXIT
if [ $# -ge 1 ]; then git archive "$1" | tar -x -C "$tree"; else git checkout-index -a --prefix="$tree/"; fi
cd "$tree"
ci=.github/workflows/ci.yml
cache="${XDG_CACHE_HOME:-$HOME/.cache}/flightdeck-ci"
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1

versions=$(grep -oE 'claude-code: [0-9.]+' "$ci" | awk '{print $2}')
types_version=$(grep -B1 -E '^\s+types: true' "$ci" | grep -oE 'claude-code: [0-9.]+' | awk '{print $2}')
ts_version=$(grep -oE 'TYPESCRIPT_VERSION: [0-9.]+' "$ci" | awk '{print $2}')
[ -n "$versions" ] && [ -n "$types_version" ] && [ -n "$ts_version" ] || { echo "check: cannot read the matrix from $ci" >&2; exit 2; }

engine() { # the claude binary of one version, installed on first use
  local dir="$cache/$1"
  if ! "$dir/node_modules/.bin/claude" --version > /dev/null 2>&1; then
    npm install --silent --prefix "$dir" "@anthropic-ai/claude-code@$1" >&2
    # The package's postinstall puts the native binary in place; it did not run here once.
    (cd "$dir" && node node_modules/@anthropic-ai/claude-code/install.cjs) > /dev/null 2>&1 || true
  fi
  echo "$dir/node_modules/.bin/claude"
}

echo "== kept writes"
python3 -I bin/kept-writes.py

for v in $versions; do
  claude=$(engine "$v")
  echo "== Claude Code $v: validate, test"
  "$claude" plugin validate . > /dev/null || { "$claude" plugin validate .; exit 1; }
  log=$(mktemp)
  if ! "$claude" plugin test . > "$log" 2>&1; then
    grep -A8 '(fail)' "$log" || tail -20 "$log"
    exit 1
  fi
  grep -E '^ *[0-9]+ (pass|fail)' "$log"
  rm -f "$log"
done

# tsc needs .claude-plugin/types/, which only an interactive session that loads the mod
# writes: start one under a throwaway config (no credentials, no model call), wait for the
# files, stop it. As in ci.yml, with macOS script(1) in place of setsid.
echo "== tsc against Claude Code $types_version's types"
claude=$(engine "$types_version")
types=.claude-plugin/types
rm -rf "$types"
conf=$(mktemp -d)
printf '{"hasCompletedOnboarding":true,"theme":"dark","projects":{"%s":{"hasTrustDialogAccepted":true}}}\n' "$(pwd -P)" > "$conf/.claude.json"
(sleep 120 | CLAUDE_CONFIG_DIR="$conf" TERM=xterm-256color script -q /dev/null "$claude" --plugin-dir . > /dev/null 2>&1) 2> /dev/null &
bg=$!
disown "$bg" # no job notice when it is stopped
for _ in $(seq 90); do
  [ -f "$types/tsconfig.json" ] && [ -f "$types/claude-code/index.d.ts" ] \
    && [ -f "$types/claude-code-tools/index.d.ts" ] && [ -f "$types/claude-code-mcp/index.d.ts" ] && break
  sleep 1
done
sleep 1
pkill -f "$cache/$types_version/node_modules" 2> /dev/null || true # only the engine this script started
pkill -P "$bg" 2> /dev/null || true # its sleep and script
rm -rf "$conf"
[ -f "$types/claude-code/index.d.ts" ] || { echo "check: Claude Code $types_version wrote no types" >&2; exit 1; }
npx -y -p "typescript@$ts_version" tsc -p .
echo "$hash" > "$stamp"
echo "== all checks pass"
