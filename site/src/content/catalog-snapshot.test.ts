// The catalog snapshot (#244): a returning visitor's router decides from it while GET /api/cases revalidates.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { CatalogEntry } from "../../shared/catalog.ts";
import { CATALOG_SNAPSHOT_MAX_AGE_MS, changedCases, readCatalogSnapshot, writeCatalogSnapshot } from "./catalog-snapshot.ts";

/** A Storage stand-in for node (the module reads and writes `localStorage`). */
class MemoryStorage {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
}

let storage = new MemoryStorage();
beforeEach(() => {
  storage = new MemoryStorage();
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
});

const summary = (id: string, title = id): CatalogEntry["en"] => ({
  id,
  title,
  subtitle: "A short line",
  difficulty: "easy",
  estMinutes: 30,
  tags: ["logs"],
  questionCount: 6,
});
const entry = (id: string, version = 1): CatalogEntry => ({ file: id, version, en: summary(id), he: summary(id, `${id} (he)`) });

test("a written catalog reads back the same, under il.snap.catalog", () => {
  const catalog = [entry("3am-outage"), entry("ghost-in-the-network", 2)];
  writeCatalogSnapshot(catalog, 1_000);
  assert.ok(storage.items.has("il.snap.catalog"));
  assert.deepEqual(readCatalogSnapshot(2_000), catalog);
});

test("a snapshot older than a day is ignored: the visitor waits for the live catalog", () => {
  writeCatalogSnapshot([entry("3am-outage")], 0);
  assert.notEqual(readCatalogSnapshot(CATALOG_SNAPSHOT_MAX_AGE_MS - 1), null);
  assert.equal(readCatalogSnapshot(CATALOG_SNAPSHOT_MAX_AGE_MS + 1), null);
});

test("a corrupt, foreign-shaped or empty snapshot is ignored", () => {
  storage.setItem("il.snap.catalog", "{not json");
  assert.equal(readCatalogSnapshot(), null);
  storage.setItem("il.snap.catalog", JSON.stringify({ at: Date.now(), value: [{ file: "x", en: { id: "x" } }] }));
  assert.equal(readCatalogSnapshot(), null, "entries that fail the catalog schema");
  writeCatalogSnapshot([]);
  assert.equal(readCatalogSnapshot(), null, "an empty catalog is no help to the router");
});

test("blocked storage reads as no snapshot and writes nothing, without throwing", () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw new Error("SecurityError");
    },
  });
  assert.equal(readCatalogSnapshot(), null);
  assert.doesNotThrow(() => writeCatalogSnapshot([entry("3am-outage")]));
});

test("changedCases names the cases the live catalog dropped or republished, nothing else", () => {
  const snapshot = [entry("a", 1), entry("b", 1), entry("c", 3)];
  const live = [entry("a", 1), entry("c", 4), entry("d", 1)];
  assert.deepEqual(changedCases(snapshot, live), ["b", "c"]);
  assert.deepEqual(changedCases(snapshot, snapshot), []);
});
