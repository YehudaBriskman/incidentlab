#!/usr/bin/env bash
# Build everything and deploy IncidentLab to Netlify (static site + /api Function).
#
# Requires: NETLIFY_AUTH_TOKEN in the environment, or a token in ~/.netlify-token.
# The repo root must already be linked to the Netlify site (.netlify/state.json).
#
# On first deploy it creates the ADMIN_KEY env var on the site (production context) and stores a
# copy in ~/.incidentlab-admin-key (mode 600). The key is never printed.
#
# Production data safety (docs/DATA.md):
#   1. refuses to deploy if a released case's answers/points changed since the last deploy
#      (players mid-case would be scored against a different key) unless --accept-answer-changes;
#   2. takes a full backup of the production store to ~/.incidentlab-backups/ BEFORE deploying,
#      and aborts if the backup fails;
#   3. after deploying, checks for pending data migrations and applies them only with --migrate
#      (the new code reads old and new shapes, so deploying first is safe).
#
# Releases only (#313, docs/RELEASING.md): it deploys a checked-out release tag (HEAD exactly at a vX.Y.Z tag, the
# tree clean) and refuses anything else. The tag goes into the build stamp (<meta name="build"> "vX.Y.Z (sha)"), into
# the site's INCIDENTLAB_BUILD / INCIDENTLAB_DEPLOYED_AT (GET /api/version, the admin overview), into the backup's
# reason (pre-deploy-vX.Y.Z), and into ~/.incidentlab-deploys.log ("<tag> <iso time>"). Roll back by deploying the
# previous tag: git checkout vX.Y.Z && ./scripts/deploy.sh
#   --allow-untagged  emergencies only: deploys an untagged or dirty tree with a loud warning, recorded as UNTAGGED
#                     in the deploy log and the backup's reason.
#   --dry-run         checks the tag and the tree, prints what it would deploy, and stops: no build, no Netlify.
#
# Usage: ./scripts/deploy.sh [--migrate] [--accept-answer-changes] [--allow-untagged] [--dry-run]
set -euo pipefail

RUN_MIGRATIONS=0
ACCEPT_ANSWER_CHANGES=0
ALLOW_UNTAGGED=0
DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --migrate) RUN_MIGRATIONS=1 ;;
    --accept-answer-changes) ACCEPT_ANSWER_CHANGES=1 ;;
    --allow-untagged) ALLOW_UNTAGGED=1 ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) sed -n 2,30p "$0"; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# --- 0. releases only (#313): HEAD must be exactly a vX.Y.Z tag, on a clean tree ---
DEPLOY_LOG="$HOME/.incidentlab-deploys.log"
BUILD_SHA="$(git rev-parse --short=12 HEAD)"
TREE_DIRTY="$(git status --porcelain)"
TAG="$(git tag --points-at HEAD --list 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n1 || true)"
problem=""
if [[ -z "$TAG" ]]; then
  problem="HEAD ($BUILD_SHA) is not a release tag. Cut one with ./scripts/release.sh, then: git checkout vX.Y.Z"
elif [[ -n "$TREE_DIRTY" ]]; then
  problem="the working tree has uncommitted changes, so it is not $TAG as released"
elif [[ "v$(node -p 'require("./site/package.json").version')" != "$TAG" ]]; then
  problem="site/package.json's version does not match $TAG"
fi
if [[ -n "$problem" ]]; then
  if [[ "$ALLOW_UNTAGGED" -ne 1 ]]; then
    echo "[deploy] REFUSING: $problem." >&2
    echo "[deploy] Production runs released tags only (docs/RELEASING.md). Emergencies: --allow-untagged (audited)." >&2
    exit 1
  fi
  TAG=""
  DEPLOY_NAME="UNTAGGED-$BUILD_SHA${TREE_DIRTY:+-dirty}"
  echo "[deploy] ############################################################################" >&2
  echo "[deploy] WARNING: --allow-untagged: $problem." >&2
  echo "[deploy] Deploying $DEPLOY_NAME. This is recorded in $DEPLOY_LOG and the backup's name." >&2
  echo "[deploy] Cut a release (./scripts/release.sh) and deploy its tag as soon as you can." >&2
  echo "[deploy] ############################################################################" >&2
else
  DEPLOY_NAME="$TAG"
  echo "[deploy] deploying release $TAG ($BUILD_SHA)"
