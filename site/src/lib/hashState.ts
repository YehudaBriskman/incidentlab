// Table state in the hash query (#241): a table's sort and its page's filters live in the URL, so a reload or a
// shared link shows the same view. Each table owns a namespace ("users", "audit", …) and writes `<key>.<name>`
// parameters next to the route's own (`#/admin?tab=accounts&users.sort=score:desc&users.role=author`).
// Writes replace the history entry (a filter is not a Back step) and never fire hashchange, so the router does not
// re-render the view. The codec is DOM-free (node tests); the read/write helpers touch `location` only when called.
import type { SortState } from "../components/table-core";

/** The query part of a hash route ("#/admin?tab=x" -> tab=x). */
export function hashQuery(hash: string): URLSearchParams {
  const at = hash.indexOf("?");
  return new URLSearchParams(at === -1 ? "" : hash.slice(at + 1));
}

/** The route part of a hash ("#/admin?tab=x" -> "#/admin"). */
export function hashPath(hash: string): string {
  const at = hash.indexOf("?");
  return at === -1 ? hash : hash.slice(0, at);
}

/**
 * The same hash with `patch` applied: a string sets the parameter, null or "" removes it. Other parameters keep their
 * order; new ones go at the end. No "?" when nothing is left.
 */
export function hashWith(hash: string, patch: Readonly<Record<string, string | null>>): string {
  const params = hashQuery(hash);
  for (const [name, value] of Object.entries(patch)) {
    if (value === null || value === "") params.delete(name);
    else params.set(name, value);
  }
  const query = params.toString();
  return query === "" ? hashPath(hash) : `${hashPath(hash)}?${query}`;
}

/** The parameter a table keeps one value under: `users.sort`, `audit.q`. */
export const tableParam = (key: string, name: string): string => `${key}.${name}`;

/** "score:desc" -> {id: "score", dir: "desc"}; null for anything else, or for a column not in `allowed`. */
export function parseSort(value: string | null, allowed?: readonly string[]): SortState | null {
  if (value === null) return null;
  const m = /^([A-Za-z0-9_-]{1,40}):(asc|desc)$/.exec(value);
  if (m === null) return null;
  const id = m[1] ?? "";
  const dir = m[2] === "desc" ? "desc" : "asc";
  if (allowed !== undefined && !allowed.includes(id)) return null;
  return { id, dir };
}

/** {id, dir} -> "id:dir"; null for no sort. */
export const formatSort = (sort: SortState | null): string | null => (sort === null ? null : `${sort.id}:${sort.dir}`);

/** The same sort (both null, or the same column and direction). */
export const sameSort = (a: SortState | null, b: SortState | null): boolean => (a === null || b === null ? a === b : a.id === b.id && a.dir === b.dir);

/** A value of `choices`, or null: filter parameters only ever take the values a select offers. */
export function pickParam<T extends string>(value: string | null, choices: readonly T[]): T | null {
  return value !== null && (choices as readonly string[]).includes(value) ? (value as T) : null;
}

/** A free-text filter (a search box) from the URL: trimmed, at most `max` characters, null when empty. */
export function textParam(value: string | null, max = 64): string | null {
  const v = (value ?? "").trim().slice(0, max);
  return v === "" ? null : v;
}

// ---- the page's URL (browser only) ----

/** One parameter of the current hash. */
export const readHashParam = (name: string): string | null => hashQuery(window.location.hash).get(name);

/** Applies `patch` to the current hash in place (replaceState: no new history entry, no hashchange). */
export function replaceHashParams(patch: Readonly<Record<string, string | null>>): void {
  const next = hashWith(window.location.hash, patch);
  if (next === window.location.hash) return;
  history.replaceState(history.state, "", next);
}

/** Every `<key>.*` parameter of the current hash, to carry over when a page rewrites its own route parameters. */
export function tableParams(hash: string = window.location.hash): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of hashQuery(hash)) if (name.includes(".")) out[name] = value;
  return out;
}
