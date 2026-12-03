// Sign in and keep a guest's progress (#227): POST /api/auth/login {mergeGuest: true} from a guest session moves the
// guest's progress to the account (per case the further-along record, never a lower score) and soft-deletes the guest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AccountResponseSchema, AnswerResponseSchema, LoginResponseSchema, ProgressResponseSchema, QUESTION_ORDER, UserStatsResponseSchema } from "../../shared/contract.ts";
import type { QuestionId } from "../../shared/contract.ts";
import { ProgressRecordSchema } from "../domain/types.ts";
import { InMemoryKvStore } from "../repositories/KvStore.ts";
import { guestRecordWins } from "../services/GuestService.ts";
import { createHarness, expectStatus } from "./helpers.ts";
import type { Client } from "./helpers.ts";

const PASSWORD = "hunter2hunter2";

type Harness = ReturnType<typeof createHarness>;

const register = async (harness: Harness, username: string, ip: string) => {
  const client = harness.client(ip);
  await expectStatus(client.call("/auth/register", { body: { username, password: PASSWORD } }), 201);
  return client;
};

const startGuest = async (harness: Harness, ip: string) => {
  const guest = harness.client(ip);
  const res = await guest.call("/guest", { body: {} });
  await expectStatus(res.clone(), 201);
  return { guest, account: (await guest.json(res, AccountResponseSchema)).account };
};

const ANSWERS: Record<string, (caseId: string) => string> = { q1: (c) => `${c}-a1`, q2: () => "a2", q3: () => "a3" };

/** Setup, then solves the given stages in order (each one the active stage when it is answered). */
const solve = async (client: Client, caseId: string, stages: readonly ("q1" | "q2" | "q3")[], opts: { hintOn?: "q1" } = {}) => {
  await expectStatus(client.call(`/cases/${caseId}/setup-done`, { body: {} }), 200);
  for (const q of stages) {
    if (opts.hintOn === q) await expectStatus(client.call(`/cases/${caseId}/hint`, { body: { questionId: q } }), 200);
    const answer = ANSWERS[q]?.(caseId) ?? "";
    const res = await client.json(await client.call(`/cases/${caseId}/answer`, { body: { questionId: q, answer } }), AnswerResponseSchema);
    assert.equal(res.correct, true);
  }
};

const progressOf = async (client: Client, caseId: string) =>
  (await client.json(await client.call(`/cases/${caseId}/progress`), ProgressResponseSchema)).progress;

const totalScore = async (client: Client): Promise<number> => (await client.json(await client.call("/me/stats"), UserStatsResponseSchema)).stats.totalScore;

const signInMerging = async (client: Client, username: string) => {
  const res = await client.call("/auth/login", { body: { username, password: PASSWORD, mergeGuest: true } });
  await expectStatus(res.clone(), 200);
  return client.json(res, LoginResponseSchema);
};

test("a guest signs in to an account with mergeGuest: the progress moves, the guest is gone and in the trash", async () => {
  const store = new InMemoryKvStore();
  const harness = createHarness({ store });
  await register(harness, "dana", "10.3.0.1");
  const { guest, account: guestAccount } = await startGuest(harness, "10.3.0.2");
  await solve(guest, "alpha", ["q1", "q2"]);
  const guestScore = (await progressOf(guest, "alpha")).score;
  assert.ok(guestScore > 0);

  const body = await signInMerging(guest, "dana");
  assert.equal(body.account.username, "dana");
  assert.deepEqual(body.merged, { cases: 1 });

  // The same browser is now dana, with the guest's run of alpha.
  const mine = await progressOf(guest, "alpha");
  assert.equal(mine.score, guestScore);
  assert.equal(mine.stages.q2?.status, "solved");
  assert.equal(await totalScore(guest), guestScore); // the score summary (the boards' source) followed

  // The guest is gone: account, progress and score summary; its trash entry can restore it for 7 days.
  assert.equal(await store.get(`account:${guestAccount.id}`), null);
  assert.equal((await store.listKeys("progress:")).filter((k) => k.endsWith(`:${guestAccount.id}`)).length, 0);
  assert.equal(await store.get(`score:${guestAccount.id}`), null);
  const trash = await store.listKeys("trash:");
  assert.equal(trash.length, 1);
  // The first blood the guest earned on q1 is dana's now.
  const fb = (await store.get("firstblood:alpha:q1"))?.data;
  assert.deepEqual((fb as { accountId: string }).accountId, body.account.id);
});

