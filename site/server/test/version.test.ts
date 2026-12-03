// The running version (#313, #314): GET /api/version is public and CDN-cached, names the release this code is and
// the build stamp deploy.sh recorded; the owner overview carries the same plus the deploy time and the published
// case versions; server/version.ts never drifts from site/package.json (scripts/release.sh bumps both).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AdminOverviewSchema, VersionResponseSchema } from "../../shared/contract.ts";
import { uploadCasePackage } from "../../shared/upload-client.ts";
import type { UploadTransport } from "../../shared/upload-client.ts";
import { InMemoryByteStore } from "../repositories/ByteStore.ts";
import { InMemoryKvStore } from "../repositories/KvStore.ts";
import { deployInfoFromEnv, type DeployInfo } from "../release.ts";
import { createApp } from "../router.ts";
import { APP_VERSION } from "../version.ts";
import { ADMIN_KEY, SECRETS } from "./helpers.ts";
import { ID, build, fixture } from "./package-fixture.ts";

const setup = (deploy?: () => DeployInfo) => {
  const app = createApp({ store: new InMemoryKvStore(), bytes: new InMemoryByteStore(), staticSecrets: SECRETS, adminKey: () => ADMIN_KEY, ...(deploy ? { deploy } : {}) });
  const as = (headers: Record<string, string>): UploadTransport => (path, init) =>
    app.handle(new Request(`http://localhost${path}`, { method: init.method, headers: { ...init.headers, ...headers }, ...(init.body === undefined ? {} : { body: init.body }) }), "10.2.2.2");
  const admin = as({ "x-admin-key": ADMIN_KEY });
  const get = (send: UploadTransport, path: string): Promise<Response> => send(path, { method: "GET", headers: {} });
  return { admin, anonymous: as({}), cookied: as({ cookie: "il_session=someone-elses-session" }), get };
};

test("server/version.ts equals site/package.json's version (release.sh bumps both)", () => {
  const pkg: unknown = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  assert.ok(typeof pkg === "object" && pkg !== null && "version" in pkg);
  assert.equal(APP_VERSION, pkg.version);
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
});

test("GET /api/version is public, CDN-cached, keyed on the URL only, and never sets a cookie", async () => {
  const s = setup(() => ({ build: "v1.2.3 (0123456789ab)", deployedAt: "2026-12-03T10:00:00.000Z" }));
  const res = await s.get(s.cookied, "/api/version");
  assert.equal(res.status, 200);
  assert.deepEqual(VersionResponseSchema.parse(await res.json()), { version: `v${APP_VERSION}`, build: "v1.2.3 (0123456789ab)" });
  assert.equal(res.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  assert.equal(res.headers.get("netlify-cdn-cache-control"), "public, durable, max-age=3600, stale-while-revalidate=86400");
  assert.equal(res.headers.get("netlify-cache-tag"), "version");
  assert.equal(res.headers.get("netlify-vary"), "query");
  assert.equal(res.headers.get("set-cookie"), null);
  assert.equal((await s.get(s.anonymous, "/api/version/")).status, 200, "a trailing slash is the same route");
});

test("GET /api/version without recorded deploy info: the release, build null", async () => {
  const s = setup();
  assert.deepEqual(VersionResponseSchema.parse(await (await s.get(s.anonymous, "/api/version")).json()), { version: `v${APP_VERSION}`, build: null });
});

test("deployInfoFromEnv reads INCIDENTLAB_BUILD and INCIDENTLAB_DEPLOYED_AT, dropping blanks and non-dates", () => {
  assert.deepEqual(deployInfoFromEnv({}), { build: null, deployedAt: null });
  assert.deepEqual(deployInfoFromEnv({ INCIDENTLAB_BUILD: " v1.0.0 (abc) \n", INCIDENTLAB_DEPLOYED_AT: "2026-12-03T10:00:00Z" }), { build: "v1.0.0 (abc)", deployedAt: "2026-12-03T10:00:00Z" });
  assert.deepEqual(deployInfoFromEnv({ INCIDENTLAB_BUILD: "  ", INCIDENTLAB_DEPLOYED_AT: "yesterday" }), { build: null, deployedAt: null });
  assert.equal(deployInfoFromEnv({ INCIDENTLAB_BUILD: "x".repeat(500) }).build?.length, 80, "bounded");
});

test("the owner overview names the release, the build, the deploy time and the published case versions", async () => {
  const s = setup(() => ({ build: "v1.2.3 (0123456789ab)", deployedAt: "2026-12-03T10:00:00.000Z" }));
  const before = AdminOverviewSchema.parse(await (await s.get(s.admin, "/api/admin/overview")).json());
  assert.deepEqual(before.release, { version: `v${APP_VERSION}`, build: "v1.2.3 (0123456789ab)", deployedAt: "2026-12-03T10:00:00.000Z", cases: [] });

  await uploadCasePackage(await build(fixture(ID)), { send: s.admin, sleep: () => Promise.resolve(), publish: true });
  const after = AdminOverviewSchema.parse(await (await s.get(s.admin, "/api/admin/overview")).json());
  assert.deepEqual(after.release?.cases, [{ id: ID, version: 1 }]);
});

test("an overview from a server without the release block still parses (additive field)", () => {
  const legacy = {
    generatedAt: "2026-12-03T10:00:00.000Z", timezone: "UTC", signups: [],
    accounts: { users: 0, guests: 0, authors: 0, banned: 0, hidden: 0 }, active: { d1: 0, d7: 0, d30: 0 },
    classes: { active: 0, archived: 0, liveEvents: 0 }, queues: { reviews: 0, resetRequests: 0, authorRequests: 0, pendingSignups: 0 },
    usage: { status: "not-configured", limit: 1, functionCalls: null, bandwidthBytes: null, bandwidthLimitBytes: null, periodStart: null, periodEnd: null, fetchedAt: null, error: null },
  };
  assert.equal(AdminOverviewSchema.parse(legacy).release, null);
});
