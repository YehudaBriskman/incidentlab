// Short-lived copies of personalised API answers (#245): the session, My stats and my classes, kept in this tab's
// sessionStorage for about a minute, so moving between home, a case and My stats (or coming back to the page)
// asks the server once instead of on every route. They never leave the browser and never reach the CDN.
//
// Rules:
// - Each copy names the account it belongs to; another account's copy is ignored.
// - A copy younger than the caller's `maxAgeMs` (default FRESH_MS) is used as it is: no call.
// - An older copy (up to STALE_MS) is shown at once only to callers that can redraw (`onUpdate`), while one call
//   revalidates it (stale-while-revalidate); everyone else waits for that call.
// - Signing in or out anywhere bumps a session epoch in localStorage, which every tab's copies carry: a copy from
//   before the epoch (another account in another tab) is ignored. `clearAllSnapshots` drops every copy.
// - A write that changes the data calls `clear()`. A call that started before the clear does not save its answer.
// - A reload is the player asking for fresh data (an owner may have changed their role, a class admin approved
//   them): it starts without the stored copies. Other page loads in the tab (back, a link back) use them.
import { z } from "zod";

/** The part of Web Storage the cache uses (tests pass a Map-backed one). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** A copy this young is used without asking the server. */
export const FRESH_MS = 60_000;
/** A copy older than this is never used, not even for a first paint. */
export const STALE_MS = 10 * 60_000;

const PREFIX = "il.swr.";
const EPOCH_KEY = "il.sessionEpoch";

/** What a stored copy looks like; its value is checked with the cache's own schema. */
const EnvelopeSchema = z.object({ account: z.string(), epoch: z.string(), at: z.number(), value: z.unknown() });

const browserStorage = (kind: "sessionStorage" | "localStorage"): KeyValueStorage | null => {
  try {
    return typeof window === "undefined" ? null : window[kind];
  } catch {
    return null; // storage blocked: memory only
  }
};

let epochStorage: () => KeyValueStorage | null = () => browserStorage("localStorage");

/** Tests swap the localStorage the epoch lives in. */
export function setEpochStorageForTests(storage: () => KeyValueStorage | null): void {
  epochStorage = storage;
}

function currentEpoch(): string {
  try {
    return epochStorage()?.getItem(EPOCH_KEY) ?? "0";
  } catch {
    return "0";
  }
}

/** This page load is a reload (the browser's Reload, or location.reload()). */
function isReload(): boolean {
  try {
    const nav = performance.getEntriesByType("navigation")[0];
    return nav !== undefined && "type" in nav && nav.type === "reload";
  } catch {
    return false;
  }
}

const caches = new Set<{ clear: () => void }>();

