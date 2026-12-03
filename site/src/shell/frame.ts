// The app frame's content area: what a view brings besides `main` (shell/types.ts ViewResult).
// - `nav`: nested items under a global-nav item (shell/nav.ts showSubNav);
// - `aside`: a page panel beside #app with its own scroll above 1024px; up to 1024px a page-header button opens
//   the same element in a start-edge Sheet (moved, never cloned, so its state survives);
// - `header`: the page header row above #app;
// - `layout`: "fit" pins the page to the content area's height so its panels scroll inside themselves.
// The content area (main.app-content) is the only scroller besides the nav; the frame itself is 100dvh.
// It also owns the announcements (#228): compact dismissible notices at the top of the content area (the site's,
// for its audience and case, and on a case's pages the classes' notes scoped to that case), and the guest banner
// (#176): a quiet "create an account" line on a guest's first page, folded into the account chip after it.
import { announcementText } from "../../shared/contract";
import type { Announcement } from "../../shared/contract";
import { getLang } from "../i18n/i18n";
import { TG } from "../i18n/strings-game";
import { TN } from "../i18n/strings-notices";
import { glancedClasses } from "../lib/challenges";
import { cachedMyClasses } from "../lib/class-api";
import { appendChildren, h, html, setChildren, type Child } from "../lib/dom";
import { cachedEvent, onEventChange } from "../lib/event";
import { cachedAccount, isAdmin, isGuest, onAccountChange, onSessionExtrasChange, sessionAnnouncement } from "../lib/session";
import { TGu } from "../i18n/strings-guest";
import { banner, openDialog, openSheet, type BannerHandle, type DialogHandle } from "../lib/overlay";
import { ICONS } from "./icons";
import { routeParts, showSubNav } from "./nav";
import { scrollContentTo } from "./scroll";
import type { PageAside, ViewResult } from "./types";

const NARROW = "(max-width: 1024px)";

type Parts = { content: HTMLElement; header: HTMLElement; aside: HTMLElement; notice: HTMLElement };
let parts: Parts | null = null;
let currentAside: PageAside | null = null;
let asideDrawer: { handle: DialogHandle<string>; content: HTMLElement } | null = null;

/** Wires the frame's content area. Call once. */
export function initFrame(p: Parts): void {
  parts = p;
  const dock = h("div", { class: "announce-dock" });
  p.notice.append(createAnnouncements(dock), createGuestBanner(), dock);
  // B-10: the docked announcements' height, so the toasts stack above them (the toast host adds its own gap).
  const root = document.documentElement;
  const measureDock = (): void => {
    const height = dock.getBoundingClientRect().height;
    if (height > 0) root.style.setProperty("--announce-dock-h", `${Math.ceil(height)}px`);
    else root.style.removeProperty("--announce-dock-h");
  };
  if (typeof ResizeObserver === "function") new ResizeObserver(measureDock).observe(dock);
  window.matchMedia(NARROW).addEventListener("change", (ev) => {
    if (!ev.matches) closeAsideDrawer();
  });
}

/** Puts a view's nav section, page panel, header and layout on screen (main is mounted by the router). */
export function showPage(view: Pick<ViewResult, "nav" | "aside" | "sidebar" | "header" | "layout"> | null): void {
  showSubNav(view?.nav ?? null);
  showAside(view?.aside ?? view?.sidebar ?? null);
  drawHeader(view?.header ?? null);
  if (parts !== null) {
    if (view?.layout === "fit") parts.content.setAttribute("data-layout", "fit");
    else parts.content.removeAttribute("data-layout");
  }
}

/**
 * Switches the current page between "scroll" and "fit" without remounting it: the case workspace (#281) fits the
 * content area while its Evidence tab is open and scrolls on every other tab.
 */
export function setLayout(layout: "scroll" | "fit"): void {
  if (parts === null) return;
  if (layout === "fit") parts.content.setAttribute("data-layout", "fit");
  else parts.content.removeAttribute("data-layout");
}

/** Reserves (or releases) the page-panel column before the next view has loaded, so nothing shifts. */
export function reserveAside(on: boolean): void {
  if (on) document.documentElement.setAttribute("data-aside-page", "");
  else document.documentElement.removeAttribute("data-aside-page");
}

/** Back to the top of the content area (a navigation, not a language switch). */
export function resetContentScroll(): void {
  scrollContentTo(0);
}

function showAside(spec: PageAside | null): void {
  closeAsideDrawer();
  currentAside = spec;
  reserveAside(spec !== null);
  if (parts === null) return;
  const el = parts.aside;
  if (spec === null) {
    el.removeAttribute("aria-label");
    setChildren(el);
    return;
  }
  el.setAttribute("aria-label", spec.label);
  setChildren(el, spec.content);
}

