// The case workspace (#281): one mounted view for everything about a case. A sticky head that is the same on every
// tab (the status line with the page's only h1, the stepper as the stage nav, the tab row, and the answer dock),
// then five panes: Question, Evidence, Commands, Hints and Debrief. Switching tabs only hides panes, so the
// Explorer's worker and state, the Commands search and open rows, and the answer drafts all survive it; the
// scroll position is kept per tab, the tab is in the URL (`?tab=`, replaceState: no route change) and the last
// tab per case is kept for this browser tab (lib/case-tabs.ts).
//
// It owns layout and the APG tabs pattern only. The case view (views/case.ts) fills the slots and panes and says
// which tabs are open (`setTabs`). Above 1024px the tab row sits beside the stepper; on phones the status line
// and the stepper are two rows and the tabs a segmented control under them.
import { h, setChildren, type Child } from "../lib/dom";
import { toast } from "../lib/overlay";
import { CASE_TABS, TAB_KEYS, caseTabHash, stepTab, usableTab, writeLastTab, type CaseTab, type TabAvailability } from "../lib/case-tabs";
import { loadSettings } from "../shell/settings";
import { setLayout } from "../shell/frame";
import { contentScrollTop, scrollContentTo } from "../shell/scroll";
import { TW } from "../i18n/strings-case";

export type TabBadges = {
  /** Commands for the stage on screen (null: no count). */
  readonly commands: number | null;
  /** Hints bought of the active stage's total (null: no active stage). */
  readonly hints: { readonly used: number; readonly total: number } | null;
};

export type ShowOptions = {
  /** Move focus to the tab (keyboard use of the tab row or a shortcut). */
  readonly focusTab?: boolean;
  /** Keep the URL and the remembered tab as they are (the page is still deciding what it shows). */
  readonly quiet?: boolean;
};

export type Workspace = {
  readonly el: HTMLElement;
  /** The status line's host (`header.case-status`): the case view draws the title and the items. */
  readonly status: HTMLElement;
  /** The stage nav's host, before the tab row. */
  readonly stepper: HTMLElement;
  /** The answer dock's host: shown on Evidence, Commands and Hints. */
  readonly dock: HTMLElement;
  /** Above the panes, outside the sticky head: the run choice card on a first visit. */
  readonly notice: HTMLElement;
  /** After the panes and never hidden with them: the phone's pinned answer bar (a fixed element inside a hidden
   *  pane would not render). */
  readonly bar: HTMLElement;
  readonly pane: (tab: CaseTab) => HTMLElement;
  readonly tab: () => CaseTab;
  readonly show: (tab: CaseTab, opts?: ShowOptions) => void;
  /** Which tabs are open, locked or hidden, and their counts. Shows the Question tab if the current one closed. */
  readonly setTabs: (available: TabAvailability, badges: TabBadges) => void;
  readonly available: () => TabAvailability;
  /** The answer dock shows on Evidence, Commands and Hints while this is on (a player with progress). */
  readonly setDock: (on: boolean) => void;
  readonly dispose: () => void;
};

/** The tabs that show the answer dock (the Question tab has the full form). */
const DOCK_TABS: readonly CaseTab[] = ["evidence", "commands", "hints"];

export type WorkspaceOptions = {
  readonly caseId: string;
  readonly initial: CaseTab;
  readonly available: TabAvailability;
  /** After a tab became visible (`first`: the first time this page shows it): mount lazy panes, set the title. */
  readonly onShow: (tab: CaseTab, first: boolean) => void;
};

/** The workspace on screen, for the G-then-key shortcuts. */
let current: Workspace | null = null;

