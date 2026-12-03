#!/usr/bin/env bash
# Tests scripts/release.sh and the release gate of scripts/deploy.sh (#313) without touching GitHub or Netlify.
#
# It builds a throwaway repo in a temp dir from this checkout's release-relevant files, with a local bare repo as
# `origin` and a fake `gh` first on PATH (it answers `gh run list` from a file and records `gh release create`).
# deploy.sh is only ever run with --dry-run, which stops before the build, the token and the Netlify CLI.
#
# Usage: bash tests/release-test.sh      (exit 0 when every check passes)
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
REPO="$TMP/repo"
REMOTE="$TMP/remote.git"
BIN="$TMP/bin"
export GH_LOG="$TMP/gh.log"
export FAKE_RUNS="$TMP/runs.json"
export HOME="$TMP/home" # deploy.sh's log and keys live under $HOME: never the real ones
mkdir -p "$HOME" "$BIN"

failures=0
pass() { echo "PASS  $*"; }
fail() { echo "FAIL  $*"; failures=$((failures + 1)); }
expect() { if eval "$2"; then pass "$1"; else fail "$1"; fi; }

# --- the fake gh ---
cat >"$BIN/gh" <<'EOF'
#!/usr/bin/env bash
echo "gh $*" >>"$GH_LOG"
case "$1 $2" in
  "run list") cat "$FAKE_RUNS" ;;
  "release create") exit 0 ;;
  *) echo "fake gh: unexpected: $*" >&2; exit 1 ;;
esac
EOF
chmod +x "$BIN/gh"
export PATH="$BIN:$PATH"

