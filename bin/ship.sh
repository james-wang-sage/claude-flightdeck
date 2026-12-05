#!/usr/bin/env bash
# Release this fork: bin/ship.sh <version> <commit-message-file>
# Stage the change first (git add <files>); this sets `version` in plugin.json, runs
# bin/check.sh, commits the staged change with the message file, pushes, waits for CI on
# that commit, then updates the installed plugin and checks it matches the repo.
# Finish with /reload-plugins in the session.
set -euo pipefail
[ $# -eq 2 ] || { echo "usage: bin/ship.sh <version, e.g. 0.6.2-jw.11> <commit-message-file>" >&2; exit 2; }
version=$1; msg=$(cd "$(dirname "$2")" && pwd)/$(basename "$2")
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
manifest=.claude-plugin/plugin.json
market=$(python3 -I -c 'import json;print(json.load(open(".claude-plugin/marketplace.json"))["name"])')
plugin=$(python3 -I -c 'import json;print(json.load(open(".claude-plugin/plugin.json"))["name"])')
repo=$(git remote get-url origin | sed -E 's#(git@github.com:|https://github.com/)##; s#\.git$##')

[ -f "$msg" ] || { echo "ship: no message file $msg" >&2; exit 2; }
git fetch -q origin
[ "$(git rev-list --count HEAD..origin/main)" = 0 ] || { echo "ship: origin/main has commits this branch lacks: merge them first" >&2; exit 1; }
current=$(python3 -I -c 'import json;print(json.load(open(".claude-plugin/plugin.json"))["version"])')
[ "$current" != "$version" ] || { echo "ship: already at $version; an unchanged version does not update" >&2; exit 1; }
# Until the commit, a failure puts the manifest back (index and file), so a rerun can use the same version.
trap 'git restore --staged --worktree "$manifest"' EXIT
sed -i.bak "s/\"version\": \"$current\"/\"version\": \"$version\"/" "$manifest" && rm -f "$manifest.bak"
git add "$manifest"

# Checked before the commit, so a failure leaves no commit and no spent version; the pre-push
# hook then finds this tree checked and skips it.
bin/check.sh
git commit -q -F "$msg"
trap - EXIT
git push -q origin HEAD:main
sha=$(git rev-parse HEAD)
echo "== pushed ${sha:0:7}; waiting for CI"
for _ in $(seq 30); do
  run=$(gh run list -R "$repo" --commit "$sha" --json databaseId -q '.[0].databaseId')
  [ -n "$run" ] && break
  sleep 4
done
[ -n "${run:-}" ] || { echo "ship: no CI run for ${sha:0:7} after 2 minutes" >&2; exit 1; }
gh run watch "$run" -R "$repo" --exit-status > /dev/null || { gh run view "$run" -R "$repo" --log-failed | grep -E '\(fail\)|error' | head -20; exit 1; }
gh run view "$run" -R "$repo" --json jobs -q '.jobs[] | "\(.name): \(.conclusion)"'

claude plugin marketplace update "$market" | tail -1
claude plugin update "$plugin@$market" | tail -1
installed="$HOME/.claude/plugins/cache/$market/$plugin/$version"
differs=$(git ls-files | while read -r f; do git show "HEAD:$f" | cmp -s - "$installed/$f" || echo "$f"; done)
[ -z "$differs" ] || { echo "ship: the installed $version differs from the repo in:" >&2; echo "$differs" | head >&2; exit 1; }
# The installed copy is verified above, so the versions it replaced are dead weight in the cache.
find "$HOME/.claude/plugins/cache/${market:?}/${plugin:?}" -mindepth 1 -maxdepth 1 -type d ! -name "$version" -exec rm -rf {} +
echo "== $version installed and matches the repo: run /reload-plugins"
