// In-app notices (#233) and targeted announcements (#228).
// Notices: the inbox rides on GET /api/session (no request of its own), is capped, expires after 60 days, and each
// decision about a player creates one. Announcements: an audience and a case scope; the public, CDN-cached
// /api/event never carries one meant for signed-in players or a class, and the class board never carries the class's.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AuthResponseSchema,
  ClassBoardResponseSchema,
  ClassJoinResponseSchema,
  ClassResponseSchema,
  EventResponseSchema,
  NOTICE_CAP,
  NoticesResponseSchema,
  SessionResponseSchema,
} from "../../shared/contract.ts";
import type { LiveEvent } from "../../shared/contract.ts";
import { uploadCasePackage } from "../../shared/upload-client.ts";
import type { UploadTransport } from "../../shared/upload-client.ts";
import { InMemoryByteStore } from "../repositories/ByteStore.ts";
import { InMemoryKvStore } from "../repositories/KvStore.ts";
import { createRepositories } from "../repositories/repositories.ts";
import { createApp } from "../router.ts";
import { createAccountHygiene } from "../services/AccountHygieneService.ts";
import { NoticeService } from "../services/NoticeService.ts";
import { ADMIN_KEY, SECRETS, expectStatus } from "./helpers.ts";
import { build, fixture } from "./package-fixture.ts";

const DAY = 24 * 60 * 60 * 1000;
const PASSWORD = "password-123";

/** Counts key listings by prefix, so a test can check the session call lists nothing for an empty inbox. */
class CountingStore extends InMemoryKvStore {
  readonly listings: string[] = [];
  override listKeys(prefix: string): Promise<string[]> {
    this.listings.push(prefix);
    return super.listKeys(prefix);
  }
}

