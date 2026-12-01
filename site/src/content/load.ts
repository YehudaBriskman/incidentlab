import { getLang, type Lang } from "../i18n/i18n";
import { TeasersSchema, type CaseSummary, type CatalogEntry, type Teaser } from "./catalog-schema";
import type { Case } from "../../shared/case";
import { fetchDbCatalog, loadDbCase } from "./db-cases";
import { changedCases, readCatalogSnapshot, writeCatalogSnapshot } from "./catalog-snapshot";
import { fetchMyCases } from "../lib/api";
import { pickStartHere } from "../lib/startHere";
import { loadAccount, mayHavePrivateCases, onAccountChange } from "../lib/session";
import teasersRaw from "./teasers.json";

/*
 * Case content comes only from the content API (#68); nothing about a case is in the bundle.
 *
 * 1. The catalog: GET /api/cases, fetched once per page load (`catalogReady`). It lists every published
 *    case with its version and the few fields the home page, leaderboard and stats need, per language.
 *    The router waits for it before it decides whether a case id exists.
 * 2. Full cases: GET /api/cases/<id>/content, fetched by `loadCase` only when a case route opens, in the
 *    active language (content/db-cases.ts), and cached per id, version and language. Hint texts and
 *    runnable commands are never in it: the server hands them out in `progress.unlocked` after charging.
 * 3. Private cases (#184): never in the public catalog. When the session says the account may have some, the
 *    personalised GET /api/me/cases lists the ones it may play, and they join the catalog for this page load
 *    (fetched again when someone else signs in). Their content comes from the same content route, no-store.
 */

function parseTeasers(): Teaser[] {
  const result = TeasersSchema.safeParse(teasersRaw);
  if (!result.success) {
    console.error("[content] teasers.json failed schema validation", result.error.issues);
    return [];
  }
  return result.data;
}
export const teasers: readonly Teaser[] = parseTeasers();

/* ---------- catalog ---------- */

let catalog = new Map<string, CatalogEntry>();
let publicEntries: CatalogEntry[] = [];
let privateEntries: CatalogEntry[] = [];
/** The account the private entries belong to (null: signed out), so a sign-in or sign-out fetches them again. */
let privateOwner: string | null = null;
let catalogState: "loading" | "ready" | "failed" = "loading";
const catalogListeners = new Set<() => void>();

const rebuildCatalog = (): void => {
  catalog = new Map([...privateEntries, ...publicEntries].map((e) => [e.en.id, e]));
};

/** The private cases this session may play; [] for visitors and whenever the call fails (public cases still load). */
async function fetchPrivateEntries(): Promise<CatalogEntry[]> {
  try {
    const account = await loadAccount();
    privateOwner = account?.id ?? null;
    return account !== null && mayHavePrivateCases() ? await fetchMyCases() : [];
  } catch {
    return [];
  }
}

/** The live catalog has answered in this page load (the snapshot alone doesn't count). */
let fresh = false;
/** The first live fetch of this page load is over, answered or failed. */
let settled = false;
/** The ids the live catalog changed against the snapshot this page started from (`snapshotChanged`). */
let changedSinceSnapshot: readonly string[] = [];

/** Catalog fetches in flight: they fetch the private entries themselves, so an account change waits for them. */
let fetching = 0;

async function fetchCatalog(): Promise<void> {
  fetching++;
  const [entries, mine] = await Promise.all([fetchDbCatalog(), fetchPrivateEntries()]).finally(() => fetching--);
  if (entries === null) {
    // Unreachable: a page drawn from the snapshot keeps it (its content route will say if it is offline too).
    if (catalogState !== "ready" || fresh) catalogState = "failed";
  } else {
    if (!fresh && catalogState === "ready") changedSinceSnapshot = changedCases(publicEntries, entries);
    publicEntries = entries;
    privateEntries = mine;
    rebuildCatalog();
    catalogState = "ready";
    fresh = true;
    writeCatalogSnapshot(entries);
  }
  settled = true;
  for (const fn of catalogListeners) fn();
}

// Someone signed in or out after the catalog loaded: their private cases come or go (one call per sign-in).
onAccountChange((account) => {
  const id = account?.id ?? null;
  if (fetching > 0 || id === privateOwner) return;
  privateOwner = id;
  const next = account === null || account.kind === "guest" ? Promise.resolve([]) : fetchMyCases().catch((): CatalogEntry[] => []);
  void next.then((mine) => {
    if (privateOwner !== id) return; // another change won meanwhile
    privateEntries = mine;
    rebuildCatalog();
    for (const fn of catalogListeners) fn();
  });
});

// A returning visitor starts from the snapshot (#244): the catalog is ready at once and the live answer, fetched
// in the background as always, replaces it. A first visit waits for the live catalog.
const snapshot = readCatalogSnapshot();
if (snapshot !== null) {
  publicEntries = snapshot;
  rebuildCatalog();
  catalogState = "ready";
}

/** The live catalog of this page load: resolves once it answered, or could not be fetched; it never rejects. */
let catalogLive: Promise<void> = fetchCatalog();

