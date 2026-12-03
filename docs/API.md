# IncidentLab API

Accounts, server-side answer checking, the daily schedule, stats and the live admin view. Implemented
as one Netlify Function (`site/netlify/functions/api.mts`, mounted at `/api/*`) over `site/server/`
(Controller -> Service -> Repository). The contract (zod schemas + types) is `site/shared/contract.ts`;
both the browser and the function import it.

## Conventions

- Request and response bodies are JSON. POST/PUT bodies must send `content-type: application/json` (otherwise 415) and be at most 4 KB (64 KB for the schedule, 512 KB to start an upload; otherwise 413). The upload chunk and part PUTs are the exception: raw `application/octet-stream` bodies.
- Every response carries `cache-control: no-store`, except the two public DB-content routes below
  (`GET /api/cases`, `GET /api/cases/:caseId/content`), which carry no account data and are cacheable, and the
  public polling routes in "CDN-cached public GETs" (including the class board).

## CDN-cached public GETs (#140)

`GET /api/event`, `GET /api/today` and `GET /api/leaderboard[?caseId=][&period=]` return the same body to every caller
and never read or set the session. Every open tab polls them, so Netlify's CDN serves them
(`controllers/http.ts` `publicJson`) and cached hits never invoke the function. That matters because the free
plan allows 125,000 function calls a month.

