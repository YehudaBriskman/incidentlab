// Tiny i18n: English (default) + Hebrew (RTL). Language persists in localStorage "il.lang".
// Usage: const T = defineStrings({ en: {...}, he: {...} }); T().someKey
// Commands, code, log lines, file paths stay LTR: wrap them in elements with dir="ltr" (class "ltr").
export type Lang = "en" | "he";
const KEY = "il.lang";

export function getLang(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "he" || v === "en") return v;
  } catch { /* storage blocked */ }
  return navigator.language.toLowerCase().startsWith("he") ? "he" : "en";
}

export function applyLang(lang: Lang = getLang()): void {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "he" ? "rtl" : "ltr";
}

/** The hash that was re-rendered for a language switch (not a navigation), while the user stays on it. */
let relabelHash: string | null = null;

/**
 * True while the current route is being re-rendered because the language changed. Views use it to keep
 * what the user was looking at (e.g. the stage being viewed) instead of resetting to their defaults.
 */
export function isRelabel(): boolean {
  return relabelHash !== null && relabelHash === window.location.hash;
}

/** Called by the router on every route: a real navigation ends the language re-render. */
export function noteRoute(): void {
  if (relabelHash !== window.location.hash) relabelHash = null;
}

export function setLang(lang: Lang): void {
  try { localStorage.setItem(KEY, lang); } catch { /* storage blocked */ }
  // Every Hebrew table first (#244): the re-render must not draw English and then switch.
  const ready = lang === "he" ? loadHebrew("all").catch(() => undefined) : Promise.resolve();
  void ready.then(() => {
    applyLang(lang);
    relabelHash = window.location.hash;
    window.dispatchEvent(new HashChangeEvent("hashchange")); // re-render current route in the new language
  });
}

/** BCP 47 locale for Intl formatters in the current language. */
export function locale(lang: Lang = getLang()): string {
  return lang === "he" ? "he-IL" : "en-GB";
}

/** Whole numbers with the locale's thousands separator ("1,030"). */
export function formatNumber(n: number): string {
  return new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(n);
}

/* ---------- string tables: English in each strings file, Hebrew in i18n/he/ (loaded only for Hebrew, #244) ---------- */

export type StringTable = Record<string, string | ((...args: never[]) => string)>;

/** The Hebrew tables loaded so far, by strings-file name ("account" for strings-account.ts). */
const hebrew = new Map<string, unknown>();
const defined = new Set<string>();

/** True when `table` has every key of `en` with the same kind of value: a Hebrew table that fits its English one. */
export function sameShape<S extends StringTable>(en: S, table: unknown): table is S {
  if (typeof table !== "object" || table === null) return false;
  for (const key of Object.keys(en)) {
    const value: unknown = Reflect.get(table, key);
    if (typeof value !== typeof en[key]) return false;
  }
  return true;
}

/**
 * A strings file's tables: `T()` is the active language's. English is in the file itself; Hebrew comes from
 * `loadHebrew` (before the first render in Hebrew). Until it has loaded, or for a key it lacks, English shows.
 */
export function defineStrings<S extends StringTable>(name: string, en: S): () => S {
  defined.add(name);
  let he: S | null = null;
  return () => {
    if (getLang() !== "he") return en;
    if (he === null) {
      const table = hebrew.get(name);
      if (sameShape(en, table)) he = table;
      else catchUpHebrew();
    }
    return he ?? en;
  };
}

let catchingUp = false;
/**
 * Hebrew was asked for before its tables loaded: the language changed without setLang (another tab, or storage
 * edited by hand). Load every table once, then draw the page again in Hebrew.
 */
function catchUpHebrew(): void {
  if (catchingUp || typeof window === "undefined") return;
  catchingUp = true;
  void loadHebrew("all").then(
    () => {
      applyLang("he");
      relabelHash = window.location.hash;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    },
    () => undefined, // stays English for this page load
  );
}

type HebrewGroup = "core" | "more";
const hebrewLoads = new Map<HebrewGroup, Promise<void>>();

function loadGroup(group: HebrewGroup): Promise<void> {
  const known = hebrewLoads.get(group);
  if (known !== undefined) return known;
  const load = (group === "core" ? import("./he/core") : import("./he/more")).then(
    (m) => {
      for (const [name, table] of Object.entries(m.tables)) hebrew.set(name, table);
    },
    (err: unknown) => {
      hebrewLoads.delete(group); // a failed chunk load: the next call tries again
      throw err;
    },
  );
  hebrewLoads.set(group, load);
  return load;
}

/**
 * Loads the Hebrew tables: "core" (every page's strings, before the first render), "more" (the lazy pages: the
 * case, its tools, authoring, the console) or "all". English visitors never download them.
 */
export function loadHebrew(which: HebrewGroup | "all" = "all"): Promise<void> {
  if (which === "all") return Promise.all([loadGroup("core"), loadGroup("more")]).then(() => undefined);
  return loadGroup(which);
}

/** Strings files defined so far that have no fitting Hebrew table loaded (the tests ask after `loadHebrew`). */
export function missingHebrew(): string[] {
  return [...defined].filter((name) => !hebrew.has(name));
}
