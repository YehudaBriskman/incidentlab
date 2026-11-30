// Class tools for teachers and members (#230, #231, #232, #284): approve-all, the board without its admins,
// ownership transfer, the results CSV, the class glance in GET /api/classes and the Live default case.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  AdminProgressResponseSchema,
  ApproveClassMembersResponseSchema,
  ClassBoardResponseSchema,
  ClassesResponseSchema,
  ClassMembersResponseSchema,
  ClassResponseSchema,
} from "../../shared/contract.ts";
import type { ClassBoardResponse, ClassDetail } from "../../shared/contract.ts";
import { InMemoryKvStore } from "../repositories/KvStore.ts";
import type { KvStore } from "../repositories/KvStore.ts";
import { generateAccountId, sha256Hex } from "../services/crypto.ts";
import { createHarness, expectStatus } from "./helpers.ts";

type Harness = ReturnType<typeof createHarness>;
type Init = { method?: string; body?: unknown };
type Player = { id: string; username: string; call(path: string, init?: Init): Promise<Response> };

const START = Date.parse("2026-12-01T10:00:00Z");

const setup = () => {
  const kv = new InMemoryKvStore();
  let nowMs = START;
  const harness = createHarness({ store: kv, now: () => new Date(nowMs) });
  const anonymous = (path: string): Promise<Response> => harness.app.handle(new Request(`http://localhost/api${path}`), "10.9.9.9");
  const at = (iso: string): void => {
    nowMs = Date.parse(iso);
  };
  return { kv, harness, anonymous, at, seed: (username: string) => seedPlayer(kv, harness, username) };
};