/** Signed in, out or as someone else: every tab's copies from before now stop counting, and this tab's go. */
export function clearAllSnapshots(): void {
  try {
    epochStorage()?.setItem(EPOCH_KEY, `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
  } catch {
    /* storage blocked: this tab's copies still go below */
  }
  dropSnapshots();
}

/** Drops this tab's copies (the same account changed: upgraded, approved, a new password). */
export function dropSnapshots(): void {
  for (const cache of caches) cache.clear();
}

type Entry<T> = { readonly account: string; readonly epoch: string; readonly at: number; readonly value: T };

export interface LoadOptions<T> {
  /** use a copy at most this old without a call (default FRESH_MS, at most STALE_MS) */
  readonly maxAgeMs?: number;
  /** given: an older copy is returned at once, and this gets the server's answer when it differs */
  readonly onUpdate?: (value: T) => void;
}

export interface SnapshotCache<T> {
  /** The copy for `account`, with its age, or null. */
  peek(account: string): { readonly value: T; readonly ageMs: number } | null;
  write(account: string, value: T): void;
  /** Drops the copy (the data changed) and keeps a call already in flight from saving its answer. */
  clear(): void;
  load(account: string, fetch: () => Promise<T>, options?: LoadOptions<T>): Promise<T>;
}

export function createSnapshotCache<S extends z.ZodType>(options: {
  readonly name: string;
  readonly schema: S;
  readonly storage?: () => KeyValueStorage | null;
  readonly now?: () => number;
  /** start without the stored copy (default: when this page load is a reload) */
  readonly fresh?: boolean;
}): SnapshotCache<z.infer<S>> {
  type T = z.infer<S>;
  const key = PREFIX + options.name;
  const storage = options.storage ?? (() => browserStorage("sessionStorage"));
  const now = options.now ?? Date.now;
  let memory: Entry<T> | null = null;
  let generation = 0;
  let inFlight: { readonly account: string; readonly generation: number; readonly promise: Promise<T> } | null = null;
  if (options.fresh ?? isReload()) {
    try {
      storage()?.removeItem(key);
    } catch {
      /* storage blocked: nothing is stored either */
    }
  }

  const readStored = (): Entry<T> | null => {
    if (memory !== null) return memory;
    try {
      const raw = storage()?.getItem(key) ?? null;
      if (raw === null) return null;
      const envelope = EnvelopeSchema.safeParse(JSON.parse(raw));
      if (!envelope.success) return null;
      const checked = options.schema.safeParse(envelope.data.value);
      if (!checked.success) return null;
      const entry: Entry<T> = { account: envelope.data.account, epoch: envelope.data.epoch, at: envelope.data.at, value: checked.data };
      memory = entry;
      return entry;
    } catch {
      return null; // blocked storage or a corrupt copy: as if nothing was saved
    }
  };

  const clear = (): void => {
    memory = null;
    generation += 1;
    inFlight = null;
    try {
      storage()?.removeItem(key);
    } catch {
      /* storage blocked */
    }
  };

  const peek = (account: string): { value: T; ageMs: number } | null => {
    const entry = readStored();
    if (entry === null || entry.account !== account || entry.epoch !== currentEpoch()) return null;
    const ageMs = now() - entry.at;
    // A copy from the future (a changed clock) or past the stale limit is no use.
    if (ageMs < -60_000 || ageMs > STALE_MS) return null;
    return { value: entry.value, ageMs: Math.max(0, ageMs) };
  };

  const write = (account: string, value: T): void => {
    const entry: Entry<T> = { account, epoch: currentEpoch(), at: now(), value };
    memory = entry;
    try {
      storage()?.setItem(key, JSON.stringify(entry));
    } catch {
      /* storage blocked or full: the memory copy still serves this page load */
    }
  };

  const revalidate = (account: string, fetch: () => Promise<T>): Promise<T> => {
    if (inFlight !== null && inFlight.account === account && inFlight.generation === generation) return inFlight.promise;
    const started = generation;
    const promise = fetch().then(
      (value) => {
        if (generation === started) write(account, value);
        if (inFlight?.promise === promise) inFlight = null;
        return value;
      },
      (err: unknown) => {
        if (inFlight?.promise === promise) inFlight = null;
        throw err;
      },
    );
    inFlight = { account, generation: started, promise };
    return promise;
  };

  const load = (account: string, fetch: () => Promise<T>, opts: LoadOptions<T> = {}): Promise<T> => {
    const maxAge = Math.min(opts.maxAgeMs ?? FRESH_MS, STALE_MS);
    const copy = peek(account);
    if (copy !== null && copy.ageMs < maxAge) return Promise.resolve(copy.value);
    const fresh = revalidate(account, fetch);
    const onUpdate = opts.onUpdate;
    if (copy === null || onUpdate === undefined) return fresh;
    const shown = JSON.stringify(copy.value);
    fresh.then(
      (value) => {
        if (JSON.stringify(value) !== shown) onUpdate(value);
      },
      () => undefined, // the stale copy stays on screen; the next load tries again
    );
    return Promise.resolve(copy.value);
  };

  const cache: SnapshotCache<T> = { peek, write, clear, load };
  caches.add(cache);
  return cache;
}