test("per case the further-along record wins, a merge never lowers a score, and the account's other cases are untouched", async () => {
  const store = new InMemoryKvStore();
  const harness = createHarness({ store });
  const dana = await register(harness, "dana", "10.3.1.1");
  // dana: alpha q1 clean (one stage, full points), beta q1 only, and a case the guest never played is left alone.
  await solve(dana, "alpha", ["q1"]);
  await solve(dana, "beta", ["q1"]);
  const danaAlpha = await progressOf(dana, "alpha");
  const danaBeta = await progressOf(dana, "beta");

  const { guest, account: guestAccount } = await startGuest(harness, "10.3.1.2");
  // alpha: the guest finished more stages (q1 with a hint, q2 revealed) but holds fewer points: dana's stays.
  await solve(guest, "alpha", ["q1"], { hintOn: "q1" });
  // A guest can't reveal through the API (C-12), so the revealed q2 (from before that rule) is written as stored.
  const key = `progress:alpha:${guestAccount.id}`;
  const stored = ProgressRecordSchema.parse((await store.get(key))?.data);
  const at = new Date().toISOString();
  stored.stages.q2 = { ...stored.stages.q2, status: "revealed", points: 0, revealedAnswer: "a2", finishedAt: at };
  stored.stages.q3 = { ...stored.stages.q3, status: "active", startedAt: at };
  await store.set(key, stored);
  const guestAlpha = await progressOf(guest, "alpha");
  assert.ok(guestAlpha.score < danaAlpha.score, "the fixture needs the guest behind on alpha");
  // beta: the guest is further along (q1, q2, q3): the guest's record replaces dana's.
  await solve(guest, "beta", ["q1", "q2", "q3"]);
  const guestBeta = await progressOf(guest, "beta");
  assert.ok(guestBeta.score > danaBeta.score);

  const body = await signInMerging(guest, "dana");
  assert.deepEqual(body.merged, { cases: 1 });
  const afterAlpha = await progressOf(guest, "alpha");
  const afterBeta = await progressOf(guest, "beta");
  assert.equal(afterAlpha.score, danaAlpha.score);
  assert.equal(afterAlpha.stages.q2?.status, "active"); // dana's own record, not the guest's revealed q2
  assert.equal(afterBeta.score, guestBeta.score);
  assert.equal(afterBeta.stages.q3?.status, "solved");
  assert.equal(await totalScore(guest), danaAlpha.score + guestBeta.score);
  // dana's replaced beta record went to the trash too (next to the guest's own entry).
  assert.equal((await store.listKeys("trash:")).length, 2);
});

test("the merge rule: more stages first, then the higher score, never fewer points", () => {
  const record = (stages: Partial<Record<QuestionId, { status: "solved" | "revealed" | "active"; points: number }>>) =>
    ProgressRecordSchema.parse({
      accountId: "x", caseId: "alpha", startedAt: "2026-01-01T00:00:00Z", lastSeenAt: "2026-01-01T00:00:00Z", setupDoneAt: "2026-01-01T00:00:00Z", completedAt: null,
      stages: Object.fromEntries(
        QUESTION_ORDER.map((q) => [q, { status: "locked", points: 0, ...stages[q], startedAt: null, finishedAt: null, hintsRevealed: 0, wrongAttempts: 0, revealedAnswer: null }]),
      ),
      wrongAnswerTimestamps: {},
    });
  const one = record({ q1: { status: "solved", points: 100 } });
  assert.equal(guestRecordWins(one, null), true);
  assert.equal(guestRecordWins(one, one), false); // a tie keeps the account's
  assert.equal(guestRecordWins(record({ q1: { status: "solved", points: 100 }, q2: { status: "solved", points: 90 } }), one), true);
  assert.equal(guestRecordWins(record({ q1: { status: "solved", points: 120 } }), one), true);
  assert.equal(guestRecordWins(record({ q1: { status: "solved", points: 50 }, q2: { status: "revealed", points: 0 } }), one), false);
});

test("only a guest session merges: a signed-in user or a visitor with mergeGuest just signs in", async () => {
  const store = new InMemoryKvStore();
  const harness = createHarness({ store });
  const alice = await register(harness, "alice", "10.3.2.1");
  await register(harness, "bob", "10.3.2.2");
  await solve(alice, "alpha", ["q1"]);
  const aliceScore = await totalScore(alice);

  // alice's browser signs in as bob asking for a merge: nothing of alice's moves.
  const body = await signInMerging(alice, "bob");
  assert.equal(body.account.username, "bob");
  assert.equal(body.merged, undefined);
  assert.equal(await totalScore(alice), 0); // this browser is bob now, with bob's (empty) progress
  const again = harness.client("10.3.2.1");
  await expectStatus(again.call("/auth/login", { body: { username: "alice", password: PASSWORD } }), 200);
  assert.equal(await totalScore(again), aliceScore);

  // A visitor with no session: an ordinary sign-in.
  const visitor = harness.client("10.3.2.3");
  assert.equal((await signInMerging(visitor, "bob")).merged, undefined);
});

test("a wrong password moves nothing and keeps the guest", async () => {
  const store = new InMemoryKvStore();
  const harness = createHarness({ store });
  await register(harness, "dana", "10.3.3.1");
  const { guest, account } = await startGuest(harness, "10.3.3.2");
  await solve(guest, "alpha", ["q1"]);
  await expectStatus(guest.call("/auth/login", { body: { username: "dana", password: "wrong-password", mergeGuest: true } }), 401, "bad-credentials");
  assert.ok(await store.get(`account:${account.id}`));
  assert.ok((await progressOf(guest, "alpha")).score > 0); // still the guest, still its progress
  assert.equal((await store.listKeys("trash:")).length, 0);
});

test("the old guest session ends with the merge", async () => {
  const harness = createHarness();
  await register(harness, "dana", "10.3.4.1");
  const { guest } = await startGuest(harness, "10.3.4.2");
  const oldCookie = guest.cookie();
  await signInMerging(guest, "dana");
  const res = await harness.app.handle(new Request("http://localhost/api/me", { headers: { cookie: `il_session=${oldCookie ?? ""}` } }), "10.3.4.2");
  assert.equal(res.status, 401);
});
