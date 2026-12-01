// The public case catalog's snapshot (#244): the last GET /api/cases answer in localStorage, so a returning visitor's
// router can decide a case route and start its content and code at once, while the live catalog revalidates in
// the background (stale-while-revalidate). Public entries only: private class cases (#184) are personal and are
// never written. Every read is validated and age-capped (lib/snapshot.ts); a stale or corrupt copy is ignored.
import { CatalogSchema, type CatalogEntry } from "../../shared/catalog.ts";
import { readSnapshot, writeSnapshot } from "../lib/snapshot.ts";

const KEY = "catalog";
/** A day: older than that, the visitor waits for the live catalog as on a first visit. */
export const CATALOG_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function readCatalogSnapshot(now = Date.now()): CatalogEntry[] | null {
  const entries = readSnapshot(KEY, CatalogSchema, CATALOG_SNAPSHOT_MAX_AGE_MS, now);
  return entries === null || entries.length === 0 ? null : entries;
}

export function writeCatalogSnapshot(entries: readonly CatalogEntry[], now = Date.now()): void {
  writeSnapshot(KEY, entries, now);
}

/**
 * The case ids whose public catalog entry the live answer changed: gone, or published in a new version. A page
 * drawn from the snapshot for one of them is drawn again; a title or tag edit within a version redraws through
 * the catalog listeners as before.
 */
export function changedCases(snapshot: readonly CatalogEntry[], live: readonly CatalogEntry[]): string[] {
  const liveVersions = new Map(live.map((e) => [e.en.id, e.version]));
  return snapshot.filter((e) => !liveVersions.has(e.en.id) || liveVersions.get(e.en.id) !== e.version).map((e) => e.en.id);
}