/** An approved player written straight into the store with a live session (no scrypt, so tests stay fast). */
const seedPlayer = async (kv: KvStore, harness: Harness, username: string): Promise<Player> => {
  const id = generateAccountId();
  const token = randomBytes(32).toString("base64url");
  const nowIso = new Date(START).toISOString();
  await kv.set(`account:${id}`, {
    id, username, usernameKey: username.toLowerCase(), passwordHash: "x", status: "approved", sessionEpoch: 0,
    createdAt: nowIso, decidedAt: nowIso, lastSeenAt: nowIso, lastLoginAt: null,
  });
  await kv.set(`session:${sha256Hex(token)}`, { role: "player", accountId: id, epoch: 0, createdAt: nowIso, expiresAt: "2099-01-01T00:00:00.000Z" });
  return {
    id,
    username,
    call: (path, init = {}) =>
      harness.app.handle(
        new Request(`http://localhost/api${path}`, {
          method: init.method ?? (init.body === undefined ? "GET" : "POST"),
          headers: { cookie: `il_session=${token}`, ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
          body: init.body === undefined ? undefined : JSON.stringify(init.body),
        }),
        `10.3.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
      ),
  };
};

const ok = async (res: Response | Promise<Response>): Promise<Response> => {
  const r = await res;
  assert.ok(r.ok, `${r.status} ${await r.clone().text()}`);
  return r;
};
const detailOf = async (res: Response | Promise<Response>): Promise<ClassDetail> => ClassResponseSchema.parse(await (await ok(res)).json()).class;
const boardOf = async (res: Response | Promise<Response>): Promise<ClassBoardResponse> => ClassBoardResponseSchema.parse(await (await ok(res)).json());
const names = (board: ClassBoardResponse): string[] => board.entries.map((e) => e.username);
const classOf = async (owner: Player): Promise<ClassDetail & { code: string; token: string }> => {
  const detail = await detailOf(owner.call("/classes", { body: { name: "Night shift" } }));
  assert.ok(detail.admin && detail.boardToken);
  return { ...detail, code: detail.admin.joinCode, token: detail.boardToken };
};
const join = (player: Player, code: string): Promise<void> => expectStatus(player.call("/classes/join", { body: { code } }), 200);
const solveQ1 = async (player: Player, caseId = "alpha"): Promise<void> => {
  await expectStatus(player.call(`/cases/${caseId}/setup-done`, { body: {} }), 200);
  await expectStatus(player.call(`/cases/${caseId}/answer`, { body: { questionId: "q1", answer: `${caseId}-a1` } }), 200);
};

test("approve all: one call approves every pending request; a list approves only those, stale ids are skipped", async () => {
  const { seed } = setup();
  const [ada, bob, cat, dan, eve] = await Promise.all(["Ada", "Bob", "Cat", "Dan", "Eve"].map((n) => seed(n)));
  if (!ada || !bob || !cat || !dan || !eve) throw new Error("seed failed");
  const klass = await classOf(ada);
  await detailOf(ada.call(`/classes/${klass.id}`, { method: "PATCH", body: { joinMode: "approval" } }));
  for (const p of [bob, cat, dan]) await join(p, klass.code);
  await join(eve, klass.code);
  await expectStatus(eve.call(`/classes/${klass.id}/members/approve`, { body: {} }), 403, "not-class-admin");

  // Only the ticked ones: Bob, plus an id that never asked and Ada (already active).
  const some = ApproveClassMembersResponseSchema.parse(await (await ok(ada.call(`/classes/${klass.id}/members/approve`, { body: { accountIds: [bob.id, "NoSuchAcct12", ada.id] } }))).json());
  assert.deepEqual(some.approved.map((m) => m.username), ["Bob"]);
  assert.deepEqual(some.skipped.sort(), ["NoSuchAcct12", ada.id].sort());

  // Everyone else at once.
  const all = ApproveClassMembersResponseSchema.parse(await (await ok(ada.call(`/classes/${klass.id}/members/approve`, { body: {} }))).json());
  assert.deepEqual(all.approved.map((m) => m.username).sort(), ["Cat", "Dan", "Eve"]);
  assert.ok(all.approved.every((m) => m.status === "active" && m.decidedAt !== null));
  const members = ClassMembersResponseSchema.parse(await (await ok(ada.call(`/classes/${klass.id}/members`))).json()).members;
  assert.ok(members.every((m) => m.status === "active"), "no request is left");
  // Nothing pending: an empty answer, not an error.
  const none = ApproveClassMembersResponseSchema.parse(await (await ok(ada.call(`/classes/${klass.id}/members/approve`, { body: {} }))).json());
  assert.deepEqual(none, { approved: [], skipped: [] });
});

test("the class board leaves its admins off by default (no rank, no first blood); the toggle brings them back", async () => {
  const { seed, anonymous, at } = setup();
  const [ada, bob, cat] = await Promise.all(["Ada", "Bob", "Cat"].map((n) => seed(n)));
  if (!ada || !bob || !cat) throw new Error("seed failed");
  const klass = await classOf(ada);
  assert.equal(klass.admin?.boardIncludesAdmins, false);
  for (const p of [bob, cat]) await join(p, klass.code);
  await ok(ada.call(`/classes/${klass.id}/members/${cat.id}/role`, { body: { role: "admin" } })); // a co-admin
  at("2026-12-01T11:00:00Z");
  await solveQ1(ada); // the teacher solves first
  at("2026-12-01T11:05:00Z");
  await solveQ1(bob);
  at("2026-12-01T11:10:00Z");
  await solveQ1(cat);

  const board = await boardOf(anonymous(`/classboard/${klass.token}`));
  assert.deepEqual(names(board), ["Bob"], "the owner and the co-admin are not ranked");
  assert.equal(board.entries[0]?.firstBloods, 1, "Bob is the class's first solver once admins don't count");

  const on = await detailOf(ada.call(`/classes/${klass.id}`, { method: "PATCH", body: { boardIncludesAdmins: true } }));
  assert.equal(on.admin?.boardIncludesAdmins, true);
  const withAdmins = await boardOf(anonymous(`/classboard/${klass.token}`));
  assert.deepEqual(names(withAdmins).sort(), ["Ada", "Bob", "Cat"]);
  assert.equal(withAdmins.entries.find((e) => e.username === "Ada")?.firstBloods, 1);
  assert.equal(withAdmins.entries.find((e) => e.username === "Bob")?.firstBloods, 0);
  // Plain members can't flip it.
  await expectStatus(bob.call(`/classes/${klass.id}`, { method: "PATCH", body: { boardIncludesAdmins: false } }), 403, "not-class-admin");
});

test("transfer: the owner hands the class to an active co-admin, who must have room; the old owner stays an admin", async () => {
  const { seed, harness } = setup();
  const [ada, bob, cat] = await Promise.all(["Ada", "Bob", "Cat"].map((n) => seed(n)));
  if (!ada || !bob || !cat) throw new Error("seed failed");
  const klass = await classOf(ada);
  for (const p of [bob, cat]) await join(p, klass.code);
  const transfer = (by: Player, accountId: string): Promise<Response> => by.call(`/classes/${klass.id}/transfer`, { body: { accountId } });

  await expectStatus(transfer(ada, bob.id), 409, "not-co-admin"); // a plain member
  await ok(ada.call(`/classes/${klass.id}/members/${bob.id}/role`, { body: { role: "admin" } }));
  await expectStatus(transfer(bob, cat.id), 403, "not-class-owner"); // co-admins can't
  await expectStatus(transfer(ada, ada.id), 409, "already-owner");

  // Bob may own no more classes: the transfer is refused.
  await expectStatus(harness.admin(`/admin/accounts/${bob.id}/class-limit`, { method: "PUT", body: { classLimit: 0 } }), 200);
  await expectStatus(transfer(ada, bob.id), 409, "class-limit");
  await expectStatus(harness.admin(`/admin/accounts/${bob.id}/class-limit`, { method: "PUT", body: { classLimit: null } }), 200);

  const after = await detailOf(transfer(ada, bob.id));
  assert.deepEqual(after.membership, { role: "admin", status: "active", isOwner: false }, "Ada's own view: a co-admin now");
  assert.equal(after.admin?.ownerId, bob.id);
  const members = ClassMembersResponseSchema.parse(await (await ok(bob.call(`/classes/${klass.id}/members`))).json()).members;
  assert.deepEqual(members.filter((m) => m.isOwner).map((m) => m.username), ["Bob"], "exactly one owner");
  assert.equal(members.find((m) => m.username === "Ada")?.role, "admin");
  // The new owner can archive; the old one can't any more, and may now leave.
  await expectStatus(ada.call(`/classes/${klass.id}/archive`, { body: {} }), 403, "not-class-owner");
  const mine = ClassesResponseSchema.parse(await (await ok(bob.call("/classes"))).json()).classes;
  assert.equal(mine[0]?.membership?.isOwner, true);
  await expectStatus(ada.call(`/classes/${klass.id}/leave`, { body: {} }), 204);
});

test("results CSV: every active member, the board's rules per case, admins listed without a rank; class admins only", async () => {
  const { seed, at } = setup();
  const [ada, bob, cat, dan] = await Promise.all(["Ada", "Bob", "Cat", "=Dan"].map((n) => seed(n)));
  if (!ada || !bob || !cat || !dan) throw new Error("seed failed");
  const klass = await classOf(ada);
  for (const p of [bob, cat, dan]) await join(p, klass.code);
  await detailOf(ada.call(`/classes/${klass.id}`, { method: "PATCH", body: { caseIds: ["alpha", "beta"] } }));
  at("2026-12-01T11:00:00Z");
  await solveQ1(ada);
  at("2026-12-01T11:05:00Z");
  await solveQ1(bob);
  await solveQ1(bob, "beta");
  at("2026-12-01T11:10:00Z");
  await solveQ1(cat);

  await expectStatus(bob.call(`/classes/${klass.id}/results.csv`), 403, "not-class-admin");
  const res = await ok(ada.call(`/classes/${klass.id}/results.csv`));
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(res.headers.get("content-type") ?? "", /^text\/csv/);
  assert.match(res.headers.get("content-disposition") ?? "", /attachment; filename="class-results-/);
  const lines = (await res.text()).trimEnd().split("\r\n");
  assert.equal(lines[0], "username,role,rank,total_score,stages_solved,cases_completed,first_bloods,score_alpha,score_beta");
  const rows = lines.slice(1).map((line) => line.split(","));
  assert.deepEqual(rows.map((r) => r[0]), ["Bob", "Cat", "Ada", "'=Dan"], "ranked first, then the rest; formulas neutralised");
  const [bobRow, catRow, adaRow, danRow] = rows;
  assert.ok(bobRow && catRow && adaRow && danRow);
  assert.deepEqual(bobRow.slice(1, 3), ["member", "1"]);
  assert.equal(bobRow[4], "2");
  assert.equal(bobRow[6], "2", "Bob is the class's first solver of both (Ada doesn't count)");
  assert.equal(Number(bobRow[3]), Number(bobRow[7]) + Number(bobRow[8]), "the total is the sum of the cases");
  assert.equal(catRow[2], "2");
  assert.equal(catRow[8], "0");
  assert.deepEqual(adaRow.slice(1, 3), ["admin", ""], "admins are listed, unranked");
  assert.equal(adaRow[6], "0");
  assert.deepEqual(danRow.slice(2, 5), ["", "0", "0"], "a member with nothing counted");
});

test("GET /api/classes carries each active class's event, assigned cases and today's case (no detail call needed)", async () => {
  const { seed, at } = setup();
  const [ada, bob, cat] = await Promise.all(["Ada", "Bob", "Cat"].map((n) => seed(n)));
  if (!ada || !bob || !cat) throw new Error("seed failed");
  const klass = await classOf(ada);
  await join(bob, klass.code);
  const event = { name: "Thursday night", startsAt: "2026-12-01T18:00:00Z", endsAt: "2026-12-01T20:00:00Z", freezeAt: null, announcement: { text: "Bring coffee", level: "info" as const } };
  await detailOf(ada.call(`/classes/${klass.id}`, {
    method: "PATCH",
    body: { caseIds: ["beta"], event, schedule: { timezone: "Asia/Jerusalem", defaultCaseId: "alpha", days: { "2026-12-02": "beta" } } },
  }));
  // A pending request gets no glance.
  const other = await classOf(cat);
  await detailOf(cat.call(`/classes/${other.id}`, { method: "PATCH", body: { joinMode: "approval" } }));
  await join(bob, other.code);

  // 23:30 UTC on Dec 1 is already Dec 2 in Jerusalem: the class's own day decides.
  at("2026-12-01T23:30:00Z");
  const list = ClassesResponseSchema.parse(await (await ok(bob.call("/classes"))).json()).classes;
  const mine = list.find((c) => c.id === klass.id);
  const detail = await detailOf(bob.call(`/classes/${klass.id}`));
  assert.ok(detail.boardToken, "an active member gets the board token");
  // #245: the glance carries the same board token, so My stats reads each class board without a detail call
  assert.deepEqual(mine?.glance, { event: { ...event, announcement: { ...event.announcement, textHe: "", audience: "everyone", classId: null, caseId: null } }, caseIds: ["beta"], today: { date: "2026-12-02", caseId: "beta" }, boardToken: detail.boardToken });
  assert.equal(list.find((c) => c.id === other.id)?.glance, undefined, "pending: summary only");
  at("2026-12-03T12:00:00Z");
  const later = ClassesResponseSchema.parse(await (await ok(bob.call("/classes"))).json()).classes.find((c) => c.id === klass.id);
  assert.deepEqual(later?.glance?.today, { date: "2026-12-03", caseId: "alpha" }, "the default case on other days");
  // An archived class gets no glance either.
  await detailOf(ada.call(`/classes/${klass.id}/archive`, { body: {} }));
  assert.equal(ClassesResponseSchema.parse(await (await ok(bob.call("/classes"))).json()).classes.find((c) => c.id === klass.id)?.glance, undefined);
});

test("Live without a case opens on the live event's case: the one most event runs are on", async () => {
  const { seed, at } = setup();
  const [ada, bob, cat] = await Promise.all(["Ada", "Bob", "Cat"].map((n) => seed(n)));
  if (!ada || !bob || !cat) throw new Error("seed failed");
  const klass = await classOf(ada);
  for (const p of [bob, cat]) await join(p, klass.code);
  await detailOf(ada.call(`/classes/${klass.id}`, {
    method: "PATCH",
    body: {
      caseIds: ["alpha", "beta"],
      schedule: { timezone: "UTC", defaultCaseId: "alpha", days: {} },
      event: { name: "Night", startsAt: "2026-12-01T18:00:00Z", endsAt: "2026-12-01T20:00:00Z", freezeAt: null, announcement: null },
    },
  }));
  const liveCase = async (): Promise<string> => AdminProgressResponseSchema.parse(await (await ok(ada.call(`/classes/${klass.id}/progress`))).json()).caseId;
  assert.equal(await liveCase(), "alpha", "before the event: the case of the day");
  at("2026-12-01T18:30:00Z");
  assert.equal(await liveCase(), "alpha", "a live event with no runs yet: still the case of the day");
  for (const p of [bob, cat]) await expectStatus(p.call("/cases/beta/setup-done", { body: { run: { classId: klass.id } } }), 200);
  assert.equal(await liveCase(), "beta", "the event's case");
});