| Route | `Netlify-CDN-Cache-Control` | Tag | Purged by |
|---|---|---|---|
| `/api/event` | `public, durable, max-age=10, stale-while-revalidate=20` while the event runs or starts or ends within 15 minutes; otherwise `max-age=300, stale-while-revalidate=600` (#242, `eventCacheWindow`) | `event` | `PUT /api/admin/event` |
| `/api/leaderboard` (every `caseId` and `period` copy) | `public, durable, max-age=10, stale-while-revalidate=20` | `leaderboard` | `PUT /api/admin/event` (freeze), `PUT /api/me/board` (a player opts in or out) |
| `/api/today` | `max-age` and `stale-while-revalidate` up to 60 s each, capped at the seconds left until midnight in the schedule's time zone | `today` | `PUT /api/admin/schedule` |
| `/api/version` (#314) | `public, durable, max-age=3600, stale-while-revalidate=86400` | `version` | nothing: a deploy clears Netlify's CDN cache, and only a deploy changes the answer |
| `/api/cases`, `/api/cases/:caseId/content` (#243) | `public, durable, max-age=3600, stale-while-revalidate=86400` | `catalog`, `case:<caseId>` | publish, rollback, approve, delete, restore (below) |
| `/api/classboard/:boardToken` (#181) | `public, durable, max-age=10, stale-while-revalidate=20` | `class:<classId>` | every class edit: `PATCH`, archive, restore, join-code and board-token rotation, an active join, approve, remove, leave. Solves don't purge it. |

- Browsers get `Cache-Control: public, max-age=0, must-revalidate`, so they always ask the CDN.
- `Netlify-Vary: query`: the cache key is the URL and its query string, never the cookie.
- Purges go through `services/CachePurger.ts`. In production that is Netlify's `purgeCache`; tests and the local
  server use a no-op. A failed purge is logged, and the old copy lives until its max-age.
- Changes nobody purges (answers moving the leaderboard or a class board, a case being published) show within
  10 s for the boards and 60 s for today. Solves never purge: a purge per correct answer would add an API call per
  solve on a class night, while the 10 s window already bounds how stale a board can be.
- **Clock:** a cached `serverTime` can be up to about 15 minutes old (30 s near an event). The client (`src/lib/clock.ts`) takes the server
  clock from responses the origin answered: their `Date` header, or `/api/event`'s `serverTime` when its
  `Cache-Status` is not a hit. A cached `/api/event` counts only when its `Age` header is present.
- **Event poll:** the client (`src/lib/event.ts`) polls `/api/event` every 30 s while an event is running or
  starts within an hour, every 2 minutes otherwise. It doesn't poll at all while the tab is hidden, and polls
  once when the tab comes back.
- **Board poll (#242):** the leaderboard and class board views (`src/lib/boardPoll.ts`) poll every 10 s while
  the event they follow is live, every 60 s otherwise (and at the moment an upcoming event starts), never in a
  hidden tab, and not after 15 minutes without pointer or key input until the viewer presses Resume. A projector
  during a live event keeps polling. An answer that shows the same standings is not redrawn.
- Errors are non-2xx with body `{ "error": string, "code"?: string, "retryAfterSeconds"?: number, "details"?: string[] }` (`details` lists every failed check of a rejected upload). Status codes: 400 validation, 401 signed out, 403 forbidden (see codes), 404, 405, 409 conflict (username taken, no more hints, concurrent update: retry; code `stale` from a play route also carries `progress`, see below), 413, 415, 429 rate limit (also sends `Retry-After`), 500 `{"error":"internal"}`, 503 admin disabled.
- Error codes the UI acts on (also, for private cases and review, #184: `not-admin`, `not-published`, `already-public`, `not-submitted`): `signed-out`, `bad-credentials`, `bad-recovery-code`, `signup-refused`, `username-taken`, `reserved`, `bad-class-code` (`bad-invite-code` before #204), `pending`, `rejected`, `admin`, `guest-reveal`, `command-other-stage`, `password-change-required`, `no-vouch` and `no-reset-request` (#254), `locked`, `unknown-case`, `unknown-command`, `rate-limited`, and for classes (#179) `guest`, `not-class-admin`, `not-class-owner`, `class-limit`, `class-full`, `class-archived`, `owner-locked`, `pending-member`.

## Accounts and sessions

- Usernames are 3–24 chars (unicode letters, digits, `.`, `_`, `-`; no spaces) and **unique case-insensitively** (NFKC + lowercase). Uniqueness is enforced with a conditional write on a username index, so two simultaneous sign-ups can't both win.
- Passwords: 8–128 chars, stored as `scrypt` (N=16384, r=8, p=1, per-user salt). Login always runs scrypt, even for unknown usernames.
- **Open sign-up (#173):** new accounts are `approved` at once. Accounts from before it may still be `pending`: they can sign in and see `/api/me`, but every `/api/cases/*` route returns 403 `pending` until approved. `rejected` accounts can't sign in or recover.
- **Bot checks on sign-up (#173):** the form sends a hidden honeypot field `website` (people leave it empty) and `elapsedMs`, how long the form was open. A filled `website` or `elapsedMs` under 2000 gets a generic 400 `signup-refused`, which still counts against the IP limit. Both fields are optional, so older clients still work. Sign-ups are limited to 20 per IP per hour (429 `rate-limited`).
- The session is an opaque random token in the cookie `il_session` (`HttpOnly; SameSite=Lax; Path=/api; Secure`; 30 days, renewed when under 15 days remain). The store keeps `sha256(token)` only. Logout deletes the session; rejecting or deleting an account kills all of its sessions.
- CSRF: SameSite=Lax plus JSON-only bodies (a cross-site form can't send `application/json`).
- **Admin sign-in:** username `admin` with the `ADMIN_KEY` as password creates an admin session (12 h, ended
  when the key rotates). It works on every admin route instead of the `X-Admin-Key` header, and it can't
  play. Reserved usernames: `admin`, `administrator`, `root`, `instructor`, `system`.
- **Class code at sign-up (#204):** the optional `inviteCode` is a class join code (case, spaces and dashes are
  ignored). It is checked before the account is written: a code no live class has gets 400 `bad-class-code` and a
  full class 409 `class-full`, and neither creates an account. Otherwise the new account joins that class (or asks
  to, when the class is in approval mode), the response's `class` is its summary, and the client opens the class
  page. Wrong codes count against the class-join limit per address. Classes replaced the old site-wide invite code
  (`config:settings.inviteCode`): the owner console no longer edits it, but while one is still stored a sign-up
  with it passes (and joins no class). No code ever decides approval: everyone is approved.
- **Recovery code (#174):** 4 groups of 5 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ`
  (`ABCDE-FGHJK-MNPQR-STUVW`; case, spaces and dashes are ignored when typed), stored only as a scrypt hash.
  The plain code is returned once: in the sign-up response, in the first sign-in response of an account that has
  none yet, by a recovery and by a regeneration. `POST /api/auth/recover` checks it like login checks a password
  (scrypt always runs, with a dummy hash for unknown names or accounts without a code; 401 `bad-recovery-code`
  either way) and is rate-limited like login: 60 failures per IP and 8 per username per 15 minutes, in their own
  buckets. A success sets the new password, ends every session, clears `mustChangePassword`, lifts a sign-in
  lockout and issues a new code; it sets no cookie.
- **Password reset:** the admin (the owner) gets a one-time temporary password; the account is signed out and
  must set a new password (`POST /api/me/password`) before playing. Nobody else can reset a password.
  **Limits (#236):** there is no email, so the password reaches the player only through the owner (in person or a
  channel they trust), and nothing checks identity except the owner's own judgement or a teacher's vouch (below).
  The console says so in the reset confirm. It works for 48 hours, once.
- **Request author access (#234):** `POST /api/me/author-request {note?}` (≤ 300 chars; approved full accounts that
  aren't authors: 403 `guest`, 409 `already-author`; one open request per account, a second ask updates the note
  and keeps its place; 3 asks a day, then 429) answers 201 `{request}`; `GET /api/me/author-request` answers
  `{request | null}` (`no-store`, read only on `#/author`). The owner decides in the review queue (Admin, below).
- **Forced password change:** while `mustChangePassword` is set, the session works only for
  `POST /api/me/password`, `GET /api/me`, `GET /api/session` and sign-out. Every other signed-in route answers 403
  `password-change-required`. The change clears the flag and, because the player lost their recovery code, issues a
  new one, returned once as `recoveryCode` in its response.
- **Teacher-vouched reset (#254):** for a player who lost both the password and the recovery code. Classes are
  open (anyone can make one and get someone to join), so **a class admin never resets, sets or sees a password**:
  that would let anyone take over an account. Three people take part instead:
  1. the player (or anyone) asks with `POST /api/auth/reset-request {username}`. It always answers 202
     `{status: "received"}`, whether or not the name exists, and is rate-limited per IP (20 an hour) and per
     username (5 an hour), counting every request. Only an existing user account gets a request
     (`resetrequest:<accountId>`, open for 7 days; a repeat moves the expiry and keeps the vouches). Guests,
     rejected accounts, `admin` and a filled `website` honeypot field do nothing. Audited as
     `account.reset-request` (actor null) only when a request was written;
  2. an active admin of an active class the player is an active member of vouches ("I know this student") on the
     class's Members tab. Vouching changes no credential. An admin of an unrelated class gets 404, a plain member
     403 `not-class-admin`, and the site owner can't vouch (their vouch would skip the second person). A vouch
     needs the player to have been in that class for 7 days (409 `member-too-new`; the class list's `vouchableAt`
     says from when, and a rejoin restarts the clock), so a brand-new class can't be used to take an account.
     Audited as `account.reset-vouch`;
  3. the site owner sees vouched requests in the console and approves. Approval needs at least one vouch that
     still holds (the class is active, the voucher still an active admin and the player still an active member;
     409 `no-vouch` otherwise), runs the same reset as `reset-password` (temporary password, `mustChangePassword`,
     every session ends) and returns the temporary password once, for the owner to pass on. It is never stored in
     plain text or logged; the audit (`account.reset-approve`) names the vouchers only. Reject closes a request.
     Expired requests can't be vouched for or approved (404 `no-reset-request`); the weekly hygiene job deletes them.
  4. a temporary password (from this queue or the console's direct `reset-password`) works for 48 hours: after
     that, sign-in answers 401 `temporary-password-expired` and the player asks again. The direct reset skips the
     vouch, so the console asks the owner to confirm who it is, and its audit entry carries detail `unvouched`.
- **Guests (#176):** `POST /api/guest` gives a signed-out visitor a guest account (`kind: "guest"`, `approved`,
  role `player`, username `guest-<id>`) and a player session, so every approved-player route works. A guest has
  no password and its generated name is never claimed in the `username:` index, so login always refuses it
  (401 `bad-credentials`). If the cookie already holds a live session, the call returns that account (200) and
  creates nothing. Rate limited to 30 per IP per hour. `POST /api/auth/upgrade {username, password}` turns the
  signed-in guest into a user with the **same id**, so its progress stays: the name is claimed with the same
  race-free conditional write as register, the guest's other sessions end and a fresh cookie is set. It counts
  against the sign-up limit. 409 `username-taken`, `reserved` (also any `guest-` name) or `not-guest`.
  Guests are on no leaderboard. Idle guests are trashed after 30 days by the weekly hygiene job
  (`docs/DATA.md`). The upgrade response carries the account's one-time recovery code (`recoveryCode`), like a sign-up.
- **Sign in and keep a guest's progress (#227):** `POST /api/auth/login {username, password, mergeGuest: true}`
  from a guest's session checks the credentials first (a failed sign-in moves nothing), then moves the guest's
  progress to the account and answers `merged: {cases}` (how many of the guest's cases were taken). Per case the
  further-along record wins: more stages finished (solved or revealed), then the higher score, and the guest's
  record is never taken when it holds fewer points, so a merge never lowers a score. A record of the account's
  that is replaced goes to the trash first; the account's other cases are untouched. A first blood moves with the
  guest record that earned it, only while the guest still holds it. The guest is then soft-deleted like an admin
  delete (trash entry `guest guest-<id> merged into <name>`, restorable for 7 days), its sessions end, and the
  account's score summary is resynced, so the global and class boards follow. Audited as `account.guest-merge`.
  From any other session (signed out, a user, the admin) the flag is ignored: an ordinary sign-in, no `merged`.

## Paid content and scoring

Hint texts and full toolbox commands are never in the public case content (`GET /api/cases/:id/content`
serves the package's `content.<lang>.json`, which has them removed), and the site bundle carries no case at all
(`scripts/check-bundle.mjs` fails the build otherwise). The browser only has each command's `syntax`. The server returns paid content in `progress.unlocked` only after charging for it, and
everything once the case is completed. The Explorer tip and each stage's `successNote` are sealed the same way
(audit D-01: a note can name the answer): the served content has `explorerTip` and `successNote` empty, and
`progress.unlocked.notes` (additive, default `{}`) carries the note of every solved or revealed stage, in the
requested language. Content copies cached before the notes were sealed have a different ETag and never revalidate.

Per stage: `max(0, base − hints − 5×commands − min(20, 2×wrong))` + time bonus (+30 within the stage's
target time, fading linearly to 0 at 3× the target) + 10 for a clean solve (no hints, commands or wrong
answers) + 15 first blood (first solver of that stage whose solve is accepted and saved: an answer refused by the rate limit
or a stale guard never claims it; reset with the case). Per case: +50 when all six
stages are solved without revealing an answer. A revealed stage scores 0. `maxScore` is par (every stage
at base + 30 + 10, plus 50); first blood can push a score above par. Each solved stage stores its
`breakdown`, and the answer the player typed (trimmed) as `solvedAnswer` (#133; null for stages solved before
it). Only the player gets `solvedAnswer`, in their own `no-store` progress responses: the admin live view blanks
it, and no public or CDN-cached response carries stage records. Constants: `SCORING` in `site/shared/contract.ts`.

## Endpoints

### Public and player

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| POST | `/api/auth/register` | none | `{username, password, inviteCode?, website?, elapsedMs?}` | 201 `{account, recoveryCode, class?}` + cookie (`class` when `inviteCode` was a class code). 409 `reserved` for a reserved name or any `guest-` name |
| POST | `/api/auth/login` | none | `{username, password, mergeGuest?}` | `{account, recoveryCode?, merged?}` + cookie (`recoveryCode` only when this sign-in issued the account's first one; `merged: {cases}` only for `mergeGuest` from a guest session, #227) |
| POST | `/api/auth/recover` | none | `{username, recoveryCode, newPassword}` | `{recoveryCode}` (the new code; no cookie) |
| POST | `/api/auth/reset-request` | none | `{username, website?}` | 202 `{status: "received"}`, always the same (#254, see above) |
| POST | `/api/auth/logout` | cookie | `{}` | 204, clears the cookie |
| POST | `/api/guest` | optional cookie | `{}` | 201 `{account}` + cookie (a new guest), or 200 `{account}` for an existing session |
| POST | `/api/auth/upgrade` | guest cookie | `{username, password}` | `{account}` + fresh cookie (same id, `kind: "user"`) |
| GET | `/api/me` | cookie | | `{account}` (401 when signed out) |
| GET | `/api/session` | optional cookie | | `{account, privateCases, announcement, notices}` or `{account: null, privateCases: false}`, always 200. The browser uses this to probe sign-in without logging a 401. `privateCases` (#184) says the account may have private cases to play; only then does the browser call `GET /api/me/cases`. `announcement` (#228) is the site announcement when its audience is `signed-in` (full accounts and the owner) or `class` (active members of that class, and the owner), else null: those never ride on the public `GET /api/event`. `notices` (#233) is the inbox, `{unread, items: Notice[]}` newest first, at most 20, none older than 60 days; empty for guests and the owner. |
| POST | `/api/me/notices/read` | cookie | `{}` | `{notices}`: marks every notice read (one account write, `noticesReadAt`). 401 signed out. |
| GET | `/api/me/cases` | optional cookie | | `{cases: CatalogEntry[]}`, `no-store`: the live private cases this session may see (#184; the site admin: all of them). The browser merges them into its catalog. Signed out: `{cases: []}`. |
| GET | `/api/me/stats` | cookie | | `{stats: UserStats}`. `stagesNoHints` (additive, #240) counts solved stages with no hint and no Explorer tip bought, the progress toward "no-hints-5"; `hintsUsed` counts a bought tip as one hint, and "clean-case" and "speedrun" need every stage solved (a tip ends "clean"). `rank` is the place on the live overall public board, null when not on it; `onGlobalBoard` says whether the player opted in (#175). Reads only the player's own progress plus the opted-in players' score summaries. |
| PUT | `/api/me/board` | approved | `{show: boolean}` | `{account}` with `showOnGlobalBoard`. Opts in to or out of the public global leaderboard (off by default; your username and score become public). 403 `guest` for guests. Purges the `leaderboard` CDN tag. |
| GET | `/api/today` | none | | `{date, timezone, caseId, lockToToday, releasedCaseIds}` (`lockToToday` is deprecated: returned, never enforced) |
| GET | `/api/version` | none | | `{version, build}` (#314): `version` is `v` + the release number in `server/version.ts` (equal to the release tag); `build` is the stamp `scripts/deploy.sh` recorded for this deploy (`v1.2.3 (sha)`, the site's `INCIDENTLAB_BUILD`), `null` when none was recorded. CDN-cached. |
| GET | `/api/cases/:caseId/progress` | approved | | `{progress}` (first call creates the record, so the admin sees the player at "setup") |
| POST | `/api/cases/:caseId/setup-done` | approved | `{}` | `{progress}` (q1 becomes active; idempotent) |
| POST | `/api/cases/:caseId/answer` | approved | `{questionId, answer}` | `{correct, progress}` (the same wrong answer twice in a row is counted once, #202) |
| POST | `/api/cases/:caseId/hint` | approved | `{questionId, expectedHint?}` | `{progress}` (`hintsRevealed` +1). `expectedHint` (0-based, additive): buy only that hint, else 409 `stale` |
| POST | `/api/cases/:caseId/reveal` | approved | `{questionId}` | `{progress}` (0 points, `revealedAnswer` set, next stage active). A guest account gets 403 `guest-reveal` (owner decision C-12): guests buy hints and tips but reveal no answer until they create an account; the Hints tab shows them a note instead of the button |
| POST | `/api/cases/:caseId/reveal-command` | approved | `{toolId, expectedStage?}` | `{progress}` (−5 on the active stage; free if already paid or the case is done). `expectedStage` (additive): charge only if that stage is active, else 409 `stale`. A command that stages list in `stage.tools` is sold only while one of them is active (audit D-02: its output can print a later answer), else 403 `command-other-stage` and nothing is charged; an item no stage lists is sold on any stage |
| POST | `/api/cases/:caseId/reveal-tip` | approved | `{questionId}` | `{progress}` (buys the stage's Explorer tip on the active stage for its cost: the content's `stage.tipCost` when set (audit D-04), else 50, charged on the hints line of the breakdown; free if already bought or the case is done; 404 when the stage has none). The text arrives in `unlocked.tips`; served case content has `explorerTip` empty and `hasExplorerTip` set. |
| GET | `/api/cases/:caseId/debrief?lang=en\|he` | approved | | `{markdown}`, 403 until every stage is finished |

Every play route above also takes an optional **event run** (#253): `run: {classId}` in a POST body, `?run=<classId>`
on a GET. It plays that class's live event run instead of the player's own run (see Classes, "Event runs"); the
progress view's `run` (`{classId, className, eventKey}`, null for the own run) says which record answered.
| POST | `/api/me/password` | cookie | `{currentPassword, newPassword}` | `{account, recoveryCode?}` + fresh cookie (other sessions end; `recoveryCode` when the change cleared `mustChangePassword`, #254) |
| POST | `/api/me/recovery-code` | cookie | `{currentPassword}` | `{recoveryCode}` (replaces the old code; 400 `bad-credentials`; wrong passwords count against the username's sign-in limit) |
| GET | `/api/event` | none | | `{event, serverTime}`. The announcement (#228) is here only when its audience is `everyone` or `guests` (the browser shows a guests one to guests only); a `signed-in` or `class` one is `null` here and rides on `GET /api/session`. `PUT /api/admin/event` and `GET /api/admin/event` carry it whole. |
| GET | `/api/leaderboard?caseId=&period=` | none | | `{caseId, period, periodStart, frozen, frozenAt, generatedAt, entries}` (overall without caseId; 404 `unknown-case`, no-store, for a caseId that names no published case). `period` (#239) is `all` (default, also when omitted), `week` (from Sunday 00:00, the Israeli week) or `month` (from the 1st, 00:00), both in the schedule's time zone; `periodStart` is that instant (null for all time); anything else is a 400. A period board counts only the solves and completions timed from `periodStart`, from the same summaries, so it costs no extra record read per player. The client always sends `caseId` before `period` and omits `period=all`, so every viewer shares one CDN copy per board. Search and "Jump to me" (±5 rows) are cut from this list in the browser: no personalised call. Lists only approved, non-guest players who opted in and solved a stage (in the period). Built from the `globalboard:` markers and those players' `score:` summaries, never from every account or progress record. The summaries keep each solve's time, so the frozen board needs no progress record either. |

### DB-stored case content (#64)

Served only from the `case:` records (see Storage). Since #68 this is the only source of case content:
the browser loads the catalog and every case from here, and the router treats an id that is not in
`GET /api/cases` as unknown. Only a case's `publishedVersion`, and only while its status is `published`, is
visible; drafts, older versions and trashed cases are 404.

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/api/cases` | none | `{cases: CatalogEntry[]}` (`site/shared/catalog.ts`; `file` is the case id, `version` the published version). `ETag` = hash of the body. |
| GET | `/api/cases/:caseId/content?lang=en\|he` | none | `{id, version, lang, content: CaseContent, evidence: {filesBase, zip}, aiPolicy}` (`CaseContentResponseSchema` in `site/shared/case-records.ts`). `lang` is the one served: `he` falls back to `en`. `evidence` says where this version's evidence lives (below). `aiPolicy` (additive, #336) is the note for AI assistants in the served language, for agents that read the API directly: coach the player, never give or confirm answers, full policy at `/llms.txt` (`aiPolicyFor()` in `site/shared/ai-policy.ts`). The browser adds `&v=<version>` (ignored by the server) so its HTTP cache keeps one entry per version. `ETag` = `"<contentSha>-v<version>-<lang>"`. 400 for another `lang`, 404 unless published. |

Both are durable at the CDN (#243): `Netlify-CDN-Cache-Control: public, durable, max-age=3600,
stale-while-revalidate=86400`, tagged `catalog` (the catalog) and `case:<caseId>` (every language and version of
that case's content), `Netlify-Vary: query`. Browsers get `Cache-Control: public, max-age=0, must-revalidate`, so a
purge reaches them on their next request. Both answer `If-None-Match` with a 304 that carries the same headers.
Every change to what they serve purges both tags at once: publish, rollback, the owner's approval, delete, and
restore (from the author route or the admin trash). A draft upload, a version waiting for review and a rejection
change nothing public and purge nothing. Errors (404, 400) and private content stay `no-store`.

**Private cases (#184).** A case whose meta says `visibility: "private"` is never in `GET /api/cases`, the
released ids (`/api/today`, schedules, other classes' assignments), the global leaderboard or a class board's
`caseIds`. Its `content` route answers only its author, the site admin and active members of an active class in
the case's `classIds`, with `Cache-Control: no-store` and no `ETag` (personalised: it never enters the CDN). Every
other caller gets the same 404 body as for an unknown id. The play routes (`progress`, `answer`, `hint`...) answer
404 `unknown-case` the same way. Membership is read live on each request, so removing a member or a class takes
effect at once. Private plays stay in the player's score summary but don't count on the global board; on a class
board they count when the class lists the case in its `caseIds`.

These routes share the `/api/cases/:caseId/*` space with the
per-player routes above; `content` is the only action there that needs no session.

**Evidence location.** `evidence.filesBase` (ends in `/`; a file is `filesBase` + its URL-encoded path) and
`evidence.zip` come from `evidenceLocation()` in `site/server/services/evidenceStream.ts`, the one place that
decides where a published version's evidence is served. The browser follows these URLs only
(`site/src/content/evidence.ts`), so evidence can move to another host by changing that function; each file's
sha256 is in the version's evidence index.

**Evidence files** are not under `/api`: a Netlify Edge Function (`site/netlify/edge-functions/evidence.ts`,
logic in `site/server/services/evidenceStream.ts`) serves

| Path | Body |
|---|---|
| `/evidence/db/<caseId>/v<n>/files/<path>` | one evidence file (any size; 40 MB today) |
| `/evidence/db/<caseId>/v<n>.zip` | the prebuilt evidence zip (`content-disposition: attachment; filename="<caseId>-evidence.zip"`, the name the toolbox commands unzip) |
| `/evidence/db/<caseId>/v<n>~<key>/files/<path>` and `/evidence/db/<caseId>/v<n>~<key>.zip` | the same for a **private** case (#184): `<key>` is the case's `evidenceKey` (32 hex characters, 128 random bits) |

**AI gate (#336).** A request whose `User-Agent` names a known AI crawler or agent fetcher (`aiAgentOf()` in
`site/shared/ai-policy.ts`, the same list as `robots.txt`) gets `403 text/plain` with a short statement of the
policy, `no-store`. A user agent is only a claim, so this is a polite fence. It runs only when the request reaches
the Edge Function: a version the CDN already cached (`cache = "manual"`) is served without it. Every evidence
response also carries `tdm-reservation: 1`.

**Private evidence and its residual risk.** The Edge Function can't check a session cheaply (a session, an
account and a membership read per evidence request, on the edge runtime), so for a private case the URL itself
is the capability: the plain `v<n>` URL answers 404, and only `v<n>~<key>` with the exact key serves. The key is
set at the case's first private publish and appears only in the member-checked, `no-store` content response. No
public response names a private case at all, and a public case never answers on a keyed URL. What remains: anyone
who was given the URL (a member who copies it, or a member removed later who kept it) can still download that
version's evidence, and the CDN may cache it under that URL. Evidence holds no answers or paid content, but treat
a private case's evidence as shared with whoever once had access.

GET and HEAD. `Range: bytes=a-b` / `a-` / `-n` gives 206 with `Content-Range` (one range; a multi-range
or malformed header gets the whole file; past the end is 416). `ETag` is the file's SHA-256 and
`If-None-Match` gives 304; `If-Range` is honoured. `Cache-Control: public, max-age=31536000, immutable`
(the URL carries the version), `Content-Type` from the extension (text types are `text/plain`, so a file
never renders as a page), `X-Content-Type-Options: nosniff` and a sandbox CSP. Unknown, unpublished or
non-current versions are 404 `no-store`. The function is not bound by the Function payload limits (about
6 MB buffered, 20 MB streamed): it streams the 4 MiB chunks from Blobs in order, one read ahead.

**Caching and `netlify.toml`.** Netlify applies `[[headers]]` rules only to files it serves itself, not to
Function or Edge Function responses. So the `/api/*` `no-store` rule never reached function responses;
each route sets its own `Cache-Control` (`http.ts` defaults to `no-store`). The CDN may cache the two
content routes for an hour plus a day stale, purged by tag (they vary only by URL, including `?lang`). The Edge Function does not opt in
to CDN caching (`cache = "manual"` is unset), so its responses are cached by browsers only.

### Author: upload, publish, rollback, delete (#66)

Contract: `site/shared/author-contract.ts`. Every `/api/author/*` route takes the admin (`X-Admin-Key`
header, as the CLI sends it, or the admin session) or an approved author session (`requireAuthor`:
`403 not-author` for players, `401` signed out). An author acts only on cases whose `createdBy` is their
account id (`403 not-owner`); the admin acts on any case. A new case id becomes the uploader's; an
author cannot upload a version of a case they do not own (`403 not-owner`; the original cases are owned by
`admin`). (`409 id-taken` guards ids of the test-only static cases, see `createApp`'s `staticSecrets`.) Every mutation except the single chunk and part
PUTs is audited (`case.upload`, `case.draft`, `case.publish`, `case.rollback`, `case.delete`,
`case.restore`, and since #184 `case.review-submit`, `case.classes`, `case.review-approve`, `case.review-reject`;
the detail names the author).

**Private cases and the owner's review (#184).** Authors are granted by the owner. An author's case is private
until the owner approves it (who may see one: DB-stored case content above).
- An author's publish of a case that is not public yet makes or keeps it private (`visibility: "private"` in the
  response). Only the site admin may pass `visibility` (403 `not-admin`); without it, the admin's publish keeps
  the case's visibility (a new admin case is public, as before).
- **Re-review:** an author's publish of another version of a case that is already public does not go live. It
  becomes the case's `pendingVersion`, submitted for review (`pendingReview: true`), and the public version stays
  live until the owner approves. A public case can't change under players without the owner seeing it first.
  The pending version's evidence isn't served meanwhile. A rejection drops it from review (it stays a stored
  version).
- Publishing privately again while a review is submitted resets the review to `none` (what was submitted
  changed), so the author submits again.

A package travels in pieces so every body stays at or under 4 MiB (the Function limit is about 6 MB):
evidence files and `evidence.zip` as content-addressed chunks, the small entries as named parts.

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/api/author/uploads` | `{manifest, evidenceZip: {sha256, size}}` (≤ 512 KB) | 201 `{uploadId, caseId, expiresAt, chunkBytes, missingChunks: [{sha256, index}], parts}`. Chunks already stored (any case, any version) are not listed: re-POSTing after a failure is how an upload resumes. 413 `too-large` (over 100 MiB of evidence) or `too-many-files` (over 500); 409 `trashed`; 429 (30 per uploader per hour). |
| PUT | `/api/author/uploads/:uploadId/chunks/:sha256/:index` | raw bytes, `application/octet-stream`, exactly the chunk's size (4 MiB, the last one shorter) | `{stored, fileComplete, verified}`. Idempotent: a stored chunk is never overwritten. When a file's last chunk arrives the whole file is hashed; a mismatch drops its chunks and answers 422 `sha-mismatch`. 400 `chunk-size`, 413 above 4 MiB, 415 another content type. |
| PUT | `/api/author/uploads/:uploadId/parts/:name` | raw bytes (≤ 1 MiB) | `{name, size}`. Names: `content.en.json`, `content.he.json` (only for manifest languages), `sealed.answers.json`, `sealed.hints.json`, `sealed.commands.json`, `sealed.scoring.json`, `sealed.debrief.en.md`, `sealed.debrief.he.md` (the package entry with `/` as `.`); 400 `part-not-allowed` otherwise. |
| POST | `/api/author/uploads/:uploadId/finalize` | `{}` | `{caseId, version, status: "draft", diff}`. Runs the package checks of `validatePackageParts()` (schemas, cross-checks, the answer-leak scan of the public content against the sealed answers, hint texts and commands), checks every chunk is stored and every file's sha256, then writes version `latestVersion + 1` as a **draft**. 422 `invalid-package` / 409 `missing-parts` / `missing-chunks` with `details`; 422 `sha-mismatch`. A repeated finalize returns the same result. |
| GET | `/api/author/cases` | | `{cases: AuthorCase[]}`: the cases the caller may manage (trashed ones included), each with every version and its state (`published`, `draft`, `previous`, `pending`), and (#184) `visibility`, `review`, `reviewNote`, `reviewAt`, `classIds`, `pendingVersion`. Never the evidence key. |
| POST | `/api/author/cases/:caseId/publish` | `{version, acceptAnswerChanges?, visibility?}` | `{caseId, publishedVersion, previousVersion, rollback, changed, visibility, pendingReview}`. Rollback is publishing an older version. 409 `answer-drift` (below), `conflict` (another publish won: the meta is written with `setIfMatch`), `trashed`, `incomplete-version`; 404 unknown version; 403 `not-admin` for an author's `visibility`. |
| POST | `/api/author/cases/:caseId/submit-review` | `{}` | `{case: AuthorCase}` with `review: "submitted"` (idempotent). The owner reviews a private case at its published version, a public case at its `pendingVersion`. 409 `not-published` (publish privately first, to try it out), `already-public`, `trashed`. |
| PUT | `/api/author/cases/:caseId/classes` | `{classIds, addToClassCases?}` (at most 20) | `{case: AuthorCase, addedToClasses}`: the classes whose active members may play the private case. Each class added must be an active class the author is an active admin of (403 `not-class-admin`); the admin may assign any existing class; removing needs no check. With `addToClassCases: true` (#234, the author page's default) the same call also adds the case to each chosen class's `caseIds` (as `PATCH /api/classes/:id` would; skipped for an archived class or a draft-only case) and `addedToClasses` lists them. Without it, a class admin adds the case to the class's `caseIds` (`PATCH /api/classes/:id`, which accepts a private case only for a class in its `classIds`) to put it on the class board. |
| DELETE | `/api/author/cases/:caseId` | | `{caseId, trashId, expiresAt}`: soft delete. Every public route answers 404 at once; the records stay. |
| POST | `/api/author/cases/:caseId/restore` | `{}` | `{caseId, status}`: back to `published` or `draft`. The admin can also restore it from `/api/admin/trash`. 404 after the 7 days. |

`diff` (finalize) compares with the published version: `contentChanged` (`"<lang>:<path>"`, at most 200,
`contentTruncated`), `evidenceAdded`/`Removed`/`Changed` (paths), `evidenceZipChanged` and
`answerFingerprintChanged` (null when there is nothing to compare).

**Answer drift.** The answer fingerprint (`site/shared/answer-fingerprint.ts`, identical to
`answer_fingerprint()` in `scripts/make_flags.py`) hashes the answers, points, hint costs and target
times. Publishing a version whose fingerprint differs from the published one (before a case's first DB
publish: from a test-only static answer key, if any) while any `progress:<caseId>:*` record exists is refused with
409 `answer-drift`, unless `acceptAnswerChanges` is true. This is the rule `deploy.sh` enforces. It
matters because a published version is what the game checks answers against: `CaseSecretsProvider` reads
the answer keys of the published DB cases only (since #68), and a publish, rollback, delete or restore reloads it at once
on the instance that served it (other instances within a minute).

Unfinished uploads expire after 24 h; starting an upload sweeps expired `upload:` records. Evidence chunks
are never deleted by a case delete, because versions and cases share them (a later garbage collection
may reclaim unreferenced ones). CLI: `scripts/data.ts upload` (see `docs/CASE_CONTRACT.md`).

### Admin (`X-Admin-Key: <ADMIN_KEY>` or the `admin` session cookie)

The platform owner console is `#/admin` (`src/views/admin.ts`, panels in `src/views/manage/*`, #185): Overview (the
default since #235: `/api/admin/overview`), Users, Classes, Live, Stats, Global daily case (`/api/admin/schedule`), Site announcement (`/api/admin/event`), Audit log, and a
Reviews link to `#/admin/reviews` (inside the console; `#/author/reviews` redirects there) with the number waiting. Only Live (`/api/admin/progress`) and the site
announcement poll, every 5 s in a visible tab; Users, Classes, Stats and Audit load on demand (opening the
section, a search, filter or page, an action, or Refresh). Under the one console header (also on the review queue,
#285), a "Needs you" strip links the queues that wait on the owner (vouched resets, reviews, author access requests,
pending sign-ups); its counts load with the console and on Refresh, never on the timer.

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/admin/accounts` | | `{generatedAt, accounts: UserStats[]}` (every account with stats and rank; `rank` is null until the account solves a stage, #238; cached 2 s). A full scan of accounts and progress: scripts and tests only, the console uses `/api/admin/users`. |
| GET | `/api/admin/users?q=&kind=&role=&status=&sort=&offset=&limit=` | | `AdminUsersResponse` (#185): `{generatedAt, total, matched, offset, limit, counts, accounts, pending}`. `q` matches part of the username (case-insensitive); `kind` `user`/`guest`, `role` `player`/`author`, `status` `pending`/`approved`/`rejected` (empty = any); `sort` `rank` (default), `newest`, `seen`, `name`; `limit` 1–200 (default 50). `counts` (users, guests, authors, pending, approved, rejected, active24h) cover every account; `pending` is the 50 oldest pending sign-ups. Reads every `account:` and `score:` record (cached 2 s, dropped by any admin write) and only the page's progress records. `UserStats` gains `kind` and `classLimit`. The console fetches it on demand, never on a timer. |
| POST | `/api/admin/accounts/:id/approve` | `{}` | `{account}` |
| POST | `/api/admin/accounts/:id/reject` | `{reason?}` (≤ 200 chars, #236) | `{account}` (a ban: it ends every session of the account (`sessionEpoch` + 1), so the player is signed out, and a sign-in then answers 403 `rejected`). The reason is stored (`banReason`), audited, and shown to the player as `banReason` on the 403 `rejected` of a sign-in with the right password (a wrong password learns nothing). Approving clears it. |
| PUT | `/api/admin/accounts/:id/username` | `{username}` (#236) | `{account}`: a forced rename. 409 `username-taken` (any case), `reserved` (also any `guest-` name), `guest`; 400 for an invalid name. The new name is claimed in the `username:` index first (conditional write), then the account is saved (conditional), then the old name is released; a lost race releases the new claim (409). Sessions stay; the player signs in with the new name. Audited as `account.rename` with `old -> new`; the leaderboard and the account's class boards are purged. |
| PUT | `/api/admin/accounts/:id/board-visibility` | `{hidden}` (#236) | `{accountId, hiddenFromBoards}`: hides the account from every board (global, per case, class boards and projector) without a ban: it still plays, its `rank` is null. Audited as `account.board-hide` / `account.board-show`; the boards' CDN copies are purged. |
| GET | `/api/admin/overview` | | `AdminOverview` (#235, `no-store`): `signups` (30 calendar days in the schedule's time zone, users and guests), `accounts` (users, guests, authors, banned, hidden), `active` (last seen within 1/7/30 days), `classes` (active, archived, live events now), `queues` (reviews, vouched resets, author requests, pending sign-ups) and `usage` (function calls this period against 125,000: `ok`, `not-configured`, `not-reported` when Netlify reports 0 on the legacy plan, or `error`), and `release` (#314: `version`, the `build` stamp and `deployedAt` that deploy.sh recorded, and the published public cases with their live `version`; `null` from an older server). Reads account, class and case-meta records and the request queues; never `progress:` or `score:`. Usage comes from the Netlify API only when `NETLIFY_USAGE_TOKEN` is set, at most once an hour (kept in `config:usage`). Fetched when the owner opens the Overview or presses Refresh. |
| GET | `/api/admin/author-requests` | | `{requests: [{accountId, username, note, createdAt}]}` (#234), oldest first |
| POST | `/api/admin/author-requests/:accountId/approve` | `{}` | `{account}`: grants the author role and closes the request. 404 `no-author-request`. Audited. |
| POST | `/api/admin/author-requests/:accountId/reject` | `{}` | 204: closes the request (the player may ask again). Audited. |
| GET | `/api/admin/cases/:caseId/review-content?lang=en\|he` | | `{caseId, version, lang, content}` (#235): the public content of the version waiting for review (the pending version of a public case, else the published one), so the owner can judge it. Public content only: no answer, hint text, command or debrief. `he` falls back to `en`. 403 `not-admin` for authors. |
| DELETE | `/api/admin/accounts/:id` | | 204 (soft delete: account + progress go to the trash for 7 days; sessions end; username freed) |
| GET | `/api/admin/progress?caseId=` | | `{generatedAt, caseId, players: AdminProgress[]}` (reads the case's progress and only those players' accounts, #185: the Live section polls it) |
| DELETE | `/api/admin/progress/:accountId/:caseId` | | 204 (restart one player's case) |
| POST | `/api/admin/reset` | `{confirm:"RESET", caseId?}` | 204 (wipe progress for one case or all; accounts stay) |
| GET | `/api/admin/schedule` | | `{schedule}` |
| PUT | `/api/admin/schedule` | `Schedule` | `{schedule}` (case ids must be released; time zone must be valid) |
| GET | `/api/admin/stats` | | `{generatedAt, cases: CaseSummary[]}` |
| POST | `/api/admin/accounts/:id/reset-password` | `{}` | `{temporaryPassword}` |
| GET | `/api/admin/reset-requests` | | `{requests: [{accountId, username, createdAt, expiresAt, vouches: [{classId, className, byAccountId, byUsername, at, memberSince}]}]}` (#254): open, unexpired requests with at least one vouch that still holds, oldest first. One key listing, then reads per request. |
| POST | `/api/admin/reset-requests/:accountId/approve` | `{}` | `{temporaryPassword}` (once). 409 `no-vouch`, 404 `no-reset-request` (none open, or expired) |
| POST | `/api/admin/reset-requests/:accountId/reject` | `{}` | 204 |
| PUT | `/api/admin/accounts/:id/role` | admin | `{role: "player"\|"author"}` | `{account}`; audited as `account.role`. Authors may manage cases they created (the Author routes above). |
| POST | `/api/admin/accounts/approve-all` | `{}` | `{approved}` |
| GET/PUT | `/api/admin/settings` | `{inviteCode}` | `{settings}`. Legacy (#204): classes replaced the site invite code and the owner console no longer edits it; GET stays the console's sign-in check. |
| GET/PUT | `/api/admin/event` | `LiveEvent` | `{event, serverTime}`: the site announcement and the global event clock; `freezeAt` freezes the global leaderboard. `enforceWindow` is deprecated: stored, never enforced (#180). |
| GET | `/api/admin/export.csv` | | CSV, one row per account per opened case |
| GET | `/api/admin/audit?limit=&before=` | | `{entries, names, nextCursor}` newest first (every admin, class and author write is recorded). Each entry has `actor` (#185): `"admin"` for the site owner (by key or session, see `via`), or the acting account's id; null on entries written before it. `names` maps the actor and target ids it mentions, and the members a `class.member.*` or `class.transfer` detail names, to usernames and class names (one read per distinct id). Paging (#241): `limit` is 1–500 (default 100; out of range is clamped); `nextCursor` is null on the oldest page, otherwise send it as `before` for the next older page, which starts right after this one. A malformed `before` is a 400. Admin only, `no-store`, on demand (never polled). |
| GET | `/api/admin/trash` | | `{entries}` soft-deleted accounts, cases and progress resets, newest first (expire after 7 days) |
| POST | `/api/admin/trash/:id/restore` | `{}` | `{restored, skipped}` (never overwrites newer data; 409 `conflict` if the account or username exists again, or the case is no longer deleted) |
| GET | `/api/admin/reviews` | | `{reviews: ReviewItem[]}` (#184): cases waiting for the owner's review, oldest submission first: `caseId`, `title`, `createdBy`, `author` (username), `version` (the one to approve), `publishedVersion`, `visibility`, `langs`, `submittedAt`, `answerKeyChanged`. No answers. Authors get 403 `not-admin`. UI: `#/author/reviews`. |
| POST | `/api/admin/cases/:caseId/review` | `{decision: "approve" or "reject", note?, acceptAnswerChanges?}` | `{case: AuthorCase}`. Approve: the reviewed version becomes the public published version (`review: "approved"`), under the same answer-drift rule as a publish (409 `answer-drift` unless accepted). Reject: `note` is required (400 otherwise); `review: "rejected"`, the note reaches the author, a pending version is dropped and the case stays as it was. 409 `not-submitted` when nothing waits. Audited. |

### Classes (#179)

The class UI (#182) is `#/classes`, `#/join/<code>`, `#/class/<id>`, `#/class/<id>/manage` and `#/classboard/<token>` (`src/views/classes.ts`, `classPage.ts`, `classManage.ts`; client calls in `src/lib/class-api.ts`). Member pages poll only the class board (10 s, visible tabs); Manage polls live progress at most every 15 s while that section is on screen, and (#230) the member list every 20 s while Members is on screen and requests may arrive (one pending, approval mode, or no student yet), for at most 30 minutes without a change. **Gameplay never blocks on a class** (#180): a class's
case list, event window and freeze decide what counts on that class's board, never whether anyone may play. Every
class response is personalised (`no-store`), except the public class board (below). Contract: the "classes" section of `site/shared/contract.ts`. Implementation:
`ClassController` → `ClassService` → `ClassRepository`.

- **Who may call:** an approved full account (pending, rejected and forced-password-change accounts get the
  usual 403 codes), or the site admin (`X-Admin-Key` or the `admin` session), who passes every class check
  without being a member. Guests get 403 `guest` on create and join, an empty list, and 404 elsewhere.
- **Non-members get 404** on every `/api/classes/:id/*` route, the same as for an id that doesn't exist. Members
  who lack the right get 403 `not-class-admin` or `not-class-owner`.
- **Limits:** an account owns at most `account.classLimit ?? 3` active classes (409 `class-limit`; archived
  classes don't count, and restoring one counts again). Creates are limited to 10 per account per day (429). A
  class holds at most `memberLimit` (default 60) members, counting pending requests (409 `class-full`). The site
  admin sets both. Caps hold under concurrent requests: a create or join writes its record and then counts, and
  backs out if the count is over.
- **Join codes:** `ABCDE-FGHJK` (2 groups of 5 from `23456789ABCDEFGHJKMNPQRSTUVWXYZ`, about 49 bits); case,
  spaces and dashes don't matter. An unknown code, or the code of an archived class, is a generic 404. Wrong
  codes count against 30 per IP and 10 per account per hour (429); right codes never do, so a class behind one
  NAT can all join. Joining again is a no-op (200 with the current membership). In `joinMode: "code"` a joiner is
  `active` at once; in `"approval"` they are `pending` until a class admin approves.
- **Board token:** `<classId>.<32 base64url chars>`, unguessable, and rotatable by class admins. Only active
  members and admins get it. It is a capability: whoever has the URL sees the class board, with no cookie.
- **Class board** (`GET /api/classboard/:boardToken[?caseId=]`, #181): public and CDN-cached (above). The server
  reads the class id from the token, loads the class and compares the whole token in constant time; a malformed,
  unknown or rotated token, or an archived class, is a generic `404 {error: "not found"}` (no-store). The body is
  the `/api/leaderboard` shape (`caseId, frozen, frozenAt, generatedAt, entries`) plus `classId, className, event,
  caseIds`, so the leaderboard view renders it. It lists the class's **active** members (never pending or removed
  ones, and never guests) who have a counted solve, whether or not they opted in to the global board: members see
  each other on their class board by design, and stay off the global board unless they opt in. It reads one
  listing of `classmember:<classId>:` (at most `memberLimit` records) and each active member's account (username
  only) and `score:` summary: no progress record, no scan.
  - **What counts** (`server/domain/class-board.ts`): a solve of case C at time T counts when C is in `caseIds`
    (or `caseIds` is empty and C is published); when the class event has both `startsAt` and `endsAt`, when
    `startsAt <= T < endsAt`; and once now has reached `freezeAt`, when `T <= freezeAt` (then `frozen` is true).
    A completion bonus counts by `completedAt` under the same rules. The class's first solver of each case and
    question (the earliest counted solve; ties go to the lower account id) gets the first-blood bonus instead of
    the site-wide first solver, and `firstBloods` counts class first solves.
  - **Event runs (#253)** replace a member's own run on the board, case by case (see "Event runs" below).
  - **Rotating the token** makes the old URL 404 at once at the origin and purges the CDN copy; if the purge
    fails, the old URL can still be served for at most the cache window: 10 s plus 20 s stale-while-revalidate.
- **Live progress** (`GET /api/classes/:id/progress?caseId=`, class admins and the site admin, no-store): each
  active member's progress on that case, the same view as the admin Live tab (`AdminProgress`: stage statuses,
  points, hints, wrong attempts; never the player's own answers, a revealed stage's answer or paid content). It reads only the members'
  `progress:<caseId>:<member>` records (at most `memberLimit`). Members who haven't opened the case are left out.
  404 `unknown-case` for an unknown one. Without `caseId` (#284) the server picks the case Live opens on: while
  the class event is live, the assigned case with the most event runs (one key listing of the occurrence, no
  reads); else the class's case of the day; else its first case (404 `no-case` when it has none). The response's
  `caseId` says which.
- **Admins on the board (#232):** the class's admins (the owner and co-admins) are left off its board by default,
  so a teacher who plays a case neither ranks nor takes the class's first bloods. `boardIncludesAdmins: true`
  (PATCH, class admins) puts them back. The results CSV lists them either way, without a rank when left off.
- **The class glance (#231, #245):** `GET /api/classes` gives each class the caller is an active member of (and
  that is active) a `glance: {event, caseIds, today: {date, caseId}, boardToken}`, the class's day in its own time
  zone. Home, the catalog, the case page and My stats read it instead of one `GET /api/classes/:id` per class. It
  costs no extra reads: the listing already loads each class record. `boardToken` (additive, #245) is the same
  capability the class detail gives active members, so it reaches no one who could not already read it.
- **Event runs (#253).** During a live class event a member may play an assigned case in a separate record that
  counts on that class's board only, so a case finished before the event can still score that night. A play
  route names the run with `run: {classId}` (POST body) or `?run=<classId>` (GET); `EventRunService` accepts it only
  when the caller is an **active member** (else 403 `not-a-member`), the class is active and its event window is
  **live now** (`startsAt <= now < endsAt`, both set), and the case is **assigned** to the class, or the class has
  no assigned cases and the case is public (else 409 `event-not-live`). A refused run never falls back to the
  own run. An accepted run reads and writes `eventprogress:<classId>:<eventKey>:<caseId>:<accountId>` for every
  action (progress, setup-done, answer, hint, reveal-command, reveal, the debrief gate) with the same scoring,
  penalties, rate limit, idempotency and 409 `stale` guards. It never claims `firstblood:` and never writes
  `score:`, so it stays off the global board, My stats, achievements and streaks.
  - **Help carries over to the own run** (owner decision on C-12): whatever an event run buys or reveals counts in
    the player's own run of the same case too, on the same stage: hints (up to the number bought), the Explorer tip
    and a full command add their costs there (and end that stage's clean bonus), and a revealed answer reveals the
    stage there (0 points, no completion bonus). Only a stage the own run has not finished takes them, so points
    already earned stay; a locked stage keeps them until it opens, and a stage revealed this way is skipped when
    the own run moves on. The own run is created if it doesn't exist. The carry-over is a second write after the
    event-run action has been saved: idempotent, and a failure is logged, never returned. Its score summary
    (`score:`) is re-derived as after any own-run reveal.
  - **`eventKey`** names one occurrence of the class event: the first 16 hex characters of sha256 over `startsAt`
    as an ISO instant (`server/domain/event-run.ts`). Renaming the event or moving its end or freeze keeps it;
    moving `startsAt` starts a new occurrence, and the earlier records stay stored but no longer count.
  - **On the board:** for the current occurrence, a member's event-run record of a case replaces their own run of
    it, even before anything is solved in it. A member who never opened an event run of a case keeps their own
    run's solves inside the window (the rules above), so a class that played the old way keeps its scores. The
    window, the freeze and the class first-solver bonus apply to both kinds.
  - **On the case page:** while a class event is live on the case, the page asks once (per case and tab) between
    "Play the event run for <class> (counts on the class board only)" and "Continue your own run". The card says
    what "On the board" above means: once opened, the event run takes the own run's place on that class board for
    the occurrence, including own-run stages solved during the event, and that help bought or answers revealed in it count in the own run too (see "Help carries over"). A
    finished case opens on its debrief and gets no card; its event chip says only solves made during the event
    count on the class board. The choice lives in
    sessionStorage (`il.run.<caseId>`); the status line shows "Event run · <class>" with Switch, and cross-tab
    sync ignores progress of another run.
- **No class admin may reset a password** or see anything of an account beyond its username and (later) its class
  progress: a reset by a class admin would allow account takeover. Only the site admin resets passwords.
- **Archiving is the soft delete:** nothing is removed. An archived class takes no joins and no edits (409
  `class-archived`); members still see it and may leave; the owner or the site admin restores it.
- Every write is in the audit log (`class.*`, target = class id, detail ends with `by <username>`).

| Method | Path | Body | Who | Response |
|---|---|---|---|---|
| POST | `/api/classes` | `{name}` (1–60 chars; bidi override and isolate controls U+202A–202E, U+2066–2069 are dropped, as in event names) | approved user, site admin | 201 `{class: ClassDetail}`; the creator becomes the active owner admin (the site admin's classes are owned by `admin`, with no member row) |
| GET | `/api/classes` | | any player | `{classes: ClassSummary[]}`, mine, from `memberof:` (sorted by name); active memberships of active classes carry `glance` (#231); every active membership also carries `memberCount` (members and requests, what the cap counts) and `ownerName` (null for the site owner or a deleted account), #241 |
| POST | `/api/classes/join` | `{code}` | approved user | `{class: ClassSummary}` |
| POST | `/api/classes/lookup` | `{code}` | anyone (no session) | `{invite: {name, ownerName}}` (#226): what the join link names before sign-in. Only the class name and the owner's username (null for the site's own class or a deleted owner), never members, codes or settings. `no-store`. 404 for an unknown or archived code; misses are limited to 60 per IP per hour in their own bucket (never the join limit, so a classroom that opened a stale link can still join), and every lookup counts toward 300 per IP per hour (429 `rate-limited`) |
| GET | `/api/classes/:id` | | member | `{class: ClassDetail}`: pending requests get `id, name, status, membership`; active members also `schedule, event, caseIds, boardToken`; admins also `admin: {ownerId, joinMode, joinCode, memberLimit, createdAt, updatedAt, boardIncludesAdmins}` |
| PATCH | `/api/classes/:id` | any of `{name, joinMode, schedule: {timezone, defaultCaseId, days}, event: {name, startsAt, endsAt, freezeAt, announcement}, caseIds, boardIncludesAdmins}` (up to 64 KB) | class admin | `{class}`; case ids must be published (400 `unknown-case`), the time zone valid, the event window sane. Every field of one call is checked first and then written in one record update, so the class Event form sets "tonight's event is case X" in one call (B-05): `event` plus `schedule` (the case on the event's date) plus, when the class has a case list without it, `caseIds` with the case added |
| POST | `/api/classes/:id/archive` | `{}` | owner | `{class}` |
| POST | `/api/classes/:id/restore` | `{}` | owner | `{class}` (409 `class-limit` if the owner is at the limit; the site admin may go past it) |
| POST | `/api/classes/:id/join-code/rotate` | `{}` | class admin | `{class}`; the old code stops working at once |
| POST | `/api/classes/:id/board-token/rotate` | `{}` | class admin | `{class}`; old board links stop working |
| GET | `/api/classes/:id/members` | | class admin | `{members: [{accountId, username, role, status, isOwner, joinedAt, decidedAt, banned}]}`; `banned` (additive, B-17) is true when the site owner banned the account (never the reason) |
| GET | `/api/classes/:id/progress?caseId=` | | class admin | `{generatedAt, caseId, players: AdminProgress[]}` (active members only; without `caseId` the server picks, #284) |
| GET | `/api/classes/:id/reset-requests` | | class admin | `{requests: [{accountId, username, createdAt, expiresAt, vouchedByMe}]}` (#254): open requests of the class's active members. No password or credential in it |
| POST | `/api/classes/:id/reset-requests/:accountId/vouch` | `{}` | active class admin (not the site owner) | `{request}`; idempotent; 404 unless the player is an active member with an open request |
| GET | `/api/classboard/:boardToken?caseId=` | | anyone with the token | `ClassBoardResponse` (public, CDN-cached; 404 when unknown, rotated or archived). Its `event.announcement` is always `null` (#228): the class's note is for its members, not for whoever holds the board link. |
| POST | `/api/classes/:id/members/:accountId/approve` | `{}` | class admin | `{member}` (idempotent) |
| POST | `/api/classes/:id/members/approve` | `{accountIds?}` (at most 1000) | class admin | `{approved: ClassMember[], skipped: string[]}` (#230): every pending request, or only the listed ones, in one call. Ids that aren't pending are skipped. The board's CDN copy is purged once |
| POST | `/api/classes/:id/transfer` | `{accountId}` | owner | `{class}` (#232): the class goes to an active co-admin (409 `not-co-admin` otherwise, `already-owner` for the owner), who needs room under their own class limit (409 `class-limit`). The old owner stays an admin and may then leave. Audited as `class.transfer` |
| GET | `/api/classes/:id/results.csv` | | class admin | `text/csv` (#232, no-store): one row per active member, `username, role, rank, total_score, stages_solved, cases_completed, first_bloods, score_<caseId>…`, by the board's rules over the class's cases (assigned, else every public case). Same reads as the board |
| POST | `/api/classes/:id/members/:accountId/remove` | `{}` | see the matrix | 204 (a removed account can join again with the code: rotate it to stop that) |
| POST | `/api/classes/:id/members/:accountId/role` | `{role: "member"\|"admin"}` | owner | `{member}`; active members only (409 `pending-member`) |
| POST | `/api/classes/:id/leave` | `{}` | member | 204; the owner can't leave (409 `owner-locked`): they archive instead |
| GET | `/api/admin/classes` | | site admin | `{classes: [{id, name, status, ownerId, joinMode, memberLimit, members, createdAt, ownerName, event}]}` (newest first; `ownerName` and `event` added by #185: the owner's username, null for `admin` or a deleted account, and the class event). One class listing, one read and one member listing per class, one read per distinct owner. The console fetches it on demand. |
| PUT | `/api/admin/classes/:id/limits` | `{memberLimit}` (1–1000) | site admin | `{class}` |
| PUT | `/api/admin/accounts/:id/class-limit` | `{classLimit}` (0–100, or null for the default 3) | site admin | `{accountId, classLimit}` |

**Permission matrix.** "Class admin" means the owner or an active co-admin. Pending members are members only
for viewing and leaving.

| Action | Owner | Co-admin | Member | Pending | Site admin | Non-member |
|---|---|---|---|---|---|---|
| View the class | full | full | member view | name only | full | 404 |
| Edit settings, list members, approve requests, rotate the code or the board token | yes | yes | 403 | 403 | yes | 404 |
| Archive, restore, transfer ownership | yes | 403 | 403 | 403 | yes | 404 |
| Remove a member or a pending request | yes | yes | 403 | 403 | yes | 404 |
| Remove a co-admin | yes | 403 | 403 | 403 | yes | 404 |
| Promote or demote | yes | 403 | 403 | 403 | yes | 404 |
| Remove or demote the owner | 409 | 409 (remove) / 403 (demote) | 403 | 403 | 409 | 404 |
| Leave | 409 | yes | yes | yes | 403 `admin` | 404 |
| Reset a member's password | never (only the site admin, through `/api/admin`) | never | never | never | yes | |

## Schedule ("incident of the day")

`Schedule = { timezone, defaultCaseId, days: {"YYYY-MM-DD": caseId}, lockToToday }`. "Today" is the
date in `timezone` (default `Asia/Jerusalem`). Today's case is `days[today] ?? defaultCaseId`: the daily card on
the home page shows it. Streaks don't depend on it (#212): a streak is consecutive days (in `timezone`) with at
least one solved stage of any case, and `streak.activeToday` in `UserStats` says whether today already counts.

**Players can always play every published case** (#180). `lockToToday` (schedule) and `enforceWindow` (event)
are deprecated: they stay in the stored records and the responses, but nothing enforces them, and the admin
panel no longer shows their checkboxes. The 403 codes `not-today` and `event-closed` are gone. The global event
(`config:event`) is the site announcement and the global event clock; its `freezeAt` still freezes the global
leaderboard. Classes count their own windows on their own boards (see Classes).

## Rules

- Stages are sequential: setup, then q1 to q6, then the debrief. Acting on a locked stage returns 403. Acting on a finished stage returns 409 `stale` with the current `progress` in the error body, except that re-answering a solved stage returns `correct:true` without re-scoring and re-revealing a revealed stage returns the current progress.
- **Safe writes (#202, #203).** The browser never re-sends a POST: only GETs are retried. When a write gets no response, the client re-reads `progress` and shows the server's state. Every paid action is safe to repeat: a hint carries `expectedHint` and a command reveal `expectedStage`, and a mismatch (another tab bought it, the first request did land) charges nothing and answers 409 `{error, code: "stale", progress}`. An identical repeated wrong answer is not counted again. Clients that omit the new fields behave as before. After each write the page shares the new progress with the player's other tabs (BroadcastChannel), and a tab that becomes visible again re-reads it (at most every 15 s).
- Score for a solved stage = `max(0, points - sum(cost of the first hintsRevealed hints))`. Points and hint costs come from the case JSON (copied into the secrets by `scripts/make_flags.py`).
- Rate limits: 5 wrong answers per account per question per 60 s; 8 failed logins per username and 60 per IP per 15 min; 100 sign-ups (and guest upgrades) per IP per hour and 30 new guests per IP per hour (classrooms share a NAT IP).
- Writes use optimistic concurrency (Blobs etags, up to 3 retries), so parallel requests for one player stay consistent.

## Storage

Rules for changing stored data, backups, restores and migrations: see `docs/DATA.md`.


One Netlify Blobs store, `incidentlab-v2`, with key prefixes: `account:`, `username:` (index),
`session:`, `progress:<caseId>:<accountId>`, `config:schedule`, `config:settings`, `config:event`,
`firstblood:<caseId>:<questionId>`, `audit:<iso>:<rand>`, `ratelimit:`, for classes `class:`, `classcode:`,
`classmember:`, `memberof:` and `eventprogress:` (#253), and for DB-stored cases `case:`,
`evidence:` and `upload:` (shapes in `docs/DATA.md`). Records written before scoring v2
still parse (new fields have defaults); stages solved before it keep their points. The pre-accounts store
`incidentlab-players` is no longer read.

## Environment

| Var | Meaning |
|---|---|
| `ADMIN_KEY` | Admin secret. If it is unset or shorter than 16 chars, every admin route returns 503 `admin disabled`. |
| `NETLIFY_USAGE_TOKEN` | Optional (#235): a Netlify personal access token, used server-side only to read the account's monthly usage for the owner overview, at most once an hour. Unset, the overview says "not configured" and points to `scripts/data.ts usage`. `NETLIFY_USAGE_SITE_ID` overrides the site id (Netlify sets `SITE_ID` in functions). |
| `INCIDENTLAB_STORE` | Set to `memory` to use the in-process stores, JSON and bytes (tests and local work; data is lost on restart). Otherwise Netlify Blobs. |

Answers, debriefs, hint texts, commands and points are read from the published case versions in Blobs (`case:<id>:v<n>:sealed`), refreshed at most once a minute per instance and at once after a publish on the instance that served it. `site/server/generated/secrets.json` (written by the pipeline) is a build artefact for the checks only: no runtime code imports it (`server/test/handler.test.ts` checks), and it must never be imported from `site/src`.

## Tests

- `cd site && npm run test:server`: node:test over the real router with the in-memory store.
- `node --experimental-strip-types tests/local-server.ts [port] [--seed-db-case] [--no-cases]`: the built site + API on http://localhost:8888 (in-memory store). At startup it uploads and publishes every `build/packages/*.case.zip` through the upload API, so the local store has every case; `--seed-db-case` adds the `db-demo` fixture case.
- `node tests/smoke-api.mjs <baseUrl> [adminKeyFile] [caseId]` and `node tests/load.mjs <baseUrl> [players] [adminKeyFile] [caseId]` against a running deployment.
