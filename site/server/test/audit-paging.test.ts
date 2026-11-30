// Audit paging (#241): the log pages back past 100 rows with a `before` cursor, stays admin-only and no-store, and
// names the members a class action mentions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AuditResponseSchema, type AuditEntry } from "../../shared/contract.ts";
import { InMemoryKvStore } from "../repositories/KvStore.ts";
import { generateAccountId } from "../services/crypto.ts";
import { createHarness, expectStatus } from "./helpers.ts";

/** `n` entries one second apart, oldest first, written straight to the store. */
async function seed(kv: InMemoryKvStore, n: number): Promise<string[]> {
  const ats: string[] = [];
  for (let i = 0; i < n; i++) {
    const at = new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString();
    const entry: AuditEntry = { at, action: "event.save", target: null, detail: `entry ${i}`, via: "key", actor: "admin" };
    await kv.set(`audit:${at}:${i.toString(16).padStart(8, "0")}`, entry);
    ats.push(at);
  }
  return ats;
}

test("audit pages: newest first, a cursor to the next older page, null at the oldest entry", async () => {
  const kv = new InMemoryKvStore();
  const harness = createHarness({ store: kv });
  await seed(kv, 250);

  const first = AuditResponseSchema.parse(await (await harness.admin("/admin/audit?limit=100")).json());
  assert.equal(first.entries.length, 100);
  assert.equal(first.entries[0]?.detail, "entry 249");
  assert.equal(first.entries[99]?.detail, "entry 150");
  assert.ok(first.nextCursor !== null);

  const second = AuditResponseSchema.parse(await (await harness.admin(`/admin/audit?limit=100&before=${encodeURIComponent(first.nextCursor ?? "")}`)).json());
  assert.equal(second.entries.length, 100);
  assert.equal(second.entries[0]?.detail, "entry 149", "the page starts right after the previous one, with no overlap");
  assert.equal(second.entries[99]?.detail, "entry 50");

  const third = AuditResponseSchema.parse(await (await harness.admin(`/admin/audit?limit=100&before=${encodeURIComponent(second.nextCursor ?? "")}`)).json());
  assert.equal(third.entries.length, 50);
  assert.equal(third.entries[49]?.detail, "entry 0");
  assert.equal(third.nextCursor, null, "the oldest page has no cursor");

  // Every entry was seen exactly once.
  const seen = new Set([...first.entries, ...second.entries, ...third.entries].map((e) => e.detail));
  assert.equal(seen.size, 250);
});

test("audit pages: a short log has no cursor; the old query (limit only) still works", async () => {
  const kv = new InMemoryKvStore();
  const harness = createHarness({ store: kv });
  await seed(kv, 3);
  const res = await harness.admin("/admin/audit?limit=100");
  await expectStatus(res.clone(), 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = AuditResponseSchema.parse(await res.json());
  assert.equal(body.entries.length, 3);
  assert.equal(body.nextCursor, null);
  // Out of range limits are clamped as before, not refused.
  await expectStatus(harness.admin("/admin/audit?limit=100000"), 200);
  await expectStatus(harness.admin("/admin/audit?limit=junk"), 200);
});

test("audit pages: a malformed cursor is a 400, and the log is admin-only", async () => {
  const harness = createHarness({ store: new InMemoryKvStore() });
  await expectStatus(harness.admin("/admin/audit?before=../../account:x"), 400);
  await expectStatus(harness.admin("/admin/audit?before=not-a-cursor"), 400);
  const anon = await harness.app.handle(new Request("http://localhost/api/admin/audit?limit=10"), "10.0.0.9");
  assert.equal(anon.status, 401);
});

test("audit pages: the members a class action names come with their usernames", async () => {
  const kv = new InMemoryKvStore();
  const harness = createHarness({ store: kv });
  const memberId = generateAccountId();
  const nowIso = new Date().toISOString();
  await kv.set(`account:${memberId}`, {
    id: memberId, username: "noa_shapira", usernameKey: "noa_shapira", passwordHash: "x", status: "approved", sessionEpoch: 0,
    createdAt: nowIso, decidedAt: nowIso, lastSeenAt: nowIso, lastLoginAt: null,
  });
  const at = "2026-11-02T10:00:00.000Z";
  const entry: AuditEntry = { at, action: "class.member.role", target: "AbCdEfGhIjKl", detail: `${memberId}=admin by ada_lovelace`, via: "session", actor: null };
  await kv.set(`audit:${at}:0000abcd`, entry);
  const body = AuditResponseSchema.parse(await (await harness.admin("/admin/audit")).json());
  assert.equal(body.names[memberId], "noa_shapira");
});
