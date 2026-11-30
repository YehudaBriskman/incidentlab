// The case workspace's tabs (#281): one route, `#/case/<id>?tab=question|evidence|commands|hints|debrief`, with the
// Explorer's own query (`f=`, `q=`, …) kept beside `tab`. The old case routes redirect here with their queries:
// `#/case/<id>/explorer?f=…` → `?tab=evidence&f=…`, `#/case/<id>/toolbox` → `?tab=commands`, and the workbench's
// `?pane=` (#213) reads as the tab it named. The last tab per case is kept in sessionStorage, so coming back to a
// case in the same browser tab opens where the player left it. Pure functions plus two storage helpers: the view
// (views/caseWorkspace.ts) and the router (main.ts) share them, and lib/case-tabs.test.ts covers them.

export type CaseTab = "question" | "evidence" | "commands" | "hints" | "debrief";
export const CASE_TABS: readonly CaseTab[] = ["question", "evidence", "commands", "hints", "debrief"];

/** G then this key shows the tab (WCAG 2.1.4: off with the "Shortcut keys" setting). */
export const TAB_KEYS: Readonly<Record<CaseTab, string>> = { question: "q", evidence: "e", commands: "c", hints: "h", debrief: "d" };

export function isCaseTab(value: string | null | undefined): value is CaseTab {
  return CASE_TABS.some((t) => t === value);
}

/** The tab a query names: `tab=`, else the workbench's old `pane=` (question, commands, evidence, hints). */
export function tabFromQuery(query: URLSearchParams): CaseTab | null {
  const tab = query.get("tab");
  if (isCaseTab(tab)) return tab;
  const pane = query.get("pane");
  return pane === "question" || pane === "commands" || pane === "evidence" || pane === "hints" ? pane : null;
}

/** `#/case/<id>` with `tab` first and every other parameter of `query` after it (the Explorer's state). */
export function caseTabHash(caseId: string, tab: CaseTab, query: URLSearchParams = new URLSearchParams()): string {
  const out = new URLSearchParams();
  out.set("tab", tab);
  for (const [k, v] of query) if (k !== "tab" && k !== "pane") out.append(k, v);
  return `#/case/${encodeURIComponent(caseId)}?${out.toString()}`;
}

/**
 * Where an old case route goes now, or null when `parts` is not one: the Explorer and the Toolbox are tabs of the
 * case workspace. Their queries are kept, so an Explorer deep link opens the same file, filters and line.
 */
export function legacyCaseRedirect(parts: readonly string[], query: URLSearchParams): string | null {
  const [section, id, sub] = parts;
  if (section !== "case" || id === undefined || parts.length !== 3) return null;
  if (sub === "explorer") return caseTabHash(id, "evidence", query);
  if (sub === "toolbox") return caseTabHash(id, "commands", query);
  return null;
}

/** A `?pane=` link from the workbench (#213): rewritten to `tab=`, or null when the query has no pane. */
export function paneRedirect(caseId: string, query: URLSearchParams): string | null {
  if (query.get("tab") !== null || query.get("pane") === null) return null;
  const tab = tabFromQuery(query);
  return tab === null ? null : caseTabHash(caseId, tab, query);
}

/** The tab to open: the URL's, else the last one on this case (this browser tab), else the stage's default. */
export function initialTab(fromUrl: CaseTab | null, remembered: CaseTab | null, fallback: CaseTab): CaseTab {
  return fromUrl ?? remembered ?? fallback;
}

/** What each tab offers right now. A hidden tab is not rendered; a locked one is shown but can't be opened. */
export type TabAvailability = Readonly<Record<CaseTab, "open" | "locked" | "hidden">>;

/**
 * The tabs a page offers. Visitors and the instructor get Question, Evidence and Commands. Players get all five;
 * the debrief is locked until the case is finished, and on phones (`narrow`) a locked debrief is left out so four
 * segments fit (the stepper's ★ still names it).
 */
export function tabAvailability(input: { player: boolean; finished: boolean; narrow: boolean }): TabAvailability {
  if (!input.player) return { question: "open", evidence: "open", commands: "open", hints: "hidden", debrief: "hidden" };
  const debrief = input.finished ? "open" : input.narrow ? "hidden" : "locked";
  return { question: "open", evidence: "open", commands: "open", hints: "open", debrief };
}

/** A tab that can't be shown falls back to the Question tab. */
export function usableTab(tab: CaseTab, available: TabAvailability): CaseTab {
  return available[tab] === "open" ? tab : "question";
}

/** The next tab for an arrow key, Home or End among the open tabs (APG tabs; `step` is +1 or -1 in reading order). */
export function stepTab(current: CaseTab, available: TabAvailability, move: "next" | "prev" | "first" | "last"): CaseTab {
  // A locked tab stays focusable (its name can be read) but never selected: arrows skip it.
  const open = CASE_TABS.filter((t) => available[t] === "open");
  if (open.length === 0) return current;
  if (move === "first") return open[0] ?? current;
  if (move === "last") return open[open.length - 1] ?? current;
  const at = open.indexOf(current);
  const step = move === "next" ? 1 : -1;
  return open[(at + step + open.length) % open.length] ?? current;
}

/* ---------- the last tab per case (sessionStorage; best effort) ---------- */

const lastKey = (caseId: string): string => `il.caseTab.${caseId}`;

export function readLastTab(caseId: string, store: Pick<Storage, "getItem"> | null = sessionStore()): CaseTab | null {
  try {
    const value = store?.getItem(lastKey(caseId)) ?? null;
    return isCaseTab(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeLastTab(caseId: string, tab: CaseTab, store: Pick<Storage, "setItem"> | null = sessionStore()): void {
  try {
    store?.setItem(lastKey(caseId), tab);
  } catch {
    /* storage blocked: the URL still carries the tab */
  }
}

function sessionStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}