/** Retitles the narrow-screen button of the page panel whose content is `content` (when it is on screen). */
export function setAsideTrigger(content: HTMLElement, text: string): void {
  if (currentAside === null || currentAside.content !== content) return;
  currentAside.trigger = text;
  const label = parts?.header.querySelector(".aside-trigger-label");
  if (label) label.textContent = text;
}

function drawHeader(header: Child): void {
  if (parts === null) return;
  const el = parts.header;
  const spec = currentAside;
  const trigger =
    spec === null
      ? null
      : h(
          "button",
          // its visible label is its name (WCAG 2.5.3, #249): an aria-label of "Open <panel>" hid the words on it
          { type: "button", class: "btn btn-sm aside-trigger", "aria-haspopup": "dialog", onclick: openAsideDrawer },
          html("span", { class: "icon", "aria-hidden": "true" }, ICONS.panel),
          h("span", { class: "aside-trigger-label" }, spec.trigger ?? spec.label),
        );
  setChildren(el);
  appendChildren(el, [trigger, header]);
  el.classList.toggle("has-header", header !== null && header !== undefined && header !== false);
  el.classList.toggle("has-trigger", trigger !== null);
}

/** Opens the page panel in a Sheet from the inline-start edge (up to 1024px). */
export function openAsideDrawer(): void {
  const spec = currentAside;
  if (spec === null || asideDrawer !== null) return;
  const content = spec.content;
  const handle = openSheet({ side: "start", title: spec.label, body: content, className: "aside-sheet" });
  const opened = { handle, content };
  asideDrawer = opened;
  handle.el.addEventListener(
    "click",
    (ev) => {
      const t = ev.target;
      if (t instanceof Element && content.contains(t) && t.closest("a[href], [data-sidebar-close]") !== null) closeAsideDrawer();
    },
    true,
  );
  const back = (): void => restoreAside(opened);
  handle.result.then(back, back);
}

export function closeAsideDrawer(): void {
  const open = asideDrawer;
  if (open === null) return;
  open.handle.close(null);
  restoreAside(open);
}

function restoreAside(open: { handle: DialogHandle<string>; content: HTMLElement }): void {
  if (asideDrawer === open) asideDrawer = null;
  if (parts !== null && currentAside?.content === open.content && open.content.parentElement !== parts.aside) parts.aside.append(open.content);
}

/* ---------- the announcements (#228) ---------- */

/**
 * Dismissed announcements, by version: a short hash of everything that makes up one (text in both languages,
 * level, audience, class, case), so an edit shows again while a reload doesn't. The pre-#228 key held the text.
 */
const DISMISSED_KEY = "il.announce.dismissed.v2";
const LEGACY_DISMISSED_KEY = "il.announce.dismissed";
const MAX_DISMISSED = 30;

function readDismissed(): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}
function readLegacyDismissed(): string | null {
  try {
    return window.localStorage.getItem(LEGACY_DISMISSED_KEY);
  } catch {
    return null;
  }
}
function writeDismissed(list: readonly string[]): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(list.slice(-MAX_DISMISSED)));
  } catch {
    /* storage blocked: the notice just stays dismissed for this page load */
  }
}

