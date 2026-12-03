# Production data: rules and runbook

IncidentLab's state lives in Netlify Blobs. Treat it as production data: no code change, deploy or admin
click may lose it. This document is the contract for anyone changing stored records.

## Where the data is

| Store | What | Notes |
|---|---|---|
| `incidentlab-v2` | Live data: `account:`, `username:`, `session:`, `progress:<case>:<account>`, `score:<account>`, `globalboard:<account>`, `class:`, `classcode:`, `classmember:`, `memberof:` (#179), `eventprogress:` (#253), `resetrequest:` (#254), `authorrequest:` (#234), `notice:` (#233), `config:*` (schedule, settings, event, migrations ledger, `config:usage` #235), `firstblood:`, `audit:`, `trash:`, `legacy:`, `ratelimit:`, `case:`, `evidence:` (binary), `upload:` | Never rename. A new name means an empty store. That's how round-1 players were orphaned. |
| `incidentlab-backups` | `daily/<YYYY-MM-DD>.json` snapshots, 30 days | Written by the scheduled function `backup-daily` |
| `incidentlab-players` | Round-1 anonymous players (pre-accounts) | Read-only. Migration 002 copies it to `legacy:<id>` |
| `~/.incidentlab-backups/` (your machine) | Pre-deploy, pre-migrate, pre-restore and manual snapshots | Mode 600, never in the repo |

`session:`, `ratelimit:` and `upload:` keys are ephemeral and never backed up or restored. `evidence:` keys
are binary and are left out of the JSON snapshots too (see below).

## Where each kind of data belongs (placement policy, #143)

The rule: **private or changing data → Netlify Blobs; public, versioned and large → GitHub.** The site repo
is public, so anything placed on GitHub is public too.

| Data | Home | Why |
|---|---|---|
| Accounts, sessions, progress, scores, first bloods, audit, schedule, event, settings | Netlify Blobs (`incidentlab-v2`) | private, changes constantly |
| Answer keys, paid hints and commands, sealed debriefs, case content | Netlify Blobs (`case:`; the only source since #68) | secret, versioned together with its answers |
| Evidence files and zips | Netlify Blobs chunks (`evidence:`), served by the Edge Function `/evidence/db/*` and cached at the CDN (#141) | 88 MB in total today (largest file 40 MB) |
| Lab images (lab mode, #146) | GHCR under the `incidentslab` org | public images cost nothing and have no pull-rate limit. Docker Hub limits pulls per IP, which a class behind one NAT would hit. |
| Lab material (Dockerfiles, devcontainers, lab docs) | `incidentslab/lab-*` repos | public, contains no answers |
| Evidence on GitHub Pages or Releases | **deferred** (#145) | move only when a trigger below fires |

Every evidence URL comes from one place: `evidenceLocation()` in `site/server/services/evidenceStream.ts` (the
content API hands it to `site/src/content/evidence.ts`). Moving evidence to another host is a server change.
It also needs a CSP `connect-src` entry and CORS from the new host: Pages sends CORS headers, Releases don't,
so Releases suit zip downloads only.

**Never publish** anything built from `build/truth/`, `build/packages/`, `site/server/generated/secrets.json`,
`solutions/` or `content-sealed/`. Images and releases are built only from the public evidence zip, in a clean
build context (lab mode adds a gate that compares an image's `/case` with the zip, file by file and sha256 by
sha256).

## Capacity budget (zero-cost hosting)

The account is on Netlify's **legacy Free plan** (verified 2026-11-26). **Never accept the switch to
credit-based pricing**: it charges credits per production deploy and per GB, and it can't be undone.

| Monthly allowance | Limit | Main users |
|---|---|---|
| Bandwidth | 100 GB | the app, evidence downloads |
| Function calls (`/api`) | 125,000 | every uncached API request |
| Function runtime | 100 GB-hours | the same requests |
| Edge function calls | 1,000,000 | evidence requests the CDN hasn't cached yet |
| Build minutes | 300 | unused: builds are local and deploys use the CLI |

- **Function calls are the binding limit.** Every open tab polls `/api/event`, and an open leaderboard polls
  `/api/leaderboard` too. A CDN-cached URL costs at most one call per cache window however many tabs poll it,
  so the cost of a poll is `min(poll rate, 1 / window)` per distinct URL, not per tab.
  - **Before #140:** a 2-hour class of 30 players cost about 11,000 calls (about 10 classes a month), and a
    forgotten tab about 2,900 a day.
  - **#140:** `/api/event`, `/api/today` and `/api/leaderboard` became CDN-cached (`docs/API.md`), and the event
    poll pauses in hidden tabs and slows to 2 minutes when no event is live. Hidden tabs cost 0. Visible idle tabs
    did not: with a 10 s event window every 2-minute poll was a miss (**about 720 calls a day** for one forgotten
    tab), and a visible leaderboard or projector polled every 10 s forever (**about 8,640 a day**, the whole
    monthly allowance in about two weeks).
  - **Since #242 and #243:**
    - `/api/event` keeps 10 s (+ 20 s stale) only while the event runs or starts or ends within 15 minutes;
      otherwise 300 s + 600 s stale (admin edits purge it at once). An idle site's event polls cost one call per
      about 6 minutes (the first 2-minute poll after the 300 s window), **about 240 a day** for all tabs together;
    - the leaderboard polls every 10 s only while the event it follows is live (the site event, or the class
      event on a class board and its projector), every 60 s otherwise, and stops after 15 minutes without
      pointer or key input until the viewer presses Resume (a projector during a live event keeps polling). A
      forgotten board costs about **15 calls** before it pauses, instead of 8,640 a day;
    - the catalog and case content are durable at the CDN for 1 h + 1 day stale, tagged and purged on publish,
      so they cost about one call per URL per hour of traffic (11 URLs today: the catalog plus five cases in
      two languages), instead of one per edge miss on every page load.
  - **Keep it that way:**
    - any new polled endpoint must be public and use `publicJson`, or stay off a timer;
    - a poll stops when nobody is looking: hidden tabs, and idle visible ones;
    - personalised routes stay `no-store`.
- **A class event night (#181)**: 60 players for 2 hours, a projector and every player polling the class board
  (`/api/classboard/<token>`) every 10 s.
  - Uncached, the board alone would cost 61 clients × 6 polls a minute × 120 minutes = **43,920 calls**: a third
    of the month in one night.
  - CDN-cached (`publicJson`, 10 s plus 20 s stale-while-revalidate, durable), it costs at most one call per
    10 s window per distinct URL: 7,200 s / 10 s = **720 calls** for the overall board, and 720 more for each
    `?caseId=` variant in use. Budget **1,440** for two URLs.
  - The rest of the night: `/api/event` polling (CDN-cached) about **720** while a site event runs, but a class
    night is the class's own event, so the site event is usually quiet: 300 s windows, about **30** (#242);
    gameplay (`no-store`: sign-in, the case page, setup, about 12 answers, a few hints and command reveals,
    reloads) about 30 calls a player, so **1,800**; a class admin's live-progress view (`no-store`) polled every
    15 s, **480**. Catalog and content loads are CDN hits since #243 (a handful of calls a night).
  - **Total about 3,750 calls a night** (about 4,500 when a site event runs too), so the 125,000 allowance covers
    roughly **30 class nights a month** with room for daily play. Solves never purge the board (a purge per answer would add a call per solve); class edits
    do, and they are rare.
  - Storage reads per uncached board call: one `classmember:` listing plus up to 60 member, 60 account and 60
    `score:` reads (181). While the class has an event window, one more listing of
    `eventprogress:<classId>:<eventKey>:` and one read per event-run record (#253: at most one per member and
    assigned case played tonight).
  - **Event runs (#253)** add no polling and no call: the run rides on the play requests a player makes anyway
    (`run` in the body or `?run=`), and the case page decides whether to offer it from the class lookup it already
    makes once per page load (`GET /api/classes` with each class's glance, cached 10 minutes). Each event-run play
    request costs two more small reads (the class and the membership), not a call. A player who switches runs
    reloads the case once (one `GET .../progress`). Blobs operations are not one of the allowances above; they cost function runtime
    (milliseconds each), not calls.
- **Private cases (#184)** add no polling, and no call for most visits. `GET /api/session` (already called once
  per page load) carries a `privateCases` hint from the in-memory case list: no storage read when there are no
  private cases, at most one `memberof:` listing otherwise. Only when it is true does the browser call
  `GET /api/me/cases` (`no-store`), once per page load or sign-in. Private content is `no-store` too: a call per
  case open, for the few players who can see one. Public content stays CDN-cached.
- **Targeted announcements (#228)** add no call. An announcement for everyone or guests stays on the CDN-cached
  `/api/event`; one for signed-in players or a class is left off it and rides on `GET /api/session`, which the
  browser already makes once per page load. That costs the session call one `config:event` read, plus one class and
  one membership read when the audience is a class. A class's own note scoped to a case shows on that case's pages
  from the class lookup the case page already makes (`GET /api/classes`, shared and cached 10 minutes). Edits to a
  targeted announcement reach a player on their next page load (the event poll still updates the public ones).
- **In-app notices (#233)** add no polling and no call on a page load: the inbox rides on `GET /api/session`. An
  account whose `noticesAt` is null or older than 60 days costs no storage operation; otherwise one
  `notice:<accountId>:` listing plus one read per live notice (at most 20). A sign-in makes one more session call to
  fetch the new account's inbox (sign-ins are rare). "Mark all read" is one `POST` and one account write. Writing a
  notice (a join decided, a review, an author-access decision, an approved reset) costs one record, one account
  write (`noticesAt`) and one listing to keep the cap, on a request that was being made anyway.
  Both ride in the kept session copy (#245): a navigation within the minute shows the copy, a reload asks again, and
  "Mark all read" updates the copy so the badge doesn't come back. A session answer that brings a join decision the
  copy didn't have also drops my classes' copy, so the page never contradicts the notice: that costs one
  `GET /api/classes` on that load, once per decision.
- **Signed-in navigation (#245).** Session, My stats and my classes are `no-store`, so every ask is a call. They
  are now kept in a per-tab `sessionStorage` copy (`site/src/lib/snapshot-cache.ts`): keyed by account and by a
  session epoch that any sign-in or sign-out bumps (in `localStorage`, so every tab sees it), used as is for 60 s,
  shown for up to 10 minutes while one call revalidates, and dropped by any play write, class write or board opt-in
  from the tab. My stats reads each class board with the token from the classes glance instead of one
  `GET /api/classes/:id` per class. Measured on the local stack (`tests/e2e/function-calls.spec.ts`), a player in
  two classes, function calls only (CDN-cacheable calls left out):

  | Route | First load, before → after | Arriving by navigation, before → after |
  |---|---:|---:|
  | `#/home`, `#/cases` | 3 → 3 (session, stats, classes) | 1 → 0 |
  | `#/me` | 5 → 3 | 4 → 0 (was stats, classes and a detail per class) |
  | `#/leaderboard` | 1 → 1 | 0 → 0 |
  | `#/classes`, `#/settings` | 2 → 2 | 1 → 0 |
  | `#/class/<id>` | 2 → 2 | 1 → 1 (its own detail) |
  | `#/case/<id>` (one page since #299: question, Explorer and Commands tabs) | 3 → 3 (session, progress, classes) | 1 → 1 (its progress; classes from the shared copy, as before) |
  | Back to the app within a minute (back, or a link back from a static page) | 3 → 0 | |
  | Reload (asks for fresh data: an owner may have changed the role, a class admin approved) | 3 → 3 | |

  The sequence load home → cases → me → leaderboard → classes → class → settings → home → me → home cost **17
  calls before and 4 after**. After a solve, or after opening a case the stats copy shows as not started, the next
  home or My stats view asks once for stats (the copy was dropped). Budget: a class-night player who goes back to home or My stats about eight times cost
  about 12 such calls, now about 4 (one per solve that changed the stats), so a night of 60 saves about 500 calls,
  and a month of the 30 nights above about 15,000 (12% of the allowance). Daily play saves about 13 calls per
  session like the sequence above.
  - **Own fresh score.** The boards stay CDN-cached and unpurged by solves; the tab adds the points its own
    writes just earned to the player's row ("updating…") until a board answer generated after the solve arrives
    (`site/src/lib/own-score.ts`). No call.
- **Scale check (#185).** `tests/load/seed-scale.ts` fills an in-memory store with a public-site-sized data set:
  2,000 accounts (200 guests, 563 opted in to the global board), 20 cases with 9,369 progress records and a
  `score:` summary per account, and 100 classes of 10 to 60 members (3,490 memberships). `tests/load/scale-check.ts`
  then calls the app directly, as a CDN miss would, and counts the store operations per call:

  | Call | Who, how often | Store gets | Listings | Time (in-memory) |
  |---|---|---:|---:|---:|
  | `GET /api/leaderboard` | public, CDN-cached 10 s | 1,129 | 1 | 42 ms |
  | `GET /api/leaderboard?caseId=` (same instance, within 10 s) | public, CDN-cached | 1 | 0 | 2 ms |
  | `GET /api/classboard/<token>` (a full class of 60) | public, CDN-cached 10 s per URL | 181 | 1 | 9 ms |
  | `GET /api/me/stats` (first call on an instance) | player, `no-store`, per home or stats view | 1,152 | 1 | 26 ms |
  | `GET /api/me/stats` (same instance, within 10 s) | player, `no-store` | 24 | 0 | 3 ms |
  | `GET /api/classes` (member of 4 classes) | player, `no-store`, Classes page | 14 | 1 | 3 ms |
  | `GET /api/admin/users?limit=50` | owner, `no-store`, on demand | 4,477 | 2 | 113 ms |
  | `GET /api/admin/users?q=` (same instance, within 2 s) | owner, on demand | 351 | 1 | 22 ms |
  | `GET /api/admin/accounts` (what the console polled every 5 s before #185) | scripts only now | 11,370 | 2 | 388 ms |
  | `GET /api/admin/classes` | owner, `no-store`, on demand | 200 | 101 | 56 ms |
  | `GET /api/admin/progress?caseId=` (650 players on the case) | owner, Live polls it every 5 s | 1,300 | 1 | 21 ms |

  Reads are the measure, not time: the in-memory store answers in microseconds, while each Blobs read is a
  request inside the function's runtime (tens of milliseconds, 10 at a time), so 1,000 reads is about 2 s of a
  call. What #185 changed:
  - the console no longer polls the users list. Before, an open console tab cost one function call and 11,370
    reads every 5 s (about 720 calls an hour, whatever section was on screen). Now only Live and the site
    announcement poll; Users, Classes, Stats and Audit load when opened, searched or refreshed. The users list
    reads accounts and summaries (2 s cache) and only the shown page's progress;
  - Live's progress reads only the accounts on the case (was every account on every 5 s poll);
  - the opted-in players behind the leaderboard and every player's rank are shared for 10 s per instance
    (`BoardCache`), cleared by any write on that instance that changes the board. A warm instance answers
    `/api/me/stats` in 24 reads instead of 1,152, and the leaderboard's `?caseId=` variants share one read. The
    first call on a cold instance still reads the opted-in set: it grows with opt-ins, not with all accounts.
  `site/server/test/scale.test.ts` runs the check in CI with a read budget per call (`READ_BUDGET` in
  `tests/load/scale-check.ts`), so a change that brings back a full scan on one of these paths fails the build.
  Print the table with `node --experimental-strip-types tests/load/scale-check.ts`.
- **The owner overview (#235)** costs one call when opened or refreshed (`no-store`, never polled). It reads every
  `account:` and `class:` record and the case metas, plus the request queues: no `progress:` or `score:` record.
  Its function-call tile reads the Netlify API at most once an hour, only when `NETLIFY_USAGE_TOKEN` is set.
- **Check monthly:** `node --experimental-strip-types scripts/data.ts usage`. It prints bandwidth with a 70%
  warning. The API doesn't report function counts on this plan, so check those in the Netlify UI (Team → Usage).
- **Triggers to move public evidence to GitHub (#145):** Netlify bandwidth over about 50 GB a month, or total
  evidence over about 500 MB.

### DB-stored cases (`case:`, `evidence:` and `upload:`, since #64 and #66)

Written through `CaseRepository` / `EvidenceChunkRepository` (`site/server/repositories/case-repository.ts`)
with the schemas in `site/shared/case-records.ts`. Every read is validated; a corrupt record is logged and
treated as missing, never thrown. The author upload routes (#66, `docs/API.md`) write them.

**Since #68 these records are the only source of case content.** The five original cases were uploaded to
production as v1 with `scripts/data.ts upload --publish` (each answer fingerprint equal to the old bundled key),
and the site and the function no longer carry any case: released case ids and answer keys come from the published
versions, and the browser reads content and evidence only through the content API. So:
- a deploy never changes a case; a new case or a content fix is a new package version, uploaded and published;
- trashing a published case takes it off the site and out of play at once (nothing falls back to a bundle);
- a restore of a JSON snapshot restores `case:` records but not `evidence:` chunks, so re-upload the packages of
  any case whose chunks are gone (uploads skip chunks that are already stored);
- local and CI stores are filled the same way: `tests/local-server.ts` uploads every `build/packages/*.case.zip`
  through the upload API at startup.

| Key | Holds | Notes |
|---|---|---|
| `case:<id>:meta` | `CaseMeta` | One per case, written with `setIfMatch` (concurrent finalizes and publishes cannot overwrite each other). Fields below. |
| `case:<id>:v<n>:content:<lang>` | `CaseContent` | Public content per language (`en`, `he`); no hint texts or runnable commands. |
| `case:<id>:v<n>:sealed` | `CaseSealed` | Server-only: answers, hint texts, commands, debriefs, scoring. |
| `case:<id>:v<n>:evidence-index` | `EvidenceEntry[]` | Every evidence file: path, size, sha256, chunk count. |
| `case:<id>:v<n>:evidence-zip` | `EvidenceEntry` | The prebuilt evidence zip. |
| `evidence:<sha256>:<chunk#>` | raw bytes | 4 MiB chunks (`EVIDENCE_CHUNK_BYTES`), the last one shorter. Content-addressed: identical files share chunks across cases and versions. Binary, through `ByteStore` (`site/server/repositories/ByteStore.ts`), not `KvStore`. |

| `upload:<uploadId>` | `UploadRecord` | An upload in progress (`site/server/repositories/upload-repository.ts`): owner, manifest, evidence zip, `expiresAt` (24 h), and after finalize the draft version and diff. |
| `upload:<uploadId>:verified:<sha256>` | `{at}` | This file's stored chunks hashed to its sha256 during this upload. |
| `upload:<uploadId>:part:<name>` | raw bytes | One named part (content JSON, sealed parts, debriefs), at most 1 MiB. Deleted after finalize. |

**`CaseMeta` fields** (schemaVersion 2 since #66; draft and published are separate):
- `publishedVersion` (number or null): the version public routes and the evidence Edge Function serve,
  only while `status` is `published`; null until the first publish.
- `latestVersion`: the highest stored version, drafts included. An upload's finalize writes `latestVersion + 1`
  as a draft; publishing sets `publishedVersion`; a rollback publishes an older one.
- `status`: `draft` (nothing published yet), `published`, or `trashed` (soft-deleted; restore puts back the
  previous status).
- `versions`: every stored version with its `langs`, `title`, `difficulty`, `tags`, `answerFingerprint`,
  `contentSha`, `createdBy`, `createdAt`, `evidenceFiles` and `evidenceBytes`.
- `createdBy`: the case owner, the account id of the author who first uploaded the id, or `admin`. Authors
  may only manage their own cases. `createdAt`, `updatedAt`.
- `version`, `langs`, `title`, `difficulty`, `tags`, `answerFingerprint`, `contentSha` describe
  `publishedVersion` (or `latestVersion` while nothing is published). They are kept so the #64 readers keep
  working.

Private cases and owner review (#184), all additive with zod defaults:
- `visibility` (`public` or `private`, default `public`): who may see the live version (`docs/API.md`, DB-stored
  case content). **No migration:** a meta stored before #184 has no `visibility`, so it parses as `public`, which
  is exactly what every case published until then was. Authors' drafts stored before #184 parse as public too,
  but they are not live, and an author's publish of a case that was never published makes it private. New author
  uploads store `private` from the start.
- `review` (`none`, `submitted`, `approved` or `rejected`, default `none`), `reviewNote` and `reviewAt` (default
  null): the owner's review.
- `classIds` (default `[]`, at most 20): classes whose active members may play the case while it is private.
- `pendingVersion` (default null): an author's new version of a public case, waiting for re-review, while the
  public `publishedVersion` stays live. Must be a stored version.
- `evidenceKey` (default null; 32 hex characters): the private evidence URL segment, set at the first private
  publish. Server-only: it is in no public response and not in `GET /api/author/cases`.

Metas written by #64 have only `version`: they still parse, as `publishedVersion = version` (null for a
`draft`), `latestVersion = version` and one entry in `versions` (`server/test/case-schema.test.ts`).

Versioned keys are immutable once written: a change is a new version. `evidence:` chunks are **not** in
JSON snapshots (they are binary, and rebuilt from the case package), so a restore never touches them,
even with `--prune`. Neither are `upload:` keys: they expire after 24 hours, and starting an upload sweeps
expired ones.

**Deleting a case** is soft: its meta becomes `trashed` (every public route answers 404), a `trash:` entry
of kind `case` records the status to restore, and nothing else is removed. After the 7 days the trash entry
goes and the case stays trashed. Evidence chunks are never deleted on delete, because cases and versions
share them. `scripts/data.ts gc-evidence` (`EvidenceGcService`, #122) reclaims chunks that no case version
(of any status) and no live upload references, such as chunks from abandoned uploads.

Their input is the **case package** (`build/packages/<id>-v<n>.case.zip`, format in `docs/CASE_CONTRACT.md`).
Packages are build artefacts: `scripts/build-all.sh` writes and validates them under the gitignored `build/`.
They contain the answer keys, so they are never committed, deployed or put under `site/`.

### Score summaries and the opt-in board (`score:`, `globalboard:`, since #175)

| Key | Holds | Notes |
|---|---|---|
| `score:<accountId>` | `ScoreRecord` (`site/server/domain/score.ts`) | `{total, stagesSolved, casesCompleted, firstBloods, lastSolveAt}` plus `cases`: per case, every solved stage with its points and solve time, and the completion bonus with its time. Always derived from the account's progress records. `ScoreService` re-derives a case's part after each solve or reveal, admin reset, account delete and trash restore. It writes with `setIfMatch` and re-reads the progress record after the summary, so retries and races can't double-count. |
| `notice:<accountId>:<isoTs>:<rand>` (#233) | `{schemaVersion, accountId, kind, createdAt, classId, className, caseId, caseTitle, note}` | One in-app notice. Additive prefix. At most 20 per account (the oldest go when a new one is written) and gone 60 days after it was written (weekly hygiene). Read state is not on the record: the account's `noticesReadAt` (additive, default null) marks everything written up to then as read, and `noticesAt` (additive, default null) is the newest notice's time, so the session call skips the listing for an account with none. |
| `globalboard:<accountId>` | `{accountId, since}` | Exists only while the account opts in (`PUT /api/me/board`). The public board lists this prefix and reads only those accounts and their summaries. |

The account's `showOnGlobalBoard` flag is the player's choice. The board also checks that the account is
approved and not a guest, so a rejected or guest account never shows even if a marker is left behind.
Migration 003 backfills `score:` for every account. Accounts that have no summary yet get one when they opt in.

### Accounts (`account:<id>`, `username:<sha256(key)>`)

`AccountRecordSchema` in `site/server/domain/types.ts`. The open-access fields (#172) are additive, with defaults:
- `kind` (`user` or `guest`, default `user`), `showOnGlobalBoard` (default false), `classLimit` (default null).
- `termsAcceptedAt` (#336, default null): when the account was made through a sign-up form (sign-up or a guest's
  upgrade) that says creating it agrees to the Terms of Use (`#/terms`). Null for guests and older accounts.
- `recoveryCodeHash` (#174, default null): the scrypt hash (same format as `passwordHash`) of the account's
  recovery code, normalized (upper case, no spaces or dashes). The plain code is returned once, by sign-up, by
  the first sign-in of an account that has none, by `POST /api/auth/recover` and by
  `POST /api/me/recovery-code`; it is never stored, logged or returned again. Neither hash is in any response.
- `status`: since #173 sign-ups are `approved` at once (`decidedAt` = `createdAt`). `pending` remains for
  accounts from before it (migration 003 approves them); `rejected` blocks sign-in and recovery.
- A recovery bumps `sessionEpoch` (every session ends), clears `mustChangePassword` and replaces the code.
- A password change that clears `mustChangePassword` (after an owner reset, #254) also replaces the recovery code.
- Moderation (#236), additive with defaults: `hiddenFromBoards` (default false: on the boards) and `banReason`
  (default null; set by a ban with a reason, cleared by an unban). A forced rename changes `username` and
  `usernameKey` and moves the `username:` index entry: the new key is claimed with a conditional write first, the
  account saved with one, and only then the old key deleted (a lost race deletes the new claim again).

### Author access requests (`authorrequest:<accountId>`, since #234)

One open request per account (`{schemaVersion, accountId, note, createdAt}`), written by
`POST /api/me/author-request` and deleted when the owner grants or declines it (or when the queue finds the account
gone or already an author). The owner's queue is one key listing plus one read per request. Backed up like
everything else; nothing else reads the prefix.

### Usage cache (`config:usage`, since #235)

The owner overview's last Netlify usage answer (or error), with `fetchedAt`. Read on every overview load; the
Netlify API is asked only when it is older than an hour and `NETLIFY_USAGE_TOKEN` is set. Safe to delete (the next
overview asks again).

### Password reset requests (`resetrequest:<accountId>`, since #254)

`ResetRequestRecordSchema` in `site/server/domain/reset-requests.ts`, one per account, written with `setIfMatch`:
`{schemaVersion, accountId, status (open|done|rejected, default open), createdAt, expiresAt, vouches (default []),
decidedAt (default null)}`. Each vouch is `{classId, byAccountId, at}`: a class admin saying "I know this student".
No password, temporary password or hash is ever in it; approval writes the account (`passwordHash`,
`mustChangePassword: true`, `temporaryPasswordExpiresAt` = now + 48 h, `sessionEpoch` + 1) and marks the request
`done` first, so two approvals can't both reset. `AccountRecord.temporaryPasswordExpiresAt` (additive, default
null) is also set by the console's direct reset and cleared by the password change; sign-in refuses an expired one.
A vouch counts only when the member's `joinedAt` is at least 7 days before it. `expiresAt` is 7 days after the request (a repeat of a live request moves it). The weekly hygiene job deletes
requests past `expiresAt`, whatever their status. Cost: the owner's list and a class's list each start from one
listing of the prefix, which stays small because of the expiry.

### Progress (`progress:<caseId>:<accountId>`)

`ProgressRecordSchema` in `site/server/domain/types.ts`: one record per player and case, written by
`GameService` with `setIfMatch`. Additive fields, with defaults:
- `commandsRevealed` (default `{}`), `completionBonus` (default 0), and per stage `commandsRevealed`,
  `breakdown` and `solvedAnswer` (#133).
- `lastWrongAnswers` (#202, default `{}`): per stage, the last wrong answer, normalized. The same wrong answer
  sent again (a retried request, a double submit) returns the same result and is not counted or rate-limited a
  second time. Server-only: no progress view carries it.

### Event runs (`eventprogress:<classId>:<eventKey>:<caseId>:<accountId>`, since #253)

The same `ProgressRecordSchema` as `progress:`, written by `GameService` through `EventProgressRepository` when a play
route names a live class event run (`docs/API.md`, Classes, "Event runs"). Additive: a new prefix, no migration, and
no other record changes. `eventKey` is the first 16 hex characters of sha256 over the class event's `startsAt` as an
ISO instant (`server/domain/event-run.ts`): stable when the event is renamed or its end or freeze moves; a new
`startsAt` is a new occurrence. Records of earlier occurrences stay stored and are no longer counted. The class
board lists the current occurrence's records, and class Live shows a member's event run in place of their own run
while the event is live (#268). An event run never writes `score:` or `firstblood:`. An account delete and a progress
reset (a case, one player's case, or everything) move the matching event-run records into the same `trash:` entry
(`TrashBundle.eventRuns`, additive, default `[]`); a restore puts back those that no newer record replaced. The
weekly hygiene job deletes event-run records whose run started more than 180 days ago (report field `oldEventRuns`).

### Audit (`audit:<isoTimestamp>:<random>`)

`AuditEntrySchema` in `site/shared/contract.ts`: `{at, action, target, detail, via}` plus `actor` (#185, additive,
default null): `"admin"` for the site owner (key or session) or the acting account's id. Entries written before
#185 parse with `actor: null`. The weekly hygiene job deletes entries older than 90 days.

### Classes (`class:`, `classcode:`, `classmember:`, `memberof:`, since #179)

Schemas in `site/server/domain/classes.ts`, storage in `site/server/repositories/class-repository.ts`. All four
prefixes are new (additive) and every field has a default, so a record from the first release still parses.

| Key | Holds | Notes |
|---|---|---|
| `class:<classId>` | `ClassRecord`: `schemaVersion, id, name, ownerId, createdAt, updatedAt, status (active\|archived), joinMode (code\|approval), memberLimit (60), boardToken, joinCode, schedule {timezone, defaultCaseId, days}, event {name, startsAt, endsAt, freezeAt, announcement}, caseIds ([] = any public case), boardIncludesAdmins (false, #232)` | Edits are read, change, `setIfMatch` (retried 3 times). `ownerId` is an account id, or `admin` for classes the site owner made (Class 1). `joinCode` is kept in plain text because class admins are shown it; it is a shareable invite, not a secret like a password. `boardToken` is `<classId>.<random>`, so the board (#181) needs no token index. |
| `classcode:<sha256(normalized code)>` | `{classId}` | The join-code index, claimed with `onlyIfNew` (a collision picks another code). Rotating writes the new entry, then the class, then deletes the old entry. A join checks that the class's current code hashes to the key, so a stale entry left by a crash opens nothing (and is deleted). |
| `classmember:<classId>:<accountId>` | `{role (member\|admin), status (pending\|active), isOwner, joinedAt, decidedAt}` | **Authoritative.** Permission checks read it; the member cap counts its keys (one listing, at most `memberLimit` keys). Removing a member deletes it. |
| `memberof:<accountId>:<classId>` | `{role, status, isOwner}` | The reverse index: "my classes" and the owned-class count list this prefix, with no scan. |

**Class boards and scoring windows (#180, #181)** add no keys. The class board reads the class, lists
`classmember:<classId>:` (at most `memberLimit` records) and reads each active member's `account:` (username only)
and `score:` summary; the class's first solver per case and question is re-derived from the solve times in those
summaries. Class live progress reads only the active members' `progress:<caseId>:<member>` records. A class's
`schedule`, `event` and `caseIds` decide what counts on its board, never whether anyone may play.

**Keeping the two membership indexes consistent.** There are no transactions, so the order is fixed and every
gap repairs itself:
- writes (join, approve, role change, restore) go forward first, then reverse; deletes (remove, leave, account
  delete) also go forward first, so access ends at once, then reverse;
- a forward row without its reverse (a crash in between) still grants access; the member's next read of the
  class, or a repeated join, rewrites the reverse row;
- a reverse row without its forward row (or one that differs) is dropped or rewritten by `GET /api/classes`;
- caps are enforced by write-then-count: a join or create writes its record, counts, and removes its own record if
  the count is over the limit. The last writer always sees every kept record, so the cap can't be exceeded
  (tested with concurrent joins and creates).

**Deleting a class is archiving it** (the soft delete chosen over the `trash:` pattern). Archiving keeps every
record: the class, its members and its code index. It only stops joins and edits. There is no hard delete and
no 7-day expiry, so a restore (owner or site admin) can't conflict with newer data, and a trash bundle never has
to carry up to 60 memberships. Archived classes don't count toward the owner's limit; restoring one does.

**Guest merges** (#227, sign in with `mergeGuest`) are additive too: no new prefix or field. The guest's
`progress:` records are copied to the account's keys only where they win (`GuestService.guestRecordWins`), with
conditional writes; any account record they replace goes to its own `trash:` entry (kind `progress`) first. The
guest itself then takes the account-delete path below (trash entry `guest guest-<id> merged into <name>`).

**Account deletes** (admin delete and the hygiene job's idle-guest delete, which share the path) read the
account's memberships first, store them in the `trash:` bundle (`memberships`, default `[]`), then remove both
index rows of each. A restore puts them back in both indexes for classes that still exist, keeping any row that
exists again. It ignores the member cap, because the site admin chose to bring the account back. The classes an
account owned stay; their `ownerId` points at the deleted account until the restore, and meanwhile only co-admins
and the site admin can manage them.

**Migration 004 (`004-default-class`).** It turns today's single class into "Class 1" (`class:DefaultClass`,
owned by `admin`):
- the class gets copies of `config:schedule` (without `lockToToday`) and `config:event` (without
  `enforceWindow`);
- its join code is `config:settings.inviteCode` (or a generated code when none is set), with join mode `code`;
- every approved user account becomes an active member, and `memberLimit` is 60 or that count, whichever is
  more.

`config:*` stay as they are. Since #180 they no longer gate play: `config:schedule` is the global case of the day
(the daily card and streaks), `config:event` the site announcement, global event clock and global-board freeze;
`lockToToday` and `enforceWindow` are kept in the records (additive) but unused. `config:settings.inviteCode` is
legacy too (#204): classes replaced the site invite code, sign-up resolves its optional code through `classcode:`
and joins that class, and the owner console no longer edits the setting. A stored code is still accepted at
sign-up (joining no class) and stays readable; nothing deletes it. The fixed id makes the migration
idempotent: a second run changes nothing, and a run that stopped halfway is finished by the next one.

## Weekly hygiene (#177)

Without a sweep, `session:`, `ratelimit:`, `audit:` and guest accounts grow forever. The scheduled function
`hygiene-weekly` (`site/netlify/functions/hygiene-weekly.mts`, `@weekly`) runs one pass of
`AccountHygieneService` (`site/server/services/AccountHygieneService.ts`). `scripts/data.ts gc-accounts` runs the
same pass by hand: a dry run that only reads and reports, then `--apply`, which takes a local backup first.

| What | Rule | How |
|---|---|---|
| Guests (`account:` with `kind: "guest"`) | `lastSeenAt` (or `createdAt`) 30 days ago or more | **Soft delete**, like an admin delete: one `trash:` entry of kind `account` (label `idle guest guest-<id>`) with the account and all its progress, then the records go, with its `score:` summary and any `globalboard:` marker (`ScoreService.remove`, the same path as an admin delete). Restorable from Recently deleted for 7 days; a restore re-derives the summary and doesn't claim a username (guests never hold one). Users are never touched. |
| `session:` | past `expiresAt` | deleted (authenticate() already refuses them) |
| `ratelimit:` | newest hit more than 24 h ago (the longest window, class creates, is 24 h) | deleted |
| `audit:` | key timestamp older than 90 days | deleted; keys that don't start with a timestamp are left alone |
| `trash:` | past the 7-day restore window | deleted (Recently deleted drops them too, but only when someone opens it) |
| `resetrequest:` (#254) | past `expiresAt` (7 days after the request) | deleted, whatever the status |
| `notice:` (#233) | key timestamp 60 days ago or more | deleted (the session call already hides them); a listing only, no reads |

A restored guest still has its old `lastSeenAt`, so the next weekly run trashes it again unless it plays.
Cost: one listing per prefix plus one read per `account:`, `session:` and `ratelimit:` key, once a week. It
never runs on a request path, so it doesn't touch the function-call budget.

## Rules for changing stored records

1. **Additive only.** New fields get a zod `.default(...)`, so every record already stored still parses.
   Records carry `schemaVersion` (`site/server/domain/types.ts`).
2. **Expand, migrate, contract.**
   1. Ship code that reads the old and new shapes.
   2. Run a migration that rewrites records.
   3. Only in a later release, remove the old-shape code.
3. **Migrations** live in `site/server/migrations/index.ts`:
   - numbered (`NNN-name`) and idempotent;
   - conditional writes (`setIfMatch`) so live traffic wins races;
   - never delete or rename keys.
   - Never edit or remove one that ran in production: the `config:migrations` ledger has it.
   - Every migration gets a test with fixture records from older versions (`server/test/data-safety.test.ts`).
4. **Deletes are soft.** Deleting an account or a case and resetting progress all write a `trash:` entry first. It can
   be restored from the admin panel for 7 days (Recently deleted). Restores never overwrite newer data.
5. **Answer keys are data too.** Changing a released case's answers, points or hint costs re-scores players
   mid-case. `deploy.sh` refuses such a deploy unless you reset the case or pass `--accept-answer-changes`, and
   publishing an uploaded version refuses the same change (409 `answer-drift`) unless `acceptAnswerChanges` is set.

## Runbook

All commands run from the repo root and need `~/.netlify-token` (or `NETLIFY_AUTH_TOKEN`) and the linked
site (`.netlify/state.json`). Everything is a dry run unless you pass `--apply`.

```bash
# Snapshot production to ~/.incidentlab-backups/ (read-only on production)
node --experimental-strip-types scripts/data.ts backup

# Daily snapshots kept in the backup store
node --experimental-strip-types scripts/data.ts list-backups

# What would a restore change? (dry run), then do it (takes a pre-restore backup first)
node --experimental-strip-types scripts/data.ts restore ~/.incidentlab-backups/<file>.json
node --experimental-strip-types scripts/data.ts restore daily/2026-11-25.json --apply
#   --prune also deletes keys created after the snapshot (exact rollback). Use with care.

# Evidence chunks no case version or live upload uses (#122): dry run, then apply (pre-gc backup first;
# refuses while an upload is in progress, and stops if any evidence record is unreadable)
node --experimental-strip-types scripts/data.ts gc-evidence
node --experimental-strip-types scripts/data.ts gc-evidence --apply

# Weekly hygiene by hand (#177): idle guests to the trash, expired sessions and rate limits, old audit and
# expired trash. Dry run, then apply (pre-gc-accounts backup first). The scheduled function does this weekly.
node --experimental-strip-types scripts/data.ts gc-accounts
node --experimental-strip-types scripts/data.ts gc-accounts --apply

# Pending migrations: dry run, then apply (takes a pre-migrate backup first)
node --experimental-strip-types scripts/data.ts migrate
node --experimental-strip-types scripts/data.ts migrate --apply
```

`./scripts/deploy.sh` does the safe sequence for you:
0. Refuse unless HEAD is exactly a release tag `vX.Y.Z` on a clean tree (`--allow-untagged` for emergencies,
   recorded); see "Releases and deploys" below.
1. Build, including all tests and solvers.
2. Check for answer-key drift.
3. **Back up production, and abort if the backup fails.** The backup is named after the tag
   (`...-pre-deploy-v1.2.3.json`).
4. Deploy, then append `<tag> <iso time>` to `~/.incidentlab-deploys.log`.
5. Check migrations; apply them only with `--migrate`.

## Releases and deploys (#313)

Production runs released tags only. The full procedure is in [RELEASING.md](RELEASING.md); in short:

```bash
./scripts/release.sh patch|minor|major [--dry-run]   # on a clean main = origin/main with green CI: bump, tag, push, GitHub release
git checkout vX.Y.Z && ./scripts/deploy.sh           # deploy that tag (refuses an untagged or dirty tree)
tail -n 3 ~/.incidentlab-deploys.log                 # what was deployed when; the line above the last is the rollback target
git checkout <previous tag> && ./scripts/deploy.sh   # roll back (code only: see below for data)
```

A rollback deploys older code against the current data. Stored-record changes are additive, so older code still
reads newer records, but a record it rewrites loses the fields it does not know, and a rollback past a data
migration needs the restore below. Restore data only when the bad release wrote bad data or migrated it.

## Recovering from a bad deploy

1. `scripts/data.ts list-backups` and the files in `~/.incidentlab-backups/`: pick the last good snapshot
   (the `pre-deploy-<tag>` one from the bad deploy is ideal).
2. `scripts/data.ts restore <snapshot>` (dry run). Read the add/overwrite list.
3. Redeploy the previous release tag (`git checkout <previous tag> && ./scripts/deploy.sh`), then
   `scripts/data.ts restore <snapshot> --apply`.
4. Add `--prune` only if keys written by the bad version must go.

## Tests

`cd site && npm run test:server` covers:
- migrations: idempotency, dry runs, the legacy import;
- the backup → wipe → restore round trip (with and without prune);
- daily rotation;
- soft delete and restore, including conflict and expiry;
- the weekly hygiene pass: idle guests trashed and restorable, active guests and users kept, expired sessions,
  stale rate limits, old audit and expired trash swept, and a dry run that changes nothing (`hygiene.test.ts`);
- the shared case schemas against the real case files and `secrets.json` (a build artefact; the function never
  imports it, which `handler.test.ts` checks), and answer normalization against the shared vectors.

CI runs them on every PR.
