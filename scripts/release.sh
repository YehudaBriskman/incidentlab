#!/usr/bin/env bash
# Cut a release of IncidentLab (#313): bump the version, tag it, push, and publish a GitHub release.
# Production runs only released tags: scripts/deploy.sh deploys a checked-out tag (docs/RELEASING.md).
#
# Usage: ./scripts/release.sh <patch|minor|major> [--dry-run]
#
# Before it changes anything it requires:
#   - the `main` branch, with a clean tree (no staged, unstaged or untracked files);
#   - HEAD equal to origin/main after a fetch (nothing to pull, nothing unpushed);
#   - a successful CI run (workflow ci.yml) on HEAD. CI skips docs-only pushes, so when HEAD has no CI run it
#     accepts the newest commit that has one, provided that run succeeded and every change since is docs-only
#     (`*.md` or `docs/`, the workflow's paths-ignore);
#   - site/package.json's version equal to the previous release tag, if there is one (no drift).
# Then it:
#   1. sets the new version in site/package.json, site/package-lock.json and site/server/version.ts;
#   2. commits them as "chore(release): vX.Y.Z" and makes the annotated tag vX.Y.Z on that commit;
#   3. pushes main and the tag together (git push --atomic);
#   4. creates the GitHub release vX.Y.Z: notes generated from the PRs merged since the previous tag, plus the
#      case packages in build/packages and their versions.
# --dry-run runs every check, then prints the version, the commands and the release notes without changing anything.
#
# The first release: production before it was untagged and site/package.json says 0.1.0, so the first real
# release is `./scripts/release.sh major` -> v1.0.0.
set -euo pipefail

usage() { sed -n 2,24p "$0" | sed 's/^# \{0,1\}//'; }

BUMP=""
DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    patch|minor|major) [[ -z "$BUMP" ]] || { echo "[release] ERROR: give one of patch|minor|major, once" >&2; exit 2; }; BUMP="$arg" ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "[release] ERROR: unknown argument: $arg" >&2; usage >&2; exit 2 ;;
  esac
done
[[ -n "$BUMP" ]] || { usage >&2; exit 2; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

say() { echo "[release] $*"; }
die() { echo "[release] REFUSING: $*" >&2; exit 1; }
run() {
  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf '[release] (dry run) would run:'; printf ' %q' "$@"; echo
  else
    "$@"
  fi
}

command -v gh >/dev/null || die "the GitHub CLI (gh) is not installed"
command -v node >/dev/null || die "node is not installed"

# --- 1. clean main, in sync with origin ---
branch="$(git symbolic-ref --short -q HEAD || true)"
[[ "$branch" == "main" ]] || die "releases are cut from main (on: ${branch:-detached HEAD}). git switch main && git pull"
[[ -z "$(git status --porcelain)" ]] || { git status --short >&2; die "the working tree is not clean"; }
say "fetching origin"
git fetch --quiet --tags origin main
head="$(git rev-parse HEAD)"
remote="$(git rev-parse origin/main)"
[[ "$head" == "$remote" ]] || die "main ($(git rev-parse --short HEAD)) is not origin/main ($(git rev-parse --short origin/main)). Pull or push first"

# --- 2. green CI on HEAD (or docs-only since the last green run) ---
say "checking CI on $(git rev-parse --short HEAD)"
runs_json="$(gh run list --workflow ci.yml --branch main --limit 100 --json headSha,status,conclusion,event,databaseId)" \
  || die "could not list CI runs (gh run list failed; is gh logged in?)"
ci_sha="$(RUNS="$runs_json" node --input-type=module -e '
import { execFileSync } from "node:child_process";
const runs = JSON.parse(process.env.RUNS ?? "[]");
const git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
const commits = git("rev-list", "--max-count=200", "HEAD").split("\n").filter(Boolean);
const docsOnly = (from) => git("diff", "--name-only", from, "HEAD").split("\n").filter(Boolean).every((f) => f.endsWith(".md") || f.startsWith("docs/"));
for (const sha of commits) {
  const mine = runs.filter((r) => r.headSha === sha);
  if (mine.length === 0) continue;
  if (mine.some((r) => r.conclusion === "success")) {
    if (sha === commits[0] || docsOnly(sha)) { console.log(sha); process.exit(0); }
    console.error(`the newest CI run is on ${sha.slice(0, 12)}, and code changed after it`); process.exit(1);
  }
  if (mine.some((r) => r.status !== "completed")) { console.error(`CI is still running on ${sha.slice(0, 12)}; wait for it`); process.exit(1); }
  console.error(`CI did not pass on ${sha.slice(0, 12)} (${mine.map((r) => r.conclusion || r.status).join(", ")})`); process.exit(1);
}
console.error("no CI run found on main for HEAD or any of its recent commits"); process.exit(1);
')" || die "no green CI on HEAD (see above)"
if [[ "$ci_sha" == "$head" ]]; then
  say "CI passed on HEAD"
else
  say "CI passed on $(git rev-parse --short "$ci_sha"); every change since is docs-only"
fi

# --- 3. the versions ---
current="$(node -p 'require("./site/package.json").version')"
[[ "$current" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "site/package.json version '$current' is not X.Y.Z"
prev_tag="$(git tag --list 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname --merged HEAD | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -n1 || true)"
if [[ -n "$prev_tag" && "$prev_tag" != "v$current" ]]; then
  die "site/package.json says $current but the last release tag is $prev_tag. Fix the drift first"
fi
IFS=. read -r major minor patch <<<"$current"
case "$BUMP" in
  major) next="$((major + 1)).0.0" ;;
  minor) next="$major.$((minor + 1)).0" ;;
  patch) next="$major.$minor.$((patch + 1))" ;;
