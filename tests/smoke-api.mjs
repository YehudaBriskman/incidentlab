#!/usr/bin/env node
// End-to-end API smoke test against a deployed IncidentLab (preview or prod).
// Usage: node tests/smoke-api.mjs <baseUrl> [adminKeyFile] [caseId=3am-outage] [--expect-version vX.Y.Z]
// --expect-version (#314): GET /api/version and the page's <meta name="build"> must both name that release tag
// (scripts/deploy.sh prints the command with the tag it just deployed).
// Reads plaintext answers from build/truth/all-answers.json (instructor machine only).
// Creates two throwaway accounts and deletes them at the end. Sign-up is limited to 20 per hour per IP,
// so one machine can smoke-test about 10 cases an hour; a 429 on "register" means wait, not a bug.
import { createSession, readAdminKey, readAllAnswers } from "./api-client.mjs";

const argv = process.argv.slice(2);
let expectVersion = null;
const positional = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--expect-version") expectVersion = argv[++i] ?? "";
  else if (a.startsWith("--expect-version=")) expectVersion = a.slice("--expect-version=".length);
  else positional.push(a);
}
if (expectVersion !== null) {
  expectVersion = expectVersion.startsWith("v") ? expectVersion : `v${expectVersion}`;
  if (!/^v\d+\.\d+\.\d+$/.test(expectVersion)) { console.error(`--expect-version wants a release tag like v1.2.3, got "${expectVersion}"`); process.exit(2); }
}
const base = (positional[0] ?? "").replace(/\/$/, "");
if (!base) { console.error("usage: smoke-api.mjs <baseUrl> [adminKeyFile] [caseId] [--expect-version vX.Y.Z]"); process.exit(2); }
const adminKey = readAdminKey(positional[1]);
const caseId = positional[2] ?? "3am-outage";
const answers = readAllAnswers()[caseId];
if (!answers) { console.error(`no answers for ${caseId}`); process.exit(2); }

