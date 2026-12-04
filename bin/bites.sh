#!/usr/bin/env bash
# Does the new test bite? bin/bites.sh <fixed file>...
# Swaps each file back to its HEAD version, runs the tests, restores the fix whatever
# happens, and prints the tests that failed without it. None failing: the test misses the bug.
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
[ $# -ge 1 ] || { echo "usage: bin/bites.sh <file changed by the fix>..." >&2; exit 2; }
keep=$(mktemp -d)
restore() { for f in "$@"; do cp "$keep/$(echo "$f" | tr / _)" "$f"; done; rm -rf "$keep"; }
for f in "$@"; do cp "$f" "$keep/$(echo "$f" | tr / _)"; done
trap 'restore "$@"' EXIT
for f in "$@"; do git show "HEAD:$f" > "$f"; done
failed=$(claude plugin test . 2>&1 | grep '^(fail)' || true)
if [ -z "$failed" ]; then echo "bites: no test fails without the fix" >&2; exit 1; fi
echo "$failed"