export function createWorkspace(opts: WorkspaceOptions): Workspace {
  const shortcuts = loadSettings().keyShortcuts;
  const tabId = (t: CaseTab): string => `ws-tab-${t}`;
  const paneId = (t: CaseTab): string => `ws-pane-${t}`;
  let available = opts.available;
  let badges: TabBadges = { commands: null, hints: null };
  let selected: CaseTab = usableTab(opts.initial, available);
  const shown = new Set<CaseTab>();
  /** The content scroller's position per tab, so coming back to a tab lands where the player was. */
  const scrolls = new Map<CaseTab, number>();
  /**
   * The position when a tab is pressed: focusing a tab inside the sticky head can scroll the content area before
   * the click lands, so the leaving tab's position is taken on pointerdown.
   */
  let pressedAt: number | null = null;
  let dockOn = false;

  const label = (t: CaseTab): Child[] => {
    const tw = TW();
    if (t === "question") return [tw.paneQuestion];
    if (t === "evidence") return [tw.paneEvidence];
    if (t === "commands") {
      const n = badges.commands;
      return n === null ? [tw.paneCommands] : [tw.paneCommands, " ", h("span", { class: "tab-badge", "aria-hidden": "true" }, String(n)), h("span", { class: "visually-hidden" }, tw.commandsCount(n))];
    }
    if (t === "hints") {
      const hb = badges.hints;
      return hb === null
        ? [tw.paneHints]
        : [tw.paneHints, " ", h("span", { class: "tab-badge", "aria-hidden": "true", dir: "ltr" }, `${hb.used}/${hb.total}`), h("span", { class: "visually-hidden" }, tw.hintsCount(hb.used, hb.total))];
    }
    const locked = available.debrief === "locked";
    return [locked ? h("span", { class: "tab-lock", "aria-hidden": "true" }, "🔒") : null, tw.paneDebrief, locked ? h("span", { class: "visually-hidden" }, tw.debriefLockedSr) : null];
  };

  const tabs = new Map<CaseTab, HTMLButtonElement>();
  for (const t of CASE_TABS) {
    const tab = h("button", { type: "button", role: "tab", id: tabId(t), class: `wb-tab ws-tab ws-tab-${t}`, "aria-controls": paneId(t), "data-tab": t });
    tab.addEventListener("click", () => {
      if (available[t] === "open") show(t);
      // the locked debrief says why instead of doing nothing
      else if (available[t] === "locked") toast({ tone: "info", text: TW().debriefLockedTip });
    });
    tabs.set(t, tab);
  }
  const keysNote = shortcuts ? h("p", { id: "ws-keys", class: "visually-hidden" }, TW().tabKeys) : null;
  const tablist = h("div", { role: "tablist", class: "wb-tabs ws-tabs", "aria-label": TW().tabsLabel, "aria-describedby": keysNote?.id ?? null }, [...tabs.values()]);
  tablist.addEventListener("pointerdown", () => {
    pressedAt = contentScrollTop();
  });
  tablist.addEventListener("keydown", (ev) => {
    const rtl = getComputedStyle(tablist).direction === "rtl";
    const move =
      ev.key === "ArrowRight" ? (rtl ? "prev" : "next") : ev.key === "ArrowLeft" ? (rtl ? "next" : "prev") : ev.key === "Home" ? "first" : ev.key === "End" ? "last" : null;
    if (move === null) return;
    ev.preventDefault();
    show(stepTab(selected, available, move), { focusTab: true }); // automatic activation: the panes are already drawn
  });

  const panes = new Map<CaseTab, HTMLElement>();
  for (const t of CASE_TABS) {
    // Panes without their own controls up front are a tab stop (APG); Question and Debrief start with a heading.
    panes.set(t, h("section", { id: paneId(t), class: `ws-pane ws-pane-${t}`, role: "tabpanel", "aria-labelledby": tabId(t), tabindex: t === "hints" ? "0" : null }));
  }

  const status = h("header", { class: "case-head case-status", "aria-label": TW().statusLabel });
  const stepper = h("div", { class: "ws-stepper" });
  const dock = h("div", { class: "ws-dock" });
  const notice = h("div", { class: "ws-notice" });
  const bar = h("div", { class: "ws-bar" });
  const head = h("div", { class: "ws-head" }, status, h("div", { class: "ws-nav" }, stepper, tablist, keysNote), dock);
  const el = h("div", { class: "case-ws" }, head, notice, h("div", { class: "ws-panes" }, [...panes.values()]), bar);

  const sync = (): void => {
    el.dataset.tab = selected;
    for (const t of CASE_TABS) {
      const tab = tabs.get(t);
      const pane = panes.get(t);
      if (tab === undefined || pane === undefined) continue;
      setChildren(tab, label(t));
      const state = available[t];
      tab.hidden = state === "hidden";
      tab.setAttribute("aria-selected", String(t === selected));
      tab.tabIndex = t === selected ? 0 : -1;
      if (state === "locked") tab.setAttribute("aria-disabled", "true");
      else tab.removeAttribute("aria-disabled");
      pane.hidden = t !== selected;
    }
    // before any scroll is restored: the dock's height is part of the page above the panes
    dock.hidden = !dockOn || !DOCK_TABS.includes(selected);
  };

  function show(t: CaseTab, showOpts: ShowOptions = {}): void {
    const next = usableTab(t, available);
    const prev = selected;
    if (next !== prev) scrolls.set(prev, pressedAt ?? contentScrollTop());
    pressedAt = null;
    selected = next;
    sync();
    // The Evidence tab fills the content area (its log scrolls inside); every other tab scrolls as a page.
    setLayout(next === "evidence" ? "fit" : "scroll");
    if (next !== prev) scrollContentTo(scrolls.get(next) ?? 0);
    if (showOpts.quiet !== true) {
      writeLastTab(opts.caseId, next);
      const [path, query] = window.location.hash.split("?");
      const wanted = caseTabHash(opts.caseId, next, new URLSearchParams(query ?? ""));
      if (window.location.hash !== wanted && path !== undefined) history.replaceState(history.state, "", wanted);
    }
    const first = !shown.has(next);
    shown.add(next);
    opts.onShow(next, first);
    if (showOpts.focusTab === true) tabs.get(next)?.focus();
  }

  const handle: Workspace = {
    el,
    status,
    stepper,
    dock,
    notice,
    bar,
    pane: (t) => panes.get(t) ?? el,
    tab: () => selected,
    show,
    setTabs: (nextAvailable, nextBadges) => {
      available = nextAvailable;
      badges = nextBadges;
      if (available[selected] !== "open") show("question");
      else sync();
    },
    available: () => available,
    setDock: (on) => {
      dockOn = on;
      sync();
    },
    dispose: () => {
      if (current === handle) current = null;
      setLayout("scroll");
    },
  };
  sync();
  current = handle;
  bindTabShortcuts();
  return handle;
}

/* ---------- G then Q/E/C/H/D (#213, #281), off with the ⚙ "Shortcut keys" setting (WCAG 2.1.4) ---------- */

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

let bound = false;
let armedUntil = 0;

function bindTabShortcuts(): void {
  if (bound) return;
  bound = true;
  document.addEventListener("keydown", (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented || ev.repeat) return;
    const ws = current;
    if (ws === null || !ws.el.isConnected || !loadSettings().keyShortcuts || isTypingTarget(ev.target)) return;
    if (document.querySelector("dialog[open]") !== null) return;
    const key = ev.key.toLowerCase();
    if (Date.now() < armedUntil) {
      armedUntil = 0;
      const tab = CASE_TABS.find((t) => TAB_KEYS[t] === key);
      if (tab === undefined || ws.available()[tab] !== "open") return;
      ev.preventDefault();
      ws.show(tab, { focusTab: true });
      return;
    }
    if (key === "g") armedUntil = Date.now() + 1500;
  });
}
