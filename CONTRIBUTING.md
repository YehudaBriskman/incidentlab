# Contributing to IncidentLab

Thanks for helping. This file covers setup, the conventions every change follows, how to add a case and where
the tests live. [`CLAUDE.md`](CLAUDE.md) has the full command list and architecture; [`docs/README.md`](docs/README.md)
lists every doc and marks the ones with spoilers.

## Setup

Requirements: Python 3.10+, git, zip and Node 24.

```bash
./scripts/build-all.sh                 # generators -> answer keys -> packages -> solvers -> command check ->
                                       # site build -> token, brand, contrast and leak checks -> server tests
cd site && npm run dev                 # Vite dev server (the API needs the local server below)

node --experimental-strip-types tests/local-server.ts 8888   # built site + real API, in-memory store
node tests/seed-demo.mjs http://localhost:8888               # demo players, a class, an event night
```

The local server uploads and publishes every `build/packages/*.case.zip` at startup. Sign in as `admin` with
`local-admin-key-0123456789`; every demo player's password is `demo-password-1`.

`build/` and `site/server/generated/secrets.json` are git-ignored build outputs. In a fresh git worktree, copy them
from the main checkout instead of rebuilding.

## Repo layout

```
site/                 the web app (Vite, framework-free TypeScript) and the server
  src/                views, components, the Evidence Explorer, i18n (EN + HE), brand/mark.ts
  server/             the API: Controller -> Service -> Repository over a small KvStore
  netlify/            the Function (/api/*) and the Edge Function (evidence)
generator/            stdlib-Python generators that build each case's evidence deterministically
  cases/<id>/build.py one per case (docs/CASE_CONTRACT.md); 3am-outage uses generator/*.py
content-sealed/       SPOILERS: the debriefs, sealed into the case package
solutions/            SPOILERS: evidence-only solvers, one per case
scripts/              the build pipeline, checks, release, deploy and data tools
tests/                local server, demo seed, API smoke test, load tests, e2e/ (Playwright)
docs/                 see docs/README.md
```

## Conventions

- **Branches:** one per change, off `main`, merged straight back into `main` (there is no `dev`). Name it
  `<author>/<Type>/<topic>`, with the type of the change: `Feat`, `Fix`, `Refactor`, `Docs`, `Chore`, `Test`,
  `Perf` or `Style` (for example `Claude-Bot/Fix/bidi-explorer-filter-test`).
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/) subjects (`feat(explorer): …`,
  `fix(class): …`), in the imperative, with a body that says *why*. Reference the issue (`#123`).
- **Pull requests:** CI (`build-all.sh` and the e2e suite) must pass. Say what you tested and what you didn't.
- **No spoilers.** Answers, hint texts and runnable commands never appear in public content, the site bundle,
  marketing copy, screenshots, issues or PR descriptions. Answers live only in generator truth and the server's
  published case versions; the case JSON carries a free `syntax` with `<placeholders>`, and the runnable
  `command` is paid. `scripts/check-bundle.mjs` fails the build if any of it reaches `site/dist`.
- **English and Hebrew, always.** Every user-facing string goes through `defineStrings` in
  `site/src/i18n/strings-*.ts`, with its Hebrew twin in `site/src/i18n/he/`. Hebrew is right to left and gets equal
  care: logical CSS properties, and LTR islands for logs, commands and paths. Hebrew addresses the player in the
  neutral plural (docs/BRAND.md, Voice).
- **No `innerHTML`.** Build DOM with `h()` and SVG with `svgEl()` from `site/src/lib/dom.ts`.
- **Tokens only.** Colours, spacing, radii and type come from the tokens in [`DESIGN.md`](DESIGN.md);
  `scripts/check-tokens.mjs` and `scripts/check-contrast.mts` enforce them. Dialogs, menus, toasts and banners come
  from `site/src/lib/overlay.ts`.
- **No `any`** in TypeScript; `npm run typecheck` must pass.
- **Players install nothing.** Toolbox commands, hints and solvers use stock tools only (no `jq`, `git`, `python`)
  and Windows PowerShell 5.1 built-ins. `scripts/check_commands.py` runs every one of them.
- **Production data** is sacred: additive record changes with zod defaults, numbered idempotent migrations,
  soft deletes. Read [`docs/DATA.md`](docs/DATA.md) before touching anything stored.
- **Brand assets** come from `site/src/brand/mark.ts`. Change the source and run
  `node --experimental-strip-types scripts/brand-assets.mts` (add `--png` for the icons and social images); never
  hand-edit a generated copy.

## Adding a case

Follow [`docs/CASE_CONTRACT.md`](docs/CASE_CONTRACT.md). A case owns only its own files:

| File | What |
|---|---|
| `docs/cases/<id>.md` | the bible: the true story, timeline and answers (spoilers) |
| `generator/cases/<id>/build.py` | writes `build/evidence/<id>/` and `build/truth/<id>.answers.json`, deterministically |
| `site/src/content/cases/<id>.json`, `<id>.he.json` | the public content: briefing, questions, syntax, no answers |
| `content-sealed/<id>.debrief.md`, `<id>.debrief.he.md` | the debriefs, sealed in the package |
| `solutions/<id>/solve.sh` | derives every answer from the evidence alone, with stock tools |

The pipeline discovers the case on its own; no edits to `make_flags.py`, `package.sh` or `build-all.sh`. Run
`./scripts/build-all.sh`, solve the case yourself end to end on the local server, and add a player primer to
`docs/primers/` if it helps. A case reaches a site only when its package is uploaded and published
([`docs/RELEASING.md`](docs/RELEASING.md)).

## How answer checking works

Answers never reach the browser. `scripts/make_flags.py` normalises each answer (trim, lowercase, collapse
whitespace), `scripts/make_package.py` seals it into the case package, and publishing the package stores it in
Netlify Blobs. The browser POSTs a guess to `/api/*`; the function normalises it the same way and compares it with
the published version's answer. Hints, reveals and the debrief are served the same way, after charging for them.

## Tests

| What | Where | Run |
|---|---|---|
| Server (API, accounts, gameplay, classes, admin) | `site/server/test/*.test.ts` | `cd site && npm run test:server` |
| Client (Explorer core, components, overlay rules) | `site/src/**/*.test.ts` | `cd site && npm run test:client` |
| Solvers, one per case | `solutions/` | `bash solutions/<id>/solve.sh` |
| Every toolbox command with stock tools | `scripts/check_commands.py` | `python3 scripts/check_commands.py [case-id]` |
| End to end (Playwright) | `tests/e2e/*.spec.ts` | see below |
| API smoke test against any deployment | `tests/smoke-api.mjs` | `node tests/smoke-api.mjs <url> <key-file> <case-id>` |
| Release and deploy gates | `tests/release-test.sh` | `bash tests/release-test.sh` |

`./scripts/build-all.sh` runs all but the e2e suite. For e2e, start a local server and point Playwright at it:

```bash
cd tests/e2e && npm ci
CHROMIUM_PATH=/usr/bin/chromium E2E_BASE_URL=http://localhost:8888 \
  ADMIN_KEY=local-admin-key-0123456789 npx playwright test [spec.ts] [-g "name"]
```

Some specs change the server's schedule and accounts, so never point them at production. Nothing that depends on
layout is tested in jsdom: check it with Playwright and a screenshot.

## Screenshots

The README's screenshots come from `node scripts/readme-screenshots.mjs`, which starts a local server, seeds demo
data and shoots only stage-1 and public pages. Rerun it after a visible UI change and look at every shot before
committing.
