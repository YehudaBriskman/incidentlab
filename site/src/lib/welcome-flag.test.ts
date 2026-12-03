// Run: node --test --experimental-strip-types src/lib/welcome-flag.test.ts  (or npm run test:client)
import { test } from "node:test";
import assert from "node:assert/strict";

const m: typeof import("./welcome-flag") = await import(new URL("./welcome-flag.ts", import.meta.url).href);

function memoryStore(): { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void } {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

test("the welcome is taken once, only for the account that signed up here", () => {
  const store = memoryStore();
  assert.equal(m.takeWelcome(store, "a1"), false, "no sign-up, no welcome");
  m.markWelcomePending(store, "a1");
  assert.equal(m.welcomePending(store, "a1"), true);
  assert.equal(m.takeWelcome(store, "a2"), false, "another account");
  assert.equal(m.takeWelcome(store, "a1"), true);
  assert.equal(m.takeWelcome(store, "a1"), false, "shown once");
  assert.equal(m.welcomePending(store, "a1"), false);
});

test("blocked storage means no welcome, never a throw", () => {
  const blocked = {
    getItem: (): string | null => {
      throw new Error("blocked");
    },
    setItem: (): void => {
      throw new Error("blocked");
    },
  };
  assert.doesNotThrow(() => m.markWelcomePending(blocked, "a1"));
  assert.equal(m.takeWelcome(blocked, "a1"), false);
  assert.equal(m.takeWelcome(null, "a1"), false);
});

test("primer links point at docs/primers on GitHub, in the reader's language", () => {
  assert.equal(m.primerUrl("who-deleted-prod", "en"), "https://github.com/YehudaBriskman/incidentlab/blob/main/docs/primers/who-deleted-prod.md");
  assert.equal(m.primerUrl("who-deleted-prod", "he"), "https://github.com/YehudaBriskman/incidentlab/blob/main/docs/primers/who-deleted-prod.he.md");
  assert.equal(m.primerUrl("3am-outage", "en"), null);
});

test("every primer the welcome links to exists in docs/primers", async () => {
  const { existsSync } = await import("node:fs");
  for (const [id, primer] of Object.entries(m.PRIMERS)) {
    assert.ok(existsSync(new URL(`../../../docs/primers/${id}.md`, import.meta.url)), `${id}.md`);
    if (primer.he) assert.ok(existsSync(new URL(`../../../docs/primers/${id}.he.md`, import.meta.url)), `${id}.he.md`);
  }
});