runs() { # runs <sha> <status> <conclusion> [<sha> <status> <conclusion> ...]
  local out="[" sep=""
  while (($#)); do out+="$sep{\"headSha\":\"$1\",\"status\":\"$2\",\"conclusion\":\"$3\",\"event\":\"push\",\"databaseId\":1}"; sep=","; shift 3; done
  echo "$out]" >"$FAKE_RUNS"
}

# --- a repo with the files release.sh and deploy.sh read, and origin a local bare repo ---
git init -q --bare -b main "$REMOTE"
mkdir -p "$REPO/scripts" "$REPO/site/server" "$REPO/docs" "$REPO/build/packages"
cp "$SRC/scripts/release.sh" "$SRC/scripts/deploy.sh" "$REPO/scripts/"
cp "$SRC/site/package.json" "$SRC/site/package-lock.json" "$REPO/site/"
cp "$SRC/site/server/version.ts" "$REPO/site/server/"
printf 'build/\n' >"$REPO/.gitignore"
echo "# docs" >"$REPO/docs/README.md"
touch "$REPO/build/packages/alpha-v1.case.zip" "$REPO/build/packages/alpha-v3.case.zip" "$REPO/build/packages/beta-v2.case.zip"
cd "$REPO"
git init -q -b main
git config user.email release-test@example.invalid
git config user.name "release test"
git add -A
git commit -q -m "initial"
git remote add origin "$REMOTE"
git push -q origin main
START_VERSION="$(node -p 'require("./site/package.json").version')"
if [[ "$START_VERSION" != "0.1.0" ]]; then
  # Once a real release exists the checkout says X.Y.Z; reset the copy to the pre-release state the docs describe.
  node -e 'const f=require("fs");for(const p of ["site/package.json","site/package-lock.json"]){const d=JSON.parse(f.readFileSync(p));d.version="0.1.0";if(d.packages&&d.packages[""])d.packages[""].version="0.1.0";f.writeFileSync(p,JSON.stringify(d,null,2)+"\n")}'
  sed -i 's/APP_VERSION = "[^"]*"/APP_VERSION = "0.1.0"/' site/server/version.ts
  git commit -qam "reset version for the test"
  git push -q origin main
fi
head_sha() { git rev-parse HEAD; }
out="$TMP/out.txt"
release() { set +e; bash scripts/release.sh "$@" >"$out" 2>&1; status=$?; set -e; }
deploy() { set +e; bash scripts/deploy.sh "$@" >"$out" 2>&1; status=$?; set -e; }

# --- release.sh refusals ---
runs "$(head_sha)" completed success
release
expect "no bump argument -> usage, exit 2" '[[ $status -eq 2 ]]'

echo dirt >untracked.txt
release patch --dry-run
expect "dirty tree refused" '[[ $status -ne 0 ]] && grep -q "not clean" "$out"'
rm untracked.txt

git switch -q -c feature
release patch --dry-run
expect "not on main refused" '[[ $status -ne 0 ]] && grep -q "cut from main" "$out"'
git switch -q main

echo "local" >local.txt && git add local.txt && git commit -qm "unpushed"
runs "$(head_sha)" completed success
release patch --dry-run
expect "HEAD ahead of origin/main refused" '[[ $status -ne 0 ]] && grep -q "is not origin/main" "$out"'
git reset -q --hard origin/main

runs "$(head_sha)" completed failure
release patch --dry-run
expect "red CI on HEAD refused" '[[ $status -ne 0 ]] && grep -q "did not pass" "$out"'
runs "$(head_sha)" in_progress ""
release patch --dry-run
expect "running CI on HEAD refused" '[[ $status -ne 0 ]] && grep -q "still running" "$out"'
runs 0000000000000000000000000000000000000000 completed success
release patch --dry-run
expect "no CI run refused" '[[ $status -ne 0 ]] && grep -q "no CI run" "$out"'

# a code change after the last green run: refused; a docs-only change after it: accepted
GREEN="$(head_sha)"
echo "// code" >>site/server/version.ts && git commit -qam "code change" && git push -q origin main
runs "$GREEN" completed success
release patch --dry-run
expect "code change since the last green run refused" '[[ $status -ne 0 ]] && grep -q "code changed after it" "$out"'
git reset -q --hard "$GREEN" && git push -q -f origin main
echo "more" >>docs/README.md && git commit -qam "docs only" && git push -q origin main
release major --dry-run
expect "docs-only change since the last green run accepted" '[[ $status -eq 0 ]] && grep -q "every change since is docs-only" "$out"'

# --- the dry run changes nothing and shows the plan ---
before="$(head_sha)"
expect "dry run: first release is v1.0.0 from 0.1.0 (major)" 'grep -q "(no previous release) -> v1.0.0 (major)" "$out"'
expect "dry run: prints the tag and push commands" 'grep -q "would run: git tag -a v1.0.0" "$out" && grep -q "would run: git push --atomic origin HEAD:refs/heads/main refs/tags/v1.0.0" "$out"'
expect "dry run: notes list the newest version of each case package" 'grep -q "\`alpha\` v3" "$out" && grep -q "\`beta\` v2" "$out" && ! grep -q "\`alpha\` v1" "$out"'
expect "dry run: no commit, no tag, clean tree" '[[ "$(head_sha)" == "$before" && -z "$(git tag)" && -z "$(git status --porcelain)" ]]'
expect "dry run: no gh release create" '! grep -q "release create" "$GH_LOG"'

# --- a real first release (against the local bare remote and the fake gh) ---
runs "$(head_sha)" completed success
release major
expect "first release succeeds" '[[ $status -eq 0 ]]' || cat "$out"
expect "version bumped to 1.0.0 everywhere" '[[ "$(node -p "require(\"./site/package.json\").version")" == 1.0.0 && "$(node -p "require(\"./site/package-lock.json\").version")" == 1.0.0 && "$(node -p "require(\"./site/package-lock.json\").packages[\"\"].version")" == 1.0.0 ]] && grep -q "APP_VERSION = \"1.0.0\"" site/server/version.ts'
expect "release commit subject" '[[ "$(git log -1 --format=%s)" == "chore(release): v1.0.0" ]]'
expect "annotated tag v1.0.0 on the release commit" '[[ "$(git cat-file -t v1.0.0)" == tag && "$(git rev-parse v1.0.0^{commit})" == "$(head_sha)" ]]'
expect "main and the tag pushed to origin" '[[ "$(git --git-dir="$REMOTE" rev-parse main)" == "$(head_sha)" && "$(git --git-dir="$REMOTE" rev-parse v1.0.0^{commit})" == "$(head_sha)" ]]'
expect "first release: gh release create without generated notes (no previous tag)" 'grep -q "^gh release create v1.0.0 --verify-tag --title v1.0.0 --notes-file" "$GH_LOG" && ! grep -q "generate-notes" "$GH_LOG"'
expect "tree clean after the release" '[[ -z "$(git status --porcelain)" ]]'

# --- deploy.sh's gate (dry runs only) ---
deploy --dry-run
expect "deploy: a clean checked-out tag is accepted" '[[ $status -eq 0 ]] && grep -q "deploying release v1.0.0" "$out" && grep -q "BUILD_TAG=v1.0.0" "$out" && grep -q "pre-deploy-v1.0.0" "$out"'
echo "x" >>docs/README.md
deploy --dry-run
expect "deploy: a dirty tree at a tag is refused" '[[ $status -ne 0 ]] && grep -q "REFUSING: the working tree has uncommitted changes" "$out"'
deploy --dry-run --allow-untagged
expect "deploy: --allow-untagged warns loudly and names it UNTAGGED" '[[ $status -eq 0 ]] && grep -q "WARNING: --allow-untagged" "$out" && grep -q "UNTAGGED-.*-dirty" "$out"'
git checkout -q docs/README.md
echo "after" >>docs/README.md && git commit -qam "after the release" && git push -q origin main
deploy --dry-run
expect "deploy: an untagged HEAD is refused" '[[ $status -ne 0 ]] && grep -q "is not a release tag" "$out"'
expect "deploy: dry runs wrote no deploy log" '[[ ! -e "$HOME/.incidentlab-deploys.log" ]]'
git checkout -q v1.0.0
deploy --dry-run
expect "deploy: rollback = checking out a tag and deploying it" '[[ $status -eq 0 ]] && grep -q "deploying release v1.0.0" "$out"'
git switch -q main

# --- a second release: notes generated from the PRs since the previous tag ---
runs "$(head_sha)" completed success
: >"$GH_LOG"
release patch
expect "second release: v1.0.0 -> v1.0.1" '[[ $status -eq 0 ]] && grep -q "v1.0.0 -> v1.0.1 (patch)" "$out"'
expect "second release: generated notes start at the previous tag" 'grep -q "^gh release create v1.0.1 .*--generate-notes --notes-start-tag v1.0.0" "$GH_LOG"'
release patch --dry-run
expect "an existing tag or drift is refused" '[[ $status -ne 0 ]]'

# --- drift between site/package.json and the last tag ---
node -e 'const f=require("fs");const d=JSON.parse(f.readFileSync("site/package.json"));d.version="9.9.9";f.writeFileSync("site/package.json",JSON.stringify(d,null,2)+"\n")'
git commit -qam "drift" && git push -q origin main
runs "$(head_sha)" completed success
release patch --dry-run
expect "package.json out of step with the last tag refused" '[[ $status -ne 0 ]] && grep -q "Fix the drift" "$out"'

echo
if [[ $failures -eq 0 ]]; then echo "ALL PASS"; else echo "$failures FAILED"; fi
exit $((failures > 0))