let failures = 0;
const check = (name, ok, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`); if (!ok) failures++; };
const admin = createSession(base);
const adminCall = (method, path, body) => admin.call(method, path, { admin: adminKey, body });
const cases = (path) => `/api/cases/${caseId}${path}`;
const suffix = Math.random().toString(36).slice(2, 8);

// Static + security headers
const home = await fetch(base + "/");
check("home 200", home.status === 200);
check("CSP header present", (home.headers.get("content-security-policy") ?? "").includes("connect-src"));
const homeHtml = await (await fetch(base + "/")).text();
check("no secrets reference in html", !homeHtml.includes("secrets.json"));
// The running version (#314): public and CDN-cached; with --expect-version both it and the page's build stamp must
// name the release just deployed ("vX.Y.Z (sha)").
const versionRes = await fetch(`${base}/api/version`);
const version = versionRes.status === 200 ? await versionRes.json() : null;
check("version served (public, CDN-cached)", typeof version?.version === "string" && (versionRes.headers.get("cache-control") ?? "").startsWith("public"), `${versionRes.status} ${JSON.stringify(version)}`);
const buildMeta = /<meta name="build" content="([^"]*)"/.exec(homeHtml)?.[1] ?? null;
console.log(`      live: ${version?.version ?? "?"}, build ${version?.build ?? "not recorded"}, page ${buildMeta ?? "no build meta"}`);
if (expectVersion !== null) {
  check(`api version is ${expectVersion}`, version?.version === expectVersion, JSON.stringify(version));
  check(`page build stamp names ${expectVersion}`, buildMeta?.startsWith(`${expectVersion} (`) === true, String(buildMeta));
  check(`recorded deploy build names ${expectVersion}`, version?.build?.startsWith(`${expectVersion} (`) === true, String(version?.build));
}
const today = await admin.call("GET", "/api/today");
check("today lists the case as released", today.status === 200 && today.json?.releasedCaseIds?.includes(caseId), JSON.stringify(today.json?.releasedCaseIds));
// Case content and evidence come only from the content API and the location it names (#68).
const catalog = await (await fetch(`${base}/api/cases`)).json();
check("catalog lists the case", catalog?.cases?.some((c) => c.en?.id === caseId), JSON.stringify(catalog?.cases?.map((c) => c.en?.id)));
const contentRes = await fetch(`${base}/api/cases/${caseId}/content?lang=en`);
const content = contentRes.status === 200 ? await contentRes.json() : null;
check("case content served", content?.id === caseId && Array.isArray(content?.content?.questions), String(contentRes.status));
const hintTexts = (content?.content?.questions ?? []).flatMap((q) => (q.hints ?? []).filter((h) => "text" in h));
const commands = (content?.content?.toolbox ?? []).flatMap((s) => (s.items ?? []).filter((it) => "command" in it || "powershell" in it));
check("case content carries no paid content (hint texts, commands)", content !== null && hintTexts.length === 0 && commands.length === 0, `${hintTexts.length} hint texts, ${commands.length} commands`);
const notes = (content?.content?.questions ?? []).filter((q) => typeof q.successNote === "string" && q.successNote !== "");
check("case content carries no success notes (sealed, audit D-01)", content !== null && notes.length === 0, `${notes.length} notes`);
const location = content?.evidence;
check("content names its evidence location", typeof location?.filesBase === "string" && typeof location?.zip === "string", JSON.stringify(location));
const abs = (url) => new URL(url, base + "/").toString();
const zipHead = location ? await fetch(abs(location.zip), { method: "HEAD" }) : null;
check("evidence zip served", zipHead?.status === 200 && (zipHead.headers.get("content-disposition") ?? "").includes(`${caseId}-evidence.zip`), String(zipHead?.status));
check("explorer README served", location ? (await fetch(abs(location.filesBase + "README_FIRST.txt"))).status === 200 : false);
check("no static evidence on the site", (await fetch(`${base}/evidence/${caseId}-evidence.zip`, { method: "HEAD" })).headers.get("content-type")?.includes("zip") !== true);

// Accounts
const player = createSession(base);
const username = `smoke_${suffix}`;
check("XSS username rejected", (await player.call("POST", "/api/auth/register", { body: { username: "<script>x", password: "password1" } })).status === 400);
const reg = await player.call("POST", "/api/auth/register", { body: { username, password: "smoke-password-1" } });
check("register 201 + cookie", reg.status === 201 && player.hasCookie(), String(reg.status));
check("cookie is HttpOnly", /HttpOnly/i.test(reg.headers.get("set-cookie") ?? ""));
const accountId = reg.json?.account?.id;
check("duplicate username (other case) -> 409", (await createSession(base).call("POST", "/api/auth/register", { body: { username: username.toUpperCase(), password: "password1" } })).status === 409);
check("register returns a recovery code", /^[A-Z0-9]{5}(-[A-Z0-9]{5}){3}$/.test(reg.json?.recoveryCode ?? ""), "no code");
check("new account plays at once (open sign-up)", (await player.call("GET", cases("/progress"))).status === 200);
check("signed out -> 401", (await createSession(base).call("GET", "/api/me")).status === 401);
check("logout 204", (await player.call("POST", "/api/auth/logout", { body: {} })).status === 204);
check("after logout -> 401", (await player.call("GET", "/api/me")).status === 401);
check("wrong password -> 401", (await player.call("POST", "/api/auth/login", { body: { username, password: "nope-nope" } })).status === 401);
check("login 200", (await player.call("POST", "/api/auth/login", { body: { username, password: "smoke-password-1" } })).status === 200);

// Gameplay
check("progress 200", (await player.call("GET", cases("/progress"))).status === 200);
check("answer before setup -> 403", (await player.call("POST", cases("/answer"), { body: { questionId: "q1", answer: "x" } })).status === 403);
check("reveal-command unknown tool -> 404", (await player.call("POST", cases("/reveal-command"), { body: { toolId: "no-such-tool" } })).status === 404);
check("setup-done 200", (await player.call("POST", cases("/setup-done"), { body: {} })).status === 200);
const progressNow = (await player.call("GET", cases("/progress"))).json?.progress;
check("paid content hidden before payment", progressNow && Object.keys(progressNow.unlocked.commands).length === 0 && !progressNow.unlocked.hints.q1);
check("answer q2 out of order -> 403", (await player.call("POST", cases("/answer"), { body: { questionId: "q2", answer: answers.q2 } })).status === 403);
const wrong = await player.call("POST", cases("/answer"), { body: { questionId: "q1", answer: "definitely-wrong" } });
check("wrong answer rejected", wrong.status === 200 && wrong.json?.correct === false);
const hinted = await player.call("POST", cases("/hint"), { body: { questionId: "q1" } });
check("hint q1 returns its text", hinted.status === 200 && (hinted.json?.progress?.unlocked?.hints?.q1?.[0] ?? "").length > 10);

const q1 = await player.call("POST", cases("/answer"), { body: { questionId: "q1", answer: `  ${answers.q1} ` } });
check("q1 correct (whitespace-normalized)", q1.json?.correct === true);
const bd = q1.json?.progress?.stages?.q1?.breakdown;
check("q1 has a score breakdown (hint −cost, wrong −2)", bd && bd.hints < 0 && bd.wrong === -2 && bd.total === q1.json.progress.stages.q1.points, JSON.stringify(bd));
const rev = await player.call("POST", cases("/reveal"), { body: { questionId: "q2" } });
check("reveal q2 gives answer, 0 pts", rev.json?.progress?.stages?.q2?.revealedAnswer?.toLowerCase() === answers.q2.toLowerCase() && rev.json?.progress?.stages?.q2?.points === 0);
check("debrief locked before finish -> 403", (await player.call("GET", cases("/debrief"))).status === 403);
for (const q of ["q3", "q4", "q5", "q6"]) {
  const r = await player.call("POST", cases("/answer"), { body: { questionId: q, answer: answers[q].toUpperCase() } });
  check(`${q} correct (case-insensitive)`, r.json?.correct === true);
}
const deb = await player.call("GET", cases("/debrief"));
check("debrief unlocked", deb.status === 200 && (deb.json?.markdown ?? "").length > 500);
const stats = await player.call("GET", "/api/me/stats");
check("my stats count the completed case", stats.json?.stats?.cases?.find((c) => c.caseId === caseId)?.status === "completed");
const done = (await player.call("GET", cases("/progress"))).json?.progress;
check("every command free after completion", done && Object.keys(done.unlocked.commands).length > 5, String(Object.keys(done?.unlocked?.commands ?? {}).length));

// Paid command on a fresh case run (second account)

const second = createSession(base);
const reg2 = await second.call("POST", "/api/auth/register", { body: { username: `smoke2_${suffix}`, password: "password1" } });
await second.call("POST", cases("/setup-done"), { body: {} });
// A command is sold only on a stage that lists it, or on any stage when none does (audit D-02): pick one for q1.
const stageTools = (content?.content?.questions ?? []).flatMap((q) => q.stage?.tools ?? []);
const q1Tools = (content?.content?.questions ?? []).find((q) => q.id === "q1")?.stage?.tools ?? [];
const anyTool = Object.keys(done?.unlocked?.commands ?? {}).find((id) => q1Tools.includes(id) || !stageTools.includes(id));
const paid = await second.call("POST", cases("/reveal-command"), { body: { toolId: anyTool } });
check("reveal-command charges the active stage", paid.status === 200 && paid.json?.progress?.stages?.q1?.commandsRevealed === 1 && Boolean(paid.json?.progress?.unlocked?.commands?.[anyTool]));
check("re-reveal is free", (await second.call("POST", cases("/reveal-command"), { body: { toolId: anyTool } })).json?.progress?.stages?.q1?.commandsRevealed === 1);
let last = 0;
for (let i = 0; i < 6; i++) last = (await second.call("POST", cases("/answer"), { body: { questionId: "q1", answer: `wrong-${i}` } })).status;
check("6th wrong answer -> 429", last === 429, String(last));

// Public endpoints
check("leaderboard public", (await createSession(base).call("GET", `/api/leaderboard?caseId=${caseId}`)).status === 200);
check("event public", (await createSession(base).call("GET", "/api/event")).status === 200);
check("reserved username -> 409", (await createSession(base).call("POST", "/api/auth/register", { body: { username: "admin", password: "password1" } })).status === 409);

// Admin
const adminBrowser = createSession(base);
check("admin sign-in with the key", (await adminBrowser.call("POST", "/api/auth/login", { body: { username: "admin", password: adminKey } })).status === 200);
check("admin cookie opens admin routes", (await adminBrowser.call("GET", "/api/admin/audit?limit=5")).status === 200);
check("admin can't play", (await adminBrowser.call("GET", cases("/progress"))).status === 403);
await adminBrowser.call("POST", "/api/auth/logout", { body: {} });
check("admin no key -> 401", (await admin.call("GET", "/api/admin/accounts", { admin: "" })).status === 401);
check("admin wrong key -> 401", (await admin.call("GET", "/api/admin/accounts", { admin: "x".repeat(48) })).status === 401);
const live = await adminCall("GET", `/api/admin/progress?caseId=${caseId}`);
check("admin live view shows the finished player", live.status === 200 && live.json?.players?.some((p) => p.accountId === accountId && p.currentStage === "done"));
check("admin stats 200", (await adminCall("GET", "/api/admin/stats")).status === 200);
for (const id of [accountId, reg2.json?.account?.id]) check(`admin delete ${id}`, (await adminCall("DELETE", `/api/admin/accounts/${id}`)).status === 204);
check("deleted account's session -> 401", (await player.call("GET", "/api/me")).status === 401);

console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
process.exit(failures ? 1 : 0);