/**
 * Resolves once the catalog is usable: at once from the snapshot, else when the live catalog answered or could not
 * be fetched (`catalogFailed()`). It never rejects.
 */
export let catalogReady: Promise<void> = snapshot !== null ? Promise.resolve() : catalogLive;

/** True when the last catalog fetch failed (the API could not be reached). */
export function catalogFailed(): boolean {
  return catalogState === "failed";
}

/** True until the first catalog fetch has answered (never while a snapshot stands in for it). */
export function catalogLoading(): boolean {
  return catalogState === "loading";
}

/** True once the first live catalog fetch of this page load is over (answered or failed); false while only the snapshot is known. */
export function catalogSettled(): boolean {
  return settled;
}

/** Resolves when the live catalog of this page load has answered (or failed); no new request. */
export function catalogRevalidated(): Promise<void> {
  return catalogLive;
}

/** True when the live catalog dropped `id` or published a new version of it since the snapshot this page used. */
export function snapshotChanged(id: string): boolean {
  return changedSinceSnapshot.includes(id);
}

/** Fetch the catalog again (a retry after `catalogFailed()`); listeners run when it answers. */
export function reloadCatalog(): Promise<void> {
  catalogState = "loading";
  catalogLive = fetchCatalog();
  catalogReady = catalogLive;
  return catalogReady;
}

/** Called whenever the catalog answers (first load or a retry). */
export function onCatalogChange(fn: () => void): void {
  catalogListeners.add(fn);
}

const summaryIn = (entry: CatalogEntry, lang: Lang): CaseSummary => (lang === "he" ? (entry.he ?? entry.en) : entry.en);

/** A case's catalog card in the active language, or undefined for an unknown id (or before the catalog loaded). */
/** The published version of a case (from the catalog), or undefined before the catalog has it. */
export function caseVersion(id: string): number | undefined {
  return catalog.get(id)?.version;
}

/** True for a case in the public catalog: its content is CDN-cached (a private class case's is not, #184). */
export function isPublicCase(id: string): boolean {
  return publicEntries.some((e) => e.en.id === id) && !privateEntries.some((e) => e.en.id === id);
}

export function caseSummary(id: string): CaseSummary | undefined {
  const entry = catalog.get(id);
  return entry === undefined ? undefined : summaryIn(entry, getLang());
}

/** Catalog order: easiest to hardest, then by (English) title. */
const DIFFICULTY_ORDER: Record<CaseSummary["difficulty"], number> = { easy: 0, medium: 1, hard: 2 };
export function caseSummaries(): CaseSummary[] {
  const lang = getLang();
  return [...catalog.values()]
    .sort(
      (a, b) =>
        DIFFICULTY_ORDER[a.en.difficulty] - DIFFICULTY_ORDER[b.en.difficulty] ||
        a.en.title.localeCompare(b.en.title),
    )
    .map((e) => summaryIn(e, lang));
}

/**
 * The "Start here" case (lib/startHere.ts): a published case tagged `tutorial`, else the easiest and shortest.
 * Reads the English entries, so the tag test never depends on the active language. Public cases only: a private
 * class case is never a stranger's first case. `released` (GET /api/today) limits it to playable cases when known.
 */
export function startHereCaseId(released?: readonly string[] | null): string | null {
  return pickStartHere(publicEntries.map((e) => e.en), released);
}

/* ---------- full cases (lazy, per id, version and language) ---------- */

const pending = new Map<string, Promise<Case | undefined>>();
const loaded = new Map<string, Case>();
/** The catalog's version is part of the key, so a newly published version is fetched fresh. */
const cacheKey = (id: string, lang: Lang): string => `${lang}:${id}:v${catalog.get(id)?.version ?? 0}`;

/**
 * The full case in `lang` (default: the active language), validated. Resolves undefined for an id the
 * catalog does not list or the API does not serve; rejects only on a network failure (a later call retries).
 */
export function loadCase(id: string, lang: Lang = getLang()): Promise<Case | undefined> {
  const key = cacheKey(id, lang);
  const existing = pending.get(key);
  if (existing !== undefined) return existing;
  const entry = catalog.get(id);
  if (entry === undefined) return Promise.resolve(undefined);
  const promise = loadDbCase(id, lang, entry.version).then(
    (c) => {
      if (c !== undefined) loaded.set(key, c);
      return c;
    },
    (err: unknown) => {
      pending.delete(key); // network failure: let the next visit try again
      throw err;
    },
  );
  pending.set(key, promise);
  return promise;
}

/** Load every catalog case in the active language (the admin dashboard needs all titles and questions). */
export async function loadAllCases(): Promise<void> {
  await catalogReady;
  await Promise.all([...catalog.keys()].map((id) => loadCase(id)));
}

/** A case already fetched by `loadCase` in the active language; undefined if it has not loaded (yet). */
export function cachedCase(id: string): Case | undefined {
  return loaded.get(cacheKey(id, getLang()));
}
