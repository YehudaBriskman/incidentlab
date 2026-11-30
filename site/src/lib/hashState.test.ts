// The hash-state codec (#241): table sorts and filters in the hash query survive a reload and can be shared.
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatSort, hashPath, hashQuery, hashWith, parseSort, pickParam, sameSort, tableParam, tableParams, textParam } from "./hashState.ts";

test("hashWith sets, replaces and removes parameters and keeps the route and the others", () => {
  assert.equal(hashWith("#/admin?tab=accounts", { "users.sort": "score:desc" }), "#/admin?tab=accounts&users.sort=score%3Adesc");
  assert.equal(hashWith("#/admin?tab=accounts&users.role=author", { "users.role": "player" }), "#/admin?tab=accounts&users.role=player");
  assert.equal(hashWith("#/admin?tab=accounts&users.role=author", { "users.role": null }), "#/admin?tab=accounts");
  assert.equal(hashWith("#/admin?users.q=x", { "users.q": "" }), "#/admin");
  assert.equal(hashWith("#/classes", { "classes.sort": "members:desc" }), "#/classes?classes.sort=members%3Adesc");
});

test("text survives the round trip, Hebrew and spaces included", () => {
  const hash = hashWith("#/admin?tab=audit", { "audit.q": "יוסי בן & co" });
  assert.equal(hashQuery(hash).get("audit.q"), "יוסי בן & co");
  assert.equal(hashPath(hash), "#/admin");
});

test("sorts: format and parse round trip; junk and unknown columns are null", () => {
  const s = { id: "score", dir: "desc" } as const;
  assert.deepEqual(parseSort(formatSort(s)), s);
  assert.equal(formatSort(null), null);
  assert.equal(parseSort(null), null);
  assert.equal(parseSort("score"), null);
  assert.equal(parseSort("score:sideways"), null);
  assert.equal(parseSort("<script>:asc"), null);
  assert.deepEqual(parseSort("name:asc", ["name", "score"]), { id: "name", dir: "asc" });
  assert.equal(parseSort("secret:asc", ["name", "score"]), null);
});

test("sameSort compares column and direction", () => {
  assert.equal(sameSort(null, null), true);
  assert.equal(sameSort({ id: "a", dir: "asc" }, { id: "a", dir: "asc" }), true);
  assert.equal(sameSort({ id: "a", dir: "asc" }, { id: "a", dir: "desc" }), false);
  assert.equal(sameSort({ id: "a", dir: "asc" }, null), false);
});

test("filter values: only the choices a select offers, text trimmed and capped", () => {
  assert.equal(pickParam("author", ["player", "author"] as const), "author");
  assert.equal(pickParam("admin", ["player", "author"] as const), null);
  assert.equal(pickParam(null, ["player"] as const), null);
  assert.equal(textParam("  ada  "), "ada");
  assert.equal(textParam("   "), null);
  assert.equal(textParam("x".repeat(100))?.length, 64);
});

test("table parameters are namespaced and can be carried over a route rewrite", () => {
  assert.equal(tableParam("users", "sort"), "users.sort");
  assert.deepEqual(tableParams("#/admin?tab=accounts&users.sort=name%3Aasc&users.q=ad"), { "users.sort": "name:asc", "users.q": "ad" });
  assert.deepEqual(tableParams("#/admin?tab=live&case=x"), {});
});