/** FNV-1a, 32 bits, base 36: short and stable; it only tells versions apart, it protects nothing. */
function versionOf(parts: readonly (string | null)[]): string {
  let hash = 0x811c9dc5;
  for (const ch of JSON.stringify(parts)) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/** One banner to show: the site announcement or a class's (on a case route, scoped to that case). */
type AnnouncementItem = {
  readonly key: string;
  readonly version: string;
  /** an announcement shaped like a pre-#228 one: its text, which the old key may have dismissed */
  readonly legacyText: string | null;
  readonly text: string;
  readonly level: "info" | "warning";
  readonly label: string;
};

const itemOf = (a: Announcement, key: string, label: string): AnnouncementItem => ({
  key,
  version: versionOf([key, a.text, a.textHe, a.level, a.audience, a.classId, a.caseId]),
  legacyText: key === "site" && a.textHe === "" && a.audience === "everyone" && a.caseId === null ? a.text : null,
  text: announcementText(a, getLang()),
  level: a.level,
  label,
});

/** The case id of the route on screen (#/case/<id>/...), or null. */
const routeCaseId = (): string | null => {
  const [section, id] = routeParts();
  return section === "case" && id !== undefined && id !== "" ? id : null;
};

/**
 * The site announcement for this visitor on this route: the targeted one from the session call (signed-in players,
 * a class) or the public one from /api/event (everyone, guests). A guests-only one shows to guests only; a case-
 * scoped one only on that case's routes.
 */
function siteItem(): AnnouncementItem | null {
  const a = sessionAnnouncement() ?? cachedEvent()?.announcement ?? null;
  if (a === null) return null;
  const account = cachedAccount();
  if (a.audience === "guests" && !isGuest(account)) return null;
  if ((a.audience === "signed-in" || a.audience === "class") && (account === null || isGuest(account))) return null;
  if (a.caseId !== null && a.caseId !== routeCaseId()) return null;
  return itemOf(a, "site", TG().announcement);
}

/** My classes' announcements scoped to the case on screen (unscoped ones live on home and the class page). */
type ClassNote = { readonly id: string; readonly name: string; readonly a: Announcement };
const CLASS_NOTES_MAX_AGE_MS = 10 * 60_000;
let classNotes: { readonly caseId: string; readonly list: readonly ClassNote[] } | null = null;

function classItems(): AnnouncementItem[] {
  const caseId = routeCaseId();
  if (caseId === null || classNotes === null || classNotes.caseId !== caseId) return [];
  return classNotes.list.map(({ id, name, a }) => itemOf(a, `class:${id}`, TN().classAnnouncement(name)));
}

/**
 * The announcements: compact dismissible banners (lib/overlay.ts), one line each on case routes with a More/Less
 * toggle. A dismissed version stays dismissed. Class notes come from the class lookup the case page already makes
 * (GET /api/classes, shared and cached 10 minutes): no request of their own.
 *
 * #237: one that is known when the frame mounts, or that a navigation brings, sits at the top of the content area.
 * One that arrives later (the event poll, the session, a class lookup) would push the page already on screen down,
 * so it floats over the bottom edge in `dock`, folded to one line, and takes its place at the top on the next
 * navigation.
 */
function createAnnouncements(dock: HTMLElement): HTMLElement {
  const stack = h("div", { class: "announce-stack" });
  let dismissed = readDismissed();
  const legacy = readLegacyDismissed();
  const shown = new Map<string, { readonly handle: BannerHandle; version: string }>();

  const isDismissed = (i: AnnouncementItem): boolean => dismissed.includes(i.version) || (legacy !== null && i.legacyText === legacy);

  /** The docked ones, by key, and the address they arrived on. */
  const docked = new Set<string>();
  let dockedOn = "";

  /** `late`: what is new in this draw arrived on a page already on screen. */
  const draw = (late: boolean): void => {
    const visible = [siteItem(), ...classItems()].filter((i): i is AnnouncementItem => i !== null && !isDismissed(i));
    const compact = routeCaseId() !== null;
    for (const [key, entry] of shown) {
      if (visible.some((i) => i.key === key)) continue;
      entry.handle.el.remove();
      shown.delete(key);
      docked.delete(key);
    }
    for (const item of visible) {
      let entry = shown.get(item.key);
      if (entry === undefined) {
        const key = item.key;
        const handle = banner({
          tone: "info",
          text: "",
          dismissible: true,
          expandable: true,
          label: item.label,
          className: "announce",
          onDismiss: () => {
            const version = shown.get(key)?.version;
            if (version === undefined) return;
            dismissed = [...dismissed.filter((v) => v !== version), version];
            writeDismissed(dismissed);
            draw(false);
          },
        });
        handle.el.dataset.announce = key;
        entry = { handle, version: item.version };
        shown.set(key, entry);
        if (late) {
          docked.add(key);
          dockedOn = window.location.hash;
        }
      }
      entry.version = item.version;
      entry.handle.el.setAttribute("aria-label", item.label);
      entry.handle.update({ tone: item.level === "warning" ? "warning" : "info", text: item.text });
      const isDocked = docked.has(item.key);
      (isDocked ? dock : stack).append(entry.handle.el); // keeps the order: the site announcement first, then the classes'
      entry.handle.show();
      entry.handle.setCompact(compact || isDocked);
    }
  };

  const loadClassNotes = (): void => {
    const caseId = routeCaseId();
    const account = cachedAccount();
    if (caseId === null || account === null || isGuest(account) || isAdmin(account)) return;
    if (classNotes?.caseId === caseId) return;
    // The same shared copy the case page reads (components/classEventStatus.ts, at most ten minutes old).
    cachedMyClasses(account.id, CLASS_NOTES_MAX_AGE_MS)
      .then((summaries) => {
        if (routeCaseId() !== caseId) return;
        const list = glancedClasses(summaries).flatMap((c): ClassNote[] => {
          const a = c.glance.event.announcement;
          return a !== null && a.caseId === caseId ? [{ id: c.id, name: c.name, a }] : [];
        });
        classNotes = { caseId, list };
        draw(true);
      })
      .catch(() => undefined);
  };

  draw(false); // a remembered event draws at first paint (no layout shift); polling then updates it
  onEventChange(() => draw(true));
  onSessionExtrasChange(() => draw(true));
  onAccountChange(() => {
    classNotes = null;
    loadClassNotes();
    draw(true);
  });
  window.addEventListener("hashchange", () => {
    if (window.location.hash !== dockedOn) docked.clear(); // a new page: the docked ones take their place at the top
    loadClassNotes();
    draw(false); // a route change re-scopes and re-folds; a language switch re-labels
  });
  loadClassNotes();
  return stack;
}

/* ---------- the guest banner (#176) ---------- */

/** Opens the upgrade form (loaded on demand: most visitors are never guests). */
export function openGuestUpgrade(): void {
  void import("../views/guest").then((m) => m.openUpgradeDialog());
}

/** Opens "Sign in and keep this progress" (#227), for a guest who already has an account. */
export function openKeepProgress(): void {
  void import("../views/guest").then((m) => m.openKeepProgressDialog());
}

/**
 * A guest who signs out can never get back in (#176), so every sign-out a guest can reach asks first (#206): the
 * account menu and "not you? switch" on a case. "Create an account first" opens the upgrade form instead.
 * Resolves true only when the guest chose to sign out and lose the progress.
 */
export async function confirmGuestSignOut(): Promise<boolean> {
  const choice = await openDialog<"cancel" | "upgrade" | "leave">({
    size: "sm",
    role: "alertdialog",
    className: "ov-confirm is-danger",
    title: TGu().signOutTitle,
    body: h("p", {}, TGu().signOutBody),
    actions: [
      { value: "cancel", label: TGu().cancel, tone: "ghost", autofocus: true },
      { value: "upgrade", label: TGu().createFirst, tone: "primary" },
      { value: "leave", label: TGu().signOutConfirm, tone: "danger" },
    ],
  });
  if (choice === "upgrade") openGuestUpgrade();
  return choice === "leave";
}

/** Set once a guest has seen the note in full (#228); from then on it lives in the account chip. */
const GUEST_NOTE_KEY = "il.guestNote.seen";
/** A page the guest left sooner than this (a redirect right after the guest started) doesn't count as the view. */
const GUEST_NOTE_MIN_VIEW_MS = 1500;
function guestNoteSeen(): boolean {
  try {
    return window.localStorage.getItem(GUEST_NOTE_KEY) === "1";
  } catch {
    return false;
  }
}
function markGuestNoteSeen(): void {
  try {
    window.localStorage.setItem(GUEST_NOTE_KEY, "1");
  } catch {
    /* storage blocked: the note shows once per page load instead */
  }
}

/** The page on screen, without its sub-route: a case's stages, Toolbox and Explorer are one page here. */
const pageKey = (): string => routeParts().slice(0, 2).join("/");

/**
 * The guests' one quiet prompt (#227), saying plainly that the progress lives only in this browser and idle guests
 * are deleted. Not dismissible, since the progress is at stake. #228: it shows in full on the first page a guest
 * sees; from the next page on it folds into the account chip (a marker on the avatar, the same note at the top of
 * the account menu: shell/accountMenu.ts). The louder asks come only at the right moments (views/guestSave.ts).
 */
function createGuestBanner(): HTMLElement {
  const notice = banner({
    tone: "info",
    text: TGu().bannerText,
    label: TGu().bannerLabel,
    className: "guest-banner",
    expandable: true,
    action: { label: () => TGu().createAccount, run: openGuestUpgrade },
    secondaryAction: { label: () => TGu().signIn, run: openKeepProgress },
  });
  let state: { kind: "unseen" } | { kind: "showing"; page: string; since: number } | { kind: "folded" } = guestNoteSeen() ? { kind: "folded" } : { kind: "unseen" };
  const draw = (): void => {
    if (!isGuest(cachedAccount())) {
      notice.hide();
      return;
    }
    if (state.kind === "unseen") {
      state = { kind: "showing", page: pageKey(), since: Date.now() };
      markGuestNoteSeen();
    } else if (state.kind === "showing" && state.page !== pageKey()) {
      // A page left at once was not a view: "Play as a guest first" starts the guest and then opens the case.
      state = Date.now() - state.since < GUEST_NOTE_MIN_VIEW_MS ? { kind: "showing", page: pageKey(), since: Date.now() } : { kind: "folded" };
    }
    if (state.kind === "folded") {
      notice.hide();
      return;
    }
    notice.el.setAttribute("aria-label", TGu().bannerLabel);
    notice.update({ text: TGu().bannerText });
    notice.show();
    notice.setCompact(routeCaseId() !== null);
  };
  draw();
  onAccountChange(draw);
  window.addEventListener("hashchange", draw); // folds on the next page, re-labels on a language change
  return notice.el;
}