const setup = () => {
  const kv = new CountingStore();
  let nowMs = Date.parse("2026-11-28T12:00:00Z");
  const app = createApp({ store: kv, bytes: new InMemoryByteStore(), staticSecrets: SECRETS, adminKey: () => ADMIN_KEY, now: () => new Date(nowMs) });
  let ip = 0;
  const transport = (cookie: string | null, key = false): UploadTransport => (path, init) =>
    app.handle(
      new Request(`http://localhost${path}`, {
        method: init.method,
        headers: { ...init.headers, ...(key ? { "x-admin-key": ADMIN_KEY } : {}), ...(cookie ? { cookie: `il_session=${cookie}` } : {}) },
        ...(init.body === undefined ? {} : { body: init.body }),
      }),
      `10.2.${ip++ % 250}.1`,
    );
  const call = (send: UploadTransport, path: string, method = "GET", body?: unknown): Promise<Response> =>
    send(path, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const admin = transport(null, true);
  const anonymous = transport(null);
  const cookieOf = (res: Response): string => {
    const cookie = /il_session=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")?.[1];
    assert.ok(cookie);
    return cookie;
  };
  const account = async (username: string): Promise<{ id: string; send: UploadTransport }> => {
    const res = await call(anonymous, "/api/auth/register", "POST", { username, password: PASSWORD });
    assert.equal(res.status, 201, await res.clone().text());
    const send = transport(cookieOf(res));
    return { id: AuthResponseSchema.parse(await res.json()).account.id, send };
  };
  const guest = async (): Promise<UploadTransport> => {
    const res = await call(anonymous, "/api/guest", "POST", {});
    assert.equal(res.status, 201, await res.clone().text());
    return transport(cookieOf(res));
  };
  const session = async (send: UploadTransport) => SessionResponseSchema.parse(await (await call(send, "/api/session")).json());
  const createClass = async (owner: UploadTransport, name: string, approval = false) => {
    const created = ClassResponseSchema.parse(await (await call(owner, "/api/classes", "POST", { name })).json()).class;
    if (approval) await expectStatus(call(owner, `/api/classes/${created.id}`, "PATCH", { joinMode: "approval" }), 200);
    assert.ok(created.admin);
    return { id: created.id, code: created.admin.joinCode, boardToken: created.boardToken ?? "" };
  };
  const join = async (send: UploadTransport, code: string) => ClassJoinResponseSchema.parse(await (await call(send, "/api/classes/join", "POST", { code })).json()).class;
  const at = (ms: number): void => void (nowMs = ms);
  const advance = (ms: number): void => void (nowMs += ms);
  const clock = (): Date => new Date(nowMs);
  return { kv, app, admin, anonymous, call, account, guest, session, createClass, join, at, advance, clock };
};

type Setup = ReturnType<typeof setup>;

/** A teacher's approval-mode class with one pending student. */
const pendingStudent = async (s: Setup) => {
  const teacher = await s.account("teacher_t");
  const student = await s.account("student_s");
  const cls = await s.createClass(teacher.send, "Night shift", true);
  assert.equal((await s.join(student.send, cls.code)).membership?.status, "pending");
  return { teacher, student, cls };
};

// ---- notices: the lifecycle -----------------------------------------------------------------------------------

test("an account with no notice: the session call answers an empty inbox without listing notice: keys", async () => {
  const s = setup();
  const player = await s.account("quiet_q");
  s.kv.listings.length = 0;
  const body = await s.session(player.send);
  assert.deepEqual(body.notices, { unread: 0, items: [] });
  assert.ok(!s.kv.listings.some((p) => p.startsWith("notice:")), `listed ${s.kv.listings.join(", ")}`);
  // the anonymous probe and a guest get an empty inbox too
  assert.deepEqual((await s.session(s.anonymous)).notices, { unread: 0, items: [] });
  assert.deepEqual((await s.session(await s.guest())).notices, { unread: 0, items: [] });
});

test("a teacher approves a join: the student's session carries the unread notice; mark all read; it expires after 60 days", async () => {
  const s = setup();
  const { teacher, student, cls } = await pendingStudent(s);
  await expectStatus(s.call(teacher.send, `/api/classes/${cls.id}/members/${student.id}/approve`, "POST", {}), 200);

  const first = await s.session(student.send);
  assert.equal(first.notices.unread, 1);
  assert.equal(first.notices.items.length, 1);
  const notice = first.notices.items[0];
  assert.equal(notice?.kind, "class-join-approved");
  assert.equal(notice?.className, "Night shift");
  assert.equal(notice?.classId, cls.id);
  assert.equal(notice?.read, false);
  assert.equal((await s.session(teacher.send)).notices.unread, 0, "only the student is told");
  // approving an active member again tells nobody twice
  await expectStatus(s.call(teacher.send, `/api/classes/${cls.id}/members/${student.id}/approve`, "POST", {}), 200);
  assert.equal((await s.session(student.send)).notices.items.length, 1);

  s.advance(60_000);
  const read = NoticesResponseSchema.parse(await (await s.call(student.send, "/api/me/notices/read", "POST", {})).json()).notices;
  assert.equal(read.unread, 0);
  assert.equal(read.items[0]?.read, true);
  assert.equal((await s.session(student.send)).notices.unread, 0, "read stays read");
  await expectStatus(s.call(s.anonymous, "/api/me/notices/read", "POST", {}), 401);

  // a newer notice is unread again, the old one stays read
  s.advance(60_000);
  await expectStatus(s.call(teacher.send, `/api/classes/${cls.id}/members/${student.id}/remove`, "POST", {}), 204);
  const other = await s.createClass(teacher.send, "Day shift", true);
  await s.join(student.send, other.code);
  await expectStatus(s.call(teacher.send, `/api/classes/${other.id}/members/approve`, "POST", {}), 200);
  const both = (await s.session(student.send)).notices;
  assert.deepEqual(both.items.map((n) => [n.className, n.read]), [["Day shift", false], ["Night shift", true]], "newest first");
  assert.equal(both.unread, 1);

  // 60 days on, both are gone from the session (and the listing is skipped), and the weekly sweep deletes them
  s.advance(61 * DAY);
  assert.deepEqual((await s.session(student.send)).notices, { unread: 0, items: [] });
  const hygiene = createAccountHygiene(s.kv, s.clock);
  assert.equal((await hygiene.run({ apply: false })).expiredNotices, 2);
  assert.equal((await hygiene.run({ apply: true })).expiredNotices, 2);
  assert.deepEqual(await s.kv.listKeys(`notice:${student.id}:`), []);
});

test("the inbox is capped: the oldest notices go once an account has more than NOTICE_CAP", async () => {
  const s = setup();
  const player = await s.account("busy_b");
  const notices = new NoticeService({ repos: createRepositories(s.kv), now: s.clock });
  for (let i = 0; i < NOTICE_CAP + 5; i++) {
    s.advance(1000);
    await notices.notify(player.id, { kind: "author-access-declined", note: `n${i}` });
  }
  assert.equal((await s.kv.listKeys(`notice:${player.id}:`)).length, NOTICE_CAP);
  const inbox = (await s.session(player.send)).notices;
  assert.equal(inbox.items.length, NOTICE_CAP);
  assert.equal(inbox.unread, NOTICE_CAP);
  assert.equal(inbox.items[0]?.note, `n${NOTICE_CAP + 4}`, "newest first");
  assert.equal(inbox.items.at(-1)?.note, "n5", "the five oldest were dropped");
  // guests and unknown accounts never get one
  await notices.notify("AAAAAAAAAAAA", { kind: "author-access-declined" });
  assert.deepEqual(await s.kv.listKeys("notice:AAAAAAAAAAAA:"), []);
});

// ---- notices: every decision that creates one -----------------------------------------------------------------

test("a declined join request (a pending member removed) tells the player; removing an active member does not", async () => {
  const s = setup();
  const { teacher, student, cls } = await pendingStudent(s);
  await expectStatus(s.call(teacher.send, `/api/classes/${cls.id}/members/${student.id}/remove`, "POST", {}), 204);
  const items = (await s.session(student.send)).notices.items;
  assert.deepEqual(items.map((n) => [n.kind, n.className, n.classId]), [["class-join-declined", "Night shift", null]]);

  const open = await s.createClass(teacher.send, "Open class");
  const member = await s.account("member_m");
  await s.join(member.send, open.code);
  await expectStatus(s.call(teacher.send, `/api/classes/${open.id}/members/${member.id}/remove`, "POST", {}), 204);
  assert.deepEqual((await s.session(member.send)).notices.items, []);
});

test("approving every pending request at once tells each player", async () => {
  const s = setup();
  const teacher = await s.account("teacher_t");
  const cls = await s.createClass(teacher.send, "Bulk", true);
  const a = await s.account("aa_player");
  const b = await s.account("bb_player");
  await s.join(a.send, cls.code);
  await s.join(b.send, cls.code);
  await expectStatus(s.call(teacher.send, `/api/classes/${cls.id}/members/approve`, "POST", {}), 200);
  for (const p of [a, b]) assert.deepEqual((await s.session(p.send)).notices.items.map((n) => n.kind), ["class-join-approved"]);
});

test("a case review tells the author: rejected with the note, then approved", async () => {
  const s = setup();
  const dana = await s.account("dana_author");
  await expectStatus(s.call(s.admin, `/api/admin/accounts/${dana.id}/role`, "PUT", { role: "author" }), 200);
  await uploadCasePackage(await build(fixture("dana-case")), { send: dana.send, sleep: () => Promise.resolve(), publish: true });
  await expectStatus(s.call(dana.send, "/api/author/cases/dana-case/submit-review", "POST", {}), 200);
  await expectStatus(s.call(s.admin, "/api/admin/cases/dana-case/review", "POST", { decision: "reject", note: "Question 3 is ambiguous." }), 200);
  s.advance(1000);
  await expectStatus(s.call(dana.send, "/api/author/cases/dana-case/submit-review", "POST", {}), 200);
  await expectStatus(s.call(s.admin, "/api/admin/cases/dana-case/review", "POST", { decision: "approve", note: null }), 200);
  const items = (await s.session(dana.send)).notices.items;
  assert.deepEqual(items.map((n) => [n.kind, n.caseId, n.note]), [
    ["case-review-approved", "dana-case", null],
    ["case-review-rejected", "dana-case", "Question 3 is ambiguous."],
  ]);
  assert.ok(items.every((n) => typeof n.caseTitle === "string" && n.caseTitle.length > 0));
});

test("an author-access request granted or declined tells the player", async () => {
  const s = setup();
  const eve = await s.account("eve_writer");
  const fay = await s.account("fay_writer");
  for (const p of [eve, fay]) await expectStatus(s.call(p.send, "/api/me/author-request", "POST", { note: "a DNS case" }), 201);
  await expectStatus(s.call(s.admin, `/api/admin/author-requests/${eve.id}/approve`, "POST", {}), 200);
  await expectStatus(s.call(s.admin, `/api/admin/author-requests/${fay.id}/reject`, "POST", {}), 204);
  assert.deepEqual((await s.session(eve.send)).notices.items.map((n) => n.kind), ["author-access-granted"]);
  assert.deepEqual((await s.session(fay.send)).notices.items.map((n) => n.kind), ["author-access-declined"]);
});

test("an approved reset tells the student, once they are back in, that their teacher holds the temporary password", async () => {
  const s = setup();
  const teacher = await s.account("teacher_t");
  const student = await s.account("student_s");
  const cls = await s.createClass(teacher.send, "Night shift");
  await s.join(student.send, cls.code);
  s.advance(8 * DAY); // a vouch needs a week of membership (#254)
  assert.equal((await s.call(s.anonymous, "/api/auth/reset-request", "POST", { username: "student_s" })).status, 202);
  await expectStatus(s.call(teacher.send, `/api/classes/${cls.id}/reset-requests/${student.id}/vouch`, "POST", {}), 200);
  const approved = await s.call(s.admin, `/api/admin/reset-requests/${student.id}/approve`, "POST", {});
  assert.equal(approved.status, 200, await approved.clone().text());
  const { temporaryPassword } = (await approved.json()) as { temporaryPassword: string };
  const login = await s.call(s.anonymous, "/api/auth/login", "POST", { username: "student_s", password: temporaryPassword });
  assert.equal(login.status, 200, await login.clone().text());
  const cookie = /il_session=([^;]*)/.exec(login.headers.get("set-cookie") ?? "")?.[1] ?? null;
  const back: UploadTransport = (path, init) =>
    s.app.handle(new Request(`http://localhost${path}`, { method: init.method, headers: { ...init.headers, cookie: `il_session=${cookie ?? ""}` } }), "10.3.0.1");
  const items = (await s.session(back)).notices.items;
  assert.deepEqual(items.map((n) => [n.kind, n.className]), [["password-reset-approved", "Night shift"]]);
});

// ---- announcements: audience and case scope -------------------------------------------------------------------

const siteEvent = (announcement: Record<string, unknown> | null): Record<string, unknown> => ({
  name: "Finals",
  startsAt: null,
  endsAt: null,
  freezeAt: null,
  enforceWindow: false,
  announcement,
});

const publicEvent = async (s: Setup): Promise<LiveEvent> => EventResponseSchema.parse(await (await s.call(s.anonymous, "/api/event")).json()).event;

test("announcements stored before #228 parse as for everyone, on every route, with no Hebrew text", async () => {
  const s = setup();
  await s.kv.set("config:event", siteEvent({ text: "Old note", level: "info" }));
  const a = (await publicEvent(s)).announcement;
  assert.deepEqual(a, { text: "Old note", level: "info", textHe: "", audience: "everyone", classId: null, caseId: null });
});

test("the public /api/event carries an announcement for everyone or guests; signed-in and class ones ride on the session only", async () => {
  const s = setup();
  const player = await s.account("player_p");
  const guest = await s.guest();

  // everyone, scoped to one case, in two languages: public, as is
  await expectStatus(s.call(s.admin, "/api/admin/event", "PUT", siteEvent({ text: "Alpha tonight", textHe: "אלפא הערב", level: "info", caseId: "alpha" })), 200);
  const everyone = (await publicEvent(s)).announcement;
  assert.equal(everyone?.caseId, "alpha");
  assert.equal(everyone?.textHe, "אלפא הערב");
  assert.equal((await s.session(player.send)).announcement, null, "no duplicate on the session");

  // guests: public too (the browser shows it to guests only)
  await expectStatus(s.call(s.admin, "/api/admin/event", "PUT", siteEvent({ text: "Make an account", level: "info", audience: "guests" })), 200);
  assert.equal((await publicEvent(s)).announcement?.audience, "guests");

  // signed-in: never public; full accounts get it on the session, guests and strangers don't
  await expectStatus(s.call(s.admin, "/api/admin/event", "PUT", siteEvent({ text: "Members only tip", level: "warning", audience: "signed-in" })), 200);
  assert.equal((await publicEvent(s)).announcement, null);
  const raw = await (await s.call(s.anonymous, "/api/event")).text();
  assert.ok(!raw.includes("Members only tip"), "the public body never names it");
  assert.equal((await s.session(player.send)).announcement?.text, "Members only tip");
  assert.equal((await s.session(guest)).announcement, null);
  assert.equal((await s.session(s.anonymous)).announcement, null);
  // the owner's console still reads it whole
  const adminBody = EventResponseSchema.parse(await (await s.call(s.admin, "/api/admin/event")).json());
  assert.equal(adminBody.event.announcement?.audience, "signed-in");
});

test("a class-audience site announcement reaches only that class's active members", async () => {
  const s = setup();
  const teacher = await s.account("teacher_t");
  const member = await s.account("member_m");
  const outsider = await s.account("outsider_o");
  const pending = await s.account("pending_p");
  const cls = await s.createClass(teacher.send, "Night shift");
  await s.join(member.send, cls.code);
  const gated = await s.createClass(teacher.send, "Gated", true);
  await s.join(pending.send, gated.code);

  await expectStatus(s.call(s.admin, "/api/admin/event", "PUT", siteEvent({ text: "Class tip", level: "info", audience: "class", classId: cls.id })), 200);
  assert.equal((await publicEvent(s)).announcement, null);
  assert.equal((await s.session(member.send)).announcement?.text, "Class tip");
  assert.equal((await s.session(teacher.send)).announcement?.text, "Class tip");
  assert.equal((await s.session(outsider.send)).announcement, null);
  await expectStatus(s.call(s.admin, "/api/admin/event", "PUT", siteEvent({ text: "Gated tip", level: "info", audience: "class", classId: gated.id })), 200);
  assert.equal((await s.session(pending.send)).announcement, null, "a pending request is not a member yet");
  // a class audience needs the class; a text in one language is enough, none is refused
  await expectStatus(s.call(s.admin, "/api/admin/event", "PUT", siteEvent({ text: "No class", level: "info", audience: "class" })), 400);
  await expectStatus(s.call(s.admin, "/api/admin/event", "PUT", siteEvent({ text: "", textHe: "", level: "info" })), 400);
  await expectStatus(s.call(s.admin, "/api/admin/event", "PUT", siteEvent({ text: "", textHe: "רק עברית", level: "info" })), 200);
});

test("a class announcement is for its members: a site audience is dropped, and the public class board never carries it", async () => {
  const s = setup();
  const teacher = await s.account("teacher_t");
  const cls = await s.createClass(teacher.send, "Night shift");
  const event = { name: "Night", startsAt: null, endsAt: null, freezeAt: null, announcement: { text: "Bring coffee", textHe: "הביאו קפה", level: "info", audience: "guests", caseId: "alpha" } };
  const saved = ClassResponseSchema.parse(await (await s.call(teacher.send, `/api/classes/${cls.id}`, "PATCH", { event })).json()).class;
  assert.deepEqual(saved.event?.announcement, { text: "Bring coffee", textHe: "הביאו קפה", level: "info", audience: "everyone", classId: null, caseId: "alpha" });
  const board = ClassBoardResponseSchema.parse(await (await s.call(s.anonymous, `/api/classboard/${cls.boardToken}`)).json());
  assert.equal(board.event.announcement, null);
  assert.equal(board.event.name, "Night");
});