fi
if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "[deploy] (dry run) would build with BUILD_TAG=${TAG:-<none>} BUILD_SHA=$BUILD_SHA${TREE_DIRTY:+-dirty}, back up as pre-deploy-$DEPLOY_NAME,"
  echo "[deploy] (dry run) deploy to Netlify production and record \"$DEPLOY_NAME <time>\" in $DEPLOY_LOG. Nothing was changed."
  exit 0
fi
export BUILD_TAG="${TAG:-none}" # "none": never let vite find a tag on an untagged deploy
export BUILD_SHA="$BUILD_SHA${TREE_DIRTY:+-dirty}"

# netlify-cli@17 crashes on Node >= 25 (a dependency uses the removed SlowBuffer); 27 runs on Node 26.
NETLIFY=(npx -y netlify-cli@27)
KEY_FILE="$HOME/.incidentlab-admin-key"
TOKEN_FILE="$HOME/.netlify-token"

if [[ -z "${NETLIFY_AUTH_TOKEN:-}" ]]; then
  if [[ -r "$TOKEN_FILE" ]]; then
    NETLIFY_AUTH_TOKEN="$(tr -d '[:space:]' <"$TOKEN_FILE")"
  fi
fi
if [[ -z "${NETLIFY_AUTH_TOKEN:-}" ]]; then
  echo "[deploy] ERROR: set NETLIFY_AUTH_TOKEN or put a token in $TOKEN_FILE" >&2
  exit 1
fi
export NETLIFY_AUTH_TOKEN

if [[ ! -f "$ROOT/.netlify/state.json" ]]; then
  echo "[deploy] ERROR: repo is not linked to a Netlify site (.netlify/state.json missing). Run: ${NETLIFY[*]} link" >&2
  exit 1
fi

# Fail fast, before building or backing up, if the CLI itself can't start.
if ! cli_version="$("${NETLIFY[@]}" --version 2>&1)"; then
  echo "[deploy] ERROR: the Netlify CLI does not start (${NETLIFY[*]}):" >&2
  printf '%s\n' "$cli_version" | tail -n 5 >&2
  exit 1
fi
echo "[deploy] using $(printf '%s\n' "$cli_version" | grep -m1 '^netlify-cli/' || printf '%s\n' "$cli_version" | tail -n1)"

echo "[deploy] building (scripts/build-all.sh)"
# The Edge Function's npm imports resolve from the repo root's node_modules (see netlify.toml).
(cd "$ROOT" && npm ci --no-audit --no-fund --silent)
"$ROOT/scripts/build-all.sh"

[[ -f "$ROOT/site/server/generated/secrets.json" ]] || { echo "[deploy] ERROR: site/server/generated/secrets.json missing" >&2; exit 1; }

# --- 1. answer-key drift ---
DEPLOYED_FP="$HOME/.incidentlab-deployed-fingerprints.json"
NEW_FP="$ROOT/build/truth/fingerprints.json"
if [[ -f "$DEPLOYED_FP" ]]; then
  changed="$(python3 -c '
import json,sys
old=json.load(open(sys.argv[1])); new=json.load(open(sys.argv[2]))
print(" ".join(sorted(c for c in old if c in new and old[c]!=new[c])))' "$DEPLOYED_FP" "$NEW_FP")"
  if [[ -n "$changed" && "$ACCEPT_ANSWER_CHANGES" -ne 1 ]]; then
    echo "[deploy] REFUSING: answers/points changed for released case(s): $changed" >&2
    echo "[deploy] Players mid-case would be scored against a different key. Reset those cases first, or re-run with --accept-answer-changes." >&2
    exit 1
  fi
  [[ -n "$changed" ]] && echo "[deploy] answer keys changed for: $changed (accepted)"
fi

# --- 2. backup production data before touching anything ---
echo "[deploy] backing up production data"
node --experimental-strip-types "$ROOT/scripts/data.ts" backup --reason "pre-deploy-$DEPLOY_NAME" || { echo "[deploy] ERROR: backup failed; not deploying" >&2; exit 1; }
[[ -d "$ROOT/site/netlify/functions" ]] || { echo "[deploy] ERROR: site/netlify/functions missing" >&2; exit 1; }

# --- ADMIN_KEY: ensure it exists on the site (never echo it) ---
echo "[deploy] checking ADMIN_KEY on the Netlify site"
# Fail closed: a CLI error must never look like "no key". Treating a crash as unset would mint a new key and
# silently lock the instructor out of the live admin dashboard.
if ! existing="$("${NETLIFY[@]}" env:get ADMIN_KEY --context production 2>"$ROOT/.netlify/env-get.err")"; then
  echo "[deploy] ERROR: could not read ADMIN_KEY from the site; not deploying (and not touching the key):" >&2
  tail -n 5 "$ROOT/.netlify/env-get.err" >&2
  rm -f "$ROOT/.netlify/env-get.err"
  exit 1
