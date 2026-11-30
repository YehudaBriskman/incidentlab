import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { FRESH_MS, STALE_MS, clearAllSnapshots, createSnapshotCache, setEpochStorageForTests, type KeyValueStorage } from "./snapshot-cache.ts";

const memoryStorage = (): KeyValueStorage & { readonly map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};

// One localStorage for the epoch, shared by every "tab" below.
const shared = memoryStorage();
setEpochStorageForTests(() => shared);

const Stats = z.object({ score: z.number() });
type Stats = z.infer<typeof Stats>;

function setup(storage: KeyValueStorage = memoryStorage()) {
  let clock = 1_000_000;
  const cache = createSnapshotCache({ name: "stats", schema: Stats, storage: () => storage, now: () => clock });
  let calls = 0;
  let next: Stats = { score: 10 };
  const fetch = (): Promise<Stats> => {
    calls += 1;
    return Promise.resolve({ ...next });
  };
  return {
    cache,
    storage,
    fetch,
    calls: () => calls,
    serve: (value: Stats) => (next = value),
    advance: (ms: number) => (clock += ms),
  };
}

test("a fresh copy answers without a call; past its age the next load calls again", async () => {
  const t = setup();
  assert.deepEqual(await t.cache.load("acc-1", t.fetch), { score: 10 });
  assert.equal(t.calls(), 1);
  t.advance(FRESH_MS - 1);
  assert.deepEqual(await t.cache.load("acc-1", t.fetch), { score: 10 });
  assert.equal(t.calls(), 1, "within a minute: no call");
  t.advance(2);
  t.serve({ score: 20 });
  assert.deepEqual(await t.cache.load("acc-1", t.fetch), { score: 20 }, "expired: waits for the server");
  assert.equal(t.calls(), 2);
});

test("a caller's own max age wins, capped at the stale limit", async () => {
  const t = setup();
  await t.cache.load("acc-1", t.fetch);
  t.advance(5 * 60_000);
  await t.cache.load("acc-1", t.fetch, { maxAgeMs: 10 * 60_000 });
  assert.equal(t.calls(), 1, "the case page accepts ten minutes");
  t.advance(STALE_MS);
  await t.cache.load("acc-1", t.fetch, { maxAgeMs: 60 * 60_000 });
  assert.equal(t.calls(), 2, "never older than the stale limit");
});

test("stale-while-revalidate: an older copy is shown at once and onUpdate gets a changed answer", async () => {
  const t = setup();
  await t.cache.load("acc-1", t.fetch);
  t.advance(FRESH_MS + 1);
  t.serve({ score: 30 });
  const updates: Stats[] = [];
  const shown = await t.cache.load("acc-1", t.fetch, { onUpdate: (v) => updates.push(v) });
  assert.deepEqual(shown, { score: 10 }, "the stale copy first");
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(updates, [{ score: 30 }]);
  assert.equal(t.calls(), 2);
  // An unchanged answer does not redraw.
  t.advance(FRESH_MS + 1);
  const quiet: Stats[] = [];
  await t.cache.load("acc-1", t.fetch, { onUpdate: (v) => quiet.push(v) });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(quiet, []);
});

test("another account's copy is ignored", async () => {
  const t = setup();
  await t.cache.load("acc-1", t.fetch);
  t.serve({ score: 99 });
  assert.deepEqual(await t.cache.load("acc-2", t.fetch), { score: 99 });
  assert.equal(t.calls(), 2);
  assert.equal(t.cache.peek("acc-1"), null, "one copy per tab: the new account's replaced it");
});

test("signing in or out (in any tab) makes every earlier copy stop counting", async () => {
  const tabStorage = memoryStorage();
  const a = setup(tabStorage);
  await a.cache.load("acc-1", a.fetch);
  // A reload of the same tab: a new cache over the same sessionStorage still sees the copy.
  const reloaded = setup(tabStorage);
  assert.notEqual(reloaded.cache.peek("acc-1"), null);
  // Another tab signs in as someone else: it bumps the shared epoch.
  clearAllSnapshots();
  const again = setup(tabStorage);
  assert.equal(again.cache.peek("acc-1"), null, "the epoch moved: the copy is from another session");
  assert.equal(a.cache.peek("acc-1"), null, "this tab's own cache dropped it too");
});

test("a reload starts without the stored copy (the player asked for fresh data)", async () => {
  const tabStorage = memoryStorage();
  const t = setup(tabStorage);
  await t.cache.load("acc-1", t.fetch);
  const back = createSnapshotCache({ name: "stats", schema: Stats, storage: () => tabStorage, now: () => 1_000_000, fresh: false });
  assert.notEqual(back.peek("acc-1"), null, "back or a link back: the copy serves");
  const reloaded = createSnapshotCache({ name: "stats", schema: Stats, storage: () => tabStorage, now: () => 1_000_000, fresh: true });
  assert.equal(reloaded.peek("acc-1"), null);
  assert.equal(tabStorage.getItem("il.swr.stats"), null);
});

test("clear() drops the copy, and a call already in flight does not save its old answer", async () => {
  const t = setup();
  await t.cache.load("acc-1", t.fetch);
  t.cache.clear();
  assert.equal(t.cache.peek("acc-1"), null);
  assert.equal(t.storage.getItem("il.swr.stats"), null, "gone from sessionStorage too");

  let release: (v: Stats) => void = () => undefined;
  const slow = (): Promise<Stats> => new Promise((r) => (release = r));
  const pending = t.cache.load("acc-1", slow);
  t.cache.clear(); // a write landed while the read was out
  release({ score: 1 });
  assert.deepEqual(await pending, { score: 1 }, "the caller still gets its answer");
  assert.equal(t.cache.peek("acc-1"), null, "but it is not kept");
});

test("loads in flight are shared; a failed call is not kept", async () => {
  const t = setup();
  const [x, y] = await Promise.all([t.cache.load("acc-1", t.fetch), t.cache.load("acc-1", t.fetch)]);
  assert.deepEqual(x, y);
  assert.equal(t.calls(), 1);
  t.cache.clear();
  await assert.rejects(t.cache.load("acc-1", () => Promise.reject(new Error("offline"))));
  assert.equal(t.cache.peek("acc-1"), null);
  assert.deepEqual(await t.cache.load("acc-1", t.fetch), { score: 10 }, "the next load asks again");
});

test("a corrupt, mis-shaped or future copy is ignored, and blocked storage still works from memory", async () => {
  const storage = memoryStorage();
  storage.map.set("il.swr.stats", "{not json");
  const t = setup(storage);
  assert.equal(t.cache.peek("acc-1"), null);
  storage.map.set("il.swr.stats", JSON.stringify({ account: "acc-1", epoch: "x", at: 1, value: { score: "ten" } }));
  assert.equal(setup(storage).cache.peek("acc-1"), null);

  let clock = 1_000_000;
  const future = createSnapshotCache({ name: "stats", schema: Stats, storage: () => storage, now: () => clock });
  future.write("acc-1", { score: 5 });
  clock -= 5 * 60_000; // the clock went back
  assert.equal(future.peek("acc-1"), null);

  const blocked: KeyValueStorage = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };
  const b = setup(blocked);
  await b.cache.load("acc-1", b.fetch);
  await b.cache.load("acc-1", b.fetch);
  assert.equal(b.calls(), 1, "the memory copy serves the page load");
});