esac
tag="v$next"
if git rev-parse -q --verify "refs/tags/$tag" >/dev/null || [[ -n "$(git ls-remote --tags origin "refs/tags/$tag")" ]]; then
  die "tag $tag already exists"
fi
say "release: ${prev_tag:-(no previous release)} -> $tag ($BUMP)"

# --- 4. release notes: the case packages (the PR list is generated by GitHub) ---
notes="$(mktemp)"
trap 'rm -f "$notes"' EXIT
{
  if [[ -z "$prev_tag" ]]; then
    echo "The first tagged release. Production before it ran untagged builds of main."
    echo
  fi
  echo "## Case packages"
  echo
  echo "Built with this release in \`build/packages\` (a case reaches the site only when its package is uploaded and published; a deploy changes no case)."
  echo
  shopt -s nullglob
  pkgs=("$ROOT"/build/packages/*-v*.case.zip)
  shopt -u nullglob
  if [[ ${#pkgs[@]} -eq 0 ]]; then
    echo "- none built (run \`./scripts/build-all.sh\` before releasing to list them)"
  else
    for p in "${pkgs[@]}"; do basename "$p" .case.zip; done \
      | sed -E 's/^(.*)-v([0-9]+)$/\1 \2/' | sort -k1,1 -k2,2n \
      | awk '{ v[$1] = $2 } END { for (id in v) print id, v[id] }' | sort \
      | while read -r id v; do echo "- \`$id\` v$v"; done
  fi
  echo
  echo "Deploy: \`git checkout $tag && ./scripts/deploy.sh\`. Roll back: deploy ${prev_tag:-the previous tag} the same way."
} >"$notes"

# --- 5. bump, commit, tag, push, release ---
bump_files() {
  NEXT="$next" node --input-type=module -e '
import { readFileSync, writeFileSync } from "node:fs";
const next = process.env.NEXT;
for (const file of ["site/package.json", "site/package-lock.json"]) {
  const data = JSON.parse(readFileSync(file, "utf8"));
  data.version = next;
  if (data.packages?.[""]) data.packages[""].version = next;
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}
const v = "site/server/version.ts";
const src = readFileSync(v, "utf8");
const out = src.replace(/export const APP_VERSION = "[^"]*";/, `export const APP_VERSION = "${next}";`);
if (out === src && !src.includes(`APP_VERSION = "${next}"`)) { console.error("APP_VERSION not found in " + v); process.exit(1); }
writeFileSync(v, out);
'
}

if [[ "$DRY_RUN" -eq 1 ]]; then
  say "(dry run) would set version $next in site/package.json, site/package-lock.json, site/server/version.ts"
else
  bump_files
fi
run git add site/package.json site/package-lock.json site/server/version.ts
run git commit -q -m "chore(release): $tag" -m "Release $tag: sets the version in site/package.json, site/package-lock.json and site/server/version.ts. The annotated tag $tag points at this commit; deploy it with scripts/deploy.sh (docs/RELEASING.md)."
run git tag -a "$tag" -m "IncidentLab $tag"
run git push --atomic origin HEAD:refs/heads/main "refs/tags/$tag"
release_args=(gh release create "$tag" --verify-tag --title "$tag" --notes-file "$notes")
if [[ -n "$prev_tag" ]]; then
  release_args+=(--generate-notes --notes-start-tag "$prev_tag")
fi
run "${release_args[@]}"

if [[ "$DRY_RUN" -eq 1 ]]; then
  say "(dry run) release notes (with a previous tag, GitHub adds the PRs merged since it after these):"
  sed 's/^/    /' "$notes"
  say "(dry run) nothing was changed"
else
  say "released $tag. Deploy it: git checkout $tag && ./scripts/deploy.sh"
fi
