// My classes list (#241): active members get the member count and the owner's name next to the glance; a pending
// request gets neither.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { ClassesResponseSchema, ClassResponseSchema } from "../../shared/contract.ts";
import { InMemoryKvStore } from "../repositories/KvStore.ts";
import type { KvStore } from "../repositories/KvStore.ts";
import { generateAccountId, sha256Hex } from "../services/crypto.ts";
import { createHarness, expectStatus } from "./helpers.ts";

type Harness = ReturnType<typeof createHarness>;

async function player(kv: KvStore, harness: Harness, username: string): Promise<(path: string, body?: unknown, method?: string) => Promise<Response>> {
  const id = generateAccountId();
  const token = randomBytes(32).toString("base64url");
  const nowIso = new Date().toISOString();
  await kv.set(`account:${id}`, {
    id, username, usernameKey: username.toLowerCase(), passwordHash: "x", status: "approved", sessionEpoch: 0,
    createdAt: nowIso, decidedAt: nowIso, lastSeenAt: nowIso, lastLoginAt: null,
  });
  await kv.set(`session:${sha256Hex(token)}`, { role: "player", accountId: id, epoch: 0, createdAt: nowIso, expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
  return (path, body, method) =>
    harness.app.handle(
      new Request(`http://localhost/api${path}`, {
        method: method ?? (body === undefined ? "GET" : "POST"),
        headers: { cookie: `il_session=${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      `10.2.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
    );
}

test("my classes: active members see the member count and the owner; a pending request does not", async () => {
  const kv = new InMemoryKvStore();
  const harness = createHarness({ store: kv });
  const ada = await player(kv, harness, "ada_lovelace");
  const noa = await player(kv, harness, "noa_shapira");
  const late = await player(kv, harness, "late_joiner");

  const created = await ada("/classes", { name: "Night shift" });
  await expectStatus(created.clone(), 201);
  const cls = ClassResponseSchema.parse(await created.json()).class;
  const code = cls.admin?.joinCode ?? "";
  await expectStatus(noa("/classes/join", { code }), 200);
  // Approval mode: the next one waits.
  await expectStatus(ada(`/classes/${cls.id}`, { joinMode: "approval" }, "PATCH"), 200);
  await expectStatus(late("/classes/join", { code }), 200);

  const mine = ClassesResponseSchema.parse(await (await noa("/classes")).json()).classes;
  assert.equal(mine.length, 1);
  assert.equal(mine[0]?.memberCount, 3, "the owner, noa and the pending request: what the member cap counts");
  assert.equal(mine[0]?.ownerName, "ada_lovelace");
  assert.ok(mine[0]?.glance !== undefined);

  const pending = ClassesResponseSchema.parse(await (await late("/classes")).json()).classes;
  assert.equal(pending[0]?.membership?.status, "pending");
  assert.equal(pending[0]?.memberCount, undefined);
  assert.equal(pending[0]?.ownerName, undefined);
});