fi
rm -f "$ROOT/.netlify/env-get.err"
if [[ -z "$existing" || "$existing" == *"No value"* || "$existing" == *"not set"* || "$existing" == *"not found"* ]]; then
  if [[ "${CI:-}" == "true" ]]; then
    # A key minted on a CI runner would be lost with the runner and lock the owner out of the admin console.
    echo "[deploy] ERROR: ADMIN_KEY is not set on the Netlify site; set it once (docs/RELEASING.md), then re-run" >&2
    exit 1
  fi
  echo "[deploy] ADMIN_KEY not set; generating a new one"
  new_key="$(openssl rand -hex 24)"
  "${NETLIFY[@]}" env:set ADMIN_KEY "$new_key" --context production >/dev/null
  umask 077
  printf '%s\n' "$new_key" >"$KEY_FILE"
  chmod 600 "$KEY_FILE"
  unset new_key
  echo "[deploy] ADMIN_KEY set on the site (production). A copy is saved in $KEY_FILE (chmod 600)."
else
  if [[ -f "$KEY_FILE" ]]; then
    echo "[deploy] ADMIN_KEY already set on the site. Local copy: $KEY_FILE"
  else
    echo "[deploy] ADMIN_KEY already set on the site (no local copy at $KEY_FILE; read it with: netlify env:get ADMIN_KEY)"
  fi
fi
unset existing

BUILD_STAMP="$(sed -nE 's/.*<meta name="build" content="([^"]+)".*/\1/p' "$ROOT/site/dist/index.html" | head -n1)"
if [[ -n "$TAG" && "$BUILD_STAMP" != "$TAG ("* ]]; then
  echo "[deploy] ERROR: the build stamp '${BUILD_STAMP:-none}' does not name $TAG; not deploying" >&2
  exit 1
fi

# GET /api/version and the admin overview read these (server/release.ts). A function's environment is fixed when it
# is deployed, so they must be set before the deploy; each deploy (and each rollback) carries its own. Informational:
# a failure here warns and the deploy goes on.
DEPLOYED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
for pair in "INCIDENTLAB_BUILD=${BUILD_STAMP:-$DEPLOY_NAME}" "INCIDENTLAB_DEPLOYED_AT=$DEPLOYED_AT"; do
  if ! "${NETLIFY[@]}" env:set "${pair%%=*}" "${pair#*=}" --context production >/dev/null; then
    echo "[deploy] WARNING: could not set ${pair%%=*} on the site; /api/version will show an older build" >&2
  fi
done

echo "[deploy] deploying site/dist + site/netlify/functions (build ${BUILD_STAMP:-unknown})"
"${NETLIFY[@]}" deploy --prod --no-build --dir=site/dist --functions=site/netlify/functions
echo "[deploy] live build: ${BUILD_STAMP:-unknown} (check: curl -s <site>/ | grep 'name=\"build\"')"
cp "$NEW_FP" "$DEPLOYED_FP"
printf '%s %s%s\n' "$DEPLOY_NAME" "$DEPLOYED_AT" "$([[ -n "$TAG" ]] || echo " --allow-untagged")" >>"$DEPLOY_LOG"
echo "[deploy] recorded in $DEPLOY_LOG: $(tail -n1 "$DEPLOY_LOG")"

# --- 3. data migrations ---
set +e
node --experimental-strip-types "$ROOT/scripts/data.ts" migrate --check
migrate_status=$?
set -e
if [[ "$migrate_status" -eq 3 ]]; then
  if [[ "$RUN_MIGRATIONS" -eq 1 ]]; then
    node --experimental-strip-types "$ROOT/scripts/data.ts" migrate --apply
  else
    echo "[deploy] NOTE: data migrations are pending. Review with: node --experimental-strip-types scripts/data.ts migrate"
    echo "[deploy]       then apply with: ./scripts/deploy.sh --migrate  (or: scripts/data.ts migrate --apply)"
  fi
elif [[ "$migrate_status" -ne 0 ]]; then
  echo "[deploy] WARNING: couldn't check data migrations (exit $migrate_status); the deploy itself succeeded" >&2
fi
echo "[deploy] done. Admin dashboard: <site-url>/#/admin (key in $KEY_FILE)"
if [[ -n "$TAG" ]]; then
  echo "[deploy] smoke test: node tests/smoke-api.mjs <site-url> $KEY_FILE <today's case> --expect-version $TAG"
fi
