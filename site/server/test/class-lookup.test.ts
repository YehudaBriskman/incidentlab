// The join link's public lookup (#226): POST /api/classes/lookup {code} names the class and its owner, nothing more.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ClassInviteResponseSchema, ClassResponseSchema } from "../../shared/contract.ts";
import type { ClassDetail } from "../../shared/contract.ts";
import { CLASS_JOIN_IP_LIMIT, CLASS_LOOKUP_IP_LIMIT, CLASS_LOOKUP_MISS_IP_LIMIT } from "../services/ClassService.ts";
import { createHarness, expectStatus } from "./helpers.ts";

const setup = async () => {
  const harness = createHarness();
  const owner = harness.client("10.4.0.1");
  await expectStatus(owner.call("/auth/register", { body: { username: "Teacher_Ada", password: "password1" } }), 201);
  const cls: ClassDetail = ClassResponseSchema.parse(await (await owner.call("/classes", { body: { name: "Night shift" } })).json()).class;
  assert.ok(cls.admin);
  return { harness, owner, cls, code: cls.admin.joinCode };
};

test("a visitor's lookup names the class and its owner, with no session, and is never cached", async () => {
  const { harness, code } = await setup();
  const visitor = harness.client("10.4.0.2");
  const res = await visitor.call("/classes/lookup", { body: { code: code.toLowerCase().replace("-", " ") } });
  await expectStatus(res.clone(), 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const raw: unknown = await res.clone().json();
  assert.deepEqual(raw, { invite: { name: "Night shift", ownerName: "Teacher_Ada" } }); // nothing else: no members, code or settings
  assert.equal(ClassInviteResponseSchema.parse(raw).invite.name, "Night shift");
});

test("unknown and archived codes are 404; misses are limited on their own and never block real joins", async () => {
  const { harness, owner, cls, code } = await setup();
  const visitor = harness.client("10.4.0.3");
  await expectStatus(visitor.call("/classes/lookup", { body: { code: "ZZZZZ-ZZZZZ" } }), 404);
  await expectStatus(owner.call(`/classes/${cls.id}/archive`, { body: {} }), 200);
  await expectStatus(visitor.call("/classes/lookup", { body: { code } }), 404);
  for (let i = 2; i < CLASS_LOOKUP_MISS_IP_LIMIT.max; i++) await expectStatus(visitor.call("/classes/lookup", { body: { code: "ZZZZZ-ZZZZZ" } }), 404);
  await expectStatus(visitor.call("/classes/lookup", { body: { code: "ZZZZZ-ZZZZZ" } }), 429, "rate-limited");
  // A classroom that opened a stale link can still join with the right code from the same address.
  await expectStatus(owner.call(`/classes/${cls.id}/restore`, { body: {} }), 200);
  await expectStatus(visitor.call("/auth/register", { body: { username: "late_student", password: "password1" } }), 201);
  await expectStatus(visitor.call("/classes/join", { body: { code } }), 200);
  assert.ok(CLASS_JOIN_IP_LIMIT.max < CLASS_LOOKUP_MISS_IP_LIMIT.max);
});

test("every lookup is rate limited per address", async () => {
  const { harness, code } = await setup();
  const visitor = harness.client("10.4.0.4");
  for (let i = 0; i < CLASS_LOOKUP_IP_LIMIT.max; i++) await expectStatus(visitor.call("/classes/lookup", { body: { code } }), 200);
  await expectStatus(visitor.call("/classes/lookup", { body: { code } }), 429, "rate-limited");
  await expectStatus(harness.client("10.4.0.5").call("/classes/lookup", { body: { code } }), 200);
});
