import "./styles.css";
import { applyLang, getLang, isRelabel, loadHebrew, noteRoute } from "./i18n/i18n";
import { T } from "./i18n/strings-player";
import {
  caseSummary,
  catalogFailed,
  catalogLoading,
  catalogReady,
  catalogRevalidated,
  catalogSettled,
  loadAllCases,
  loadCase,
  onCatalogChange,
  reloadCatalog,
  snapshotChanged,
} from "./content/load";
import { h, setChildren, type Child } from "./lib/dom";
import type { View, ViewResult } from "./shell/types";
import { closeOverlays, toast } from "./lib/overlay";
import { TA } from "./i18n/strings-account";
import { TO } from "./i18n/strings-onboard";
import { TE } from "./i18n/strings-errors";
import { claimReload, classifyLoadError, clearReloadGuard, isChunkLoadError } from "./lib/load-recovery";
import { homeView } from "./views/home";
import { landingView } from "./views/landing";
import { playNow } from "./lib/playNow";
import { renderLeaderboard, stopLeaderboard } from "./views/leaderboard";
import { applyPendingRestore, labelStatic } from "./shell/lang";
import { mountNav } from "./shell/nav";
import { mountTopbar } from "./shell/topbar";
import { initFrame, reserveAside, resetContentScroll, showPage } from "./shell/frame";
import { applySettings, loadSettings } from "./shell/settings";
import { focusRoute } from "./shell/routeFocus";
import { parseSettingsRoute } from "./lib/settings-route";
import { legacyCaseRedirect, paneRedirect } from "./lib/case-tabs";
import { likelyFrame, loadToday } from "./lib/session";
import { startProgress } from "./lib/early-progress";
import { initCasePrefetch, prefetchWhenIdle } from "./lib/prefetch";
import { noteRouteStart, routeSkeleton, type SkeletonKind } from "./shell/skeleton";
import { createCaseNav } from "./views/caseNav";
import { brandMark } from "./components/brand";
import { watchInstall } from "./lib/install";

const root = document.getElementById("app");
if (!(root instanceof HTMLElement)) throw new Error("#app root missing");
const appRoot: HTMLElement = root;

/** Draws the frame and the first route; in Hebrew only once its tables are in (`boot` at the end of this file). */
function start(): void {
  applySettings(loadSettings()); // settings-boot.js already did this before first paint; resync in case it failed
  applyLang();
  labelStatic();

  /* ---------- app frame: global nav, top bar, content area (src/shell/) ---------- */
  const navEl = document.getElementById("app-nav");
  if (navEl instanceof HTMLElement) mountNav(navEl);
  const topbarEl = document.querySelector("header.topbar");
  if (topbarEl instanceof HTMLElement) mountTopbar(topbarEl);
  const contentEl = document.querySelector("main.app-content");
  const pageHeaderEl = document.querySelector(".page-header");
  const asideEl = document.querySelector("aside.page-aside");
  const noticeEl = document.querySelector(".app-notice");
  if (contentEl instanceof HTMLElement && pageHeaderEl instanceof HTMLElement && asideEl instanceof HTMLElement && noticeEl instanceof HTMLElement) {
    // index.html's static announcement held the place (#237); the frame's own banner takes it in the same frame
    noticeEl.querySelector(".boot-notice")?.remove();
    initFrame({ content: contentEl, header: pageHeaderEl, aside: asideEl, notice: noticeEl });
  }
  new MutationObserver(() => applyPendingRestore()).observe(appRoot, { childList: true, subtree: true });

  window.addEventListener("hashchange", () => {
    noteRouteStart(); // a navigation (or a language switch): the skeleton delay counts from here
    route();
  });
  route();
  initCasePrefetch(loadCaseViews); // a resting pointer or focus on a case link loads that case ahead of the click
  // A case drawn from the catalog snapshot that the live catalog has since dropped or republished: draw it again
  // from the live catalog (its new content, or the "not found" card). Once per page load at most (#244).
  const redrawn = new Set<string>();
  onCatalogChange(() => {
    const parts = window.location.hash.replace(/^#\/?/, "").split("?")[0]?.split("/") ?? [];
    const id = parts[0] === "case" && parts[1] !== undefined ? decodeURIComponent(parts[1]) : null;
    if (id === null || redrawn.has(id) || !snapshotChanged(id)) return;
    redrawn.add(id);
    caseViews?.stopCaseTimers(); // so the router mounts the case again instead of adopting the page on screen
    route();
  });
}

/* ---------- global safety net: never white-screen ---------- */
// Uncaught errors become error toasts (lib/overlay.ts): they stay until dismissed and repeats count up.
window.addEventListener("error", (ev) => {
  console.error(ev.error ?? ev.message);
  toast({ tone: "error", text: T().toastError });
});
window.addEventListener("unhandledrejection", (ev) => {
  console.error(ev.reason);
  toast({ tone: "error", text: T().toastRequestFailed });
});

/** Puts a view on screen: its main content in #app, its nav section, page panel and header in the frame, then starts it. */
function mount(view: ViewResult): void {
  // A language switch re-renders the route: the new view starts from the old page's nodes, as views did
  // when they drew into #app itself, so they can carry over what was typed (auth's draft, field restore).
  if (isRelabel() && view.main.childNodes.length === 0) {
    const only = appRoot.childElementCount === 1 ? appRoot.firstElementChild : null;
    const old = only instanceof HTMLElement && only.classList.contains("view") ? only : appRoot;
    view.main.append(...old.childNodes);
  }
  const relabel = isRelabel();
  fillApp(view.main);
  showPage(view);
  view.start?.();
  // A new page takes focus on its h1 (#246); a language switch or same-page redraw keeps focus where it is.
  focusRoute(appRoot.closest("main") ?? appRoot, relabel);
}

/** Puts a page (or a card) in #app: whatever was loading is done, so #app is no longer busy. */
function fillApp(...nodes: Node[]): void {
  setChildren(appRoot, ...nodes);
  appRoot.removeAttribute("aria-busy");
}

/** Adapter for the views still written as `render(root)`: they draw into a layout-neutral wrapper, full width. */
function legacy(render: (root: HTMLElement) => void): View {
  return () => {
    const main = h("div", { class: "view" });
    return { main, start: () => render(main) };
  };
}

function titleParts(message: string, id: string | undefined): Child[] {
  const at = id === undefined || id === "" ? -1 : message.indexOf(id);
  if (id === undefined || at < 0) return [message];
  return [message.slice(0, at), h("bdi", { dir: "ltr", class: "not-found-id" }, id), message.slice(at + id.length)];
}

/**
 * The branded error card (#332): the mark over the card's own content. The mark is decorative; the heading names
 * the page. `.error-card` gives the shared look; each card keeps its own class and role.
 */
function errorCard(cls: string, attrs: Record<string, string>, ...children: Child[]): HTMLElement {
  return h("section", { class: `center-card error-card ${cls}`, ...attrs }, h("p", { class: "error-card-mark", "aria-hidden": "true" }, brandMark(40)), ...children);
}

/** `id`, when given, is the unknown case id inside the message: it renders as one isolated LTR run that does not
 * break (A-18: in Hebrew it split at a hyphen and took the quotes with it). */
function notFound(message: string, id?: string): void {
  document.title = T().notFoundTitle;
  showPage(null);
  fillApp(
    errorCard(
      "not-found",
      {},
      h("p", { class: "not-found-code mono" }, "404"),
      h("h1", {}, ...titleParts(message, id)),
      message === TO().notOnRunbook ? h("p", { class: "muted" }, TO().notFoundHint) : null,
      // the one dry line (docs/BRAND.md): only on the plain "no such page", not on a missing case
      id === undefined ? h("p", { class: "error-card-voice" }, TE().notFoundLine) : null,
      h(
        "div",
        { class: "row-center" },
        h("a", { class: "btn btn-primary", href: "#/cases" }, T().backToCases),
        h("a", { class: "btn btn-ghost", href: "#/home" }, TE().backHome),
        h("a", { class: "btn btn-ghost", href: "#/leaderboard" }, TO().toLeaderboard),
      ),
    ),
  );
}

/** The router itself threw (#332): not a 404. Try again runs the route once more; Home is the way out. */
function pageBroke(): void {
  document.title = TE().loadFailedPageTitle;
  showPage(null);
  fillApp(
    errorCard(
      "page-broke",
      { role: "alert" },
      h("h1", {}, TE().brokeTitle),
      h("p", { class: "muted" }, TE().brokeLine),
      h(
        "div",
        { class: "row-center" },
        h("button", { type: "button", class: "btn btn-primary", onclick: () => route() }, T().tryAgain),
        h("a", { class: "btn btn-ghost", href: "#/home" }, TE().backHome),
      ),
    ),
  );
}

/* ---------- load failures (#208, #209): "couldn't load" is not "not found" ---------- */

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Set while the "couldn't load" card is on screen: what Try again (and coming back online) runs. */
let failedRetry: (() => void) | null = null;
let reloading = false;

/** Try again: fetch the catalog again if it was the part that failed, then run the route from the start. */
function retryRoute(): void {
  if (catalogFailed()) void reloadCatalog();
  route();
}

/**
 * A route's code is gone (a deploy replaced its chunk): reload once, with a note. False when the one reload
 * was already spent (sessionStorage guard) or storage is blocked; the caller then shows the "couldn't load" card.
 */
function reloadForUpdate(): boolean {
  if (reloading) return true;
  if (!claimReload(sessionStore(), Date.now())) return false;
  reloading = true;
  failedRetry = null;
  showPage(null);
  fillApp(errorCard("updating", { role: "status" }, h("p", { class: "muted" }, TE().updatedReloading)));
  window.setTimeout(() => window.location.reload(), 300);
  return true;
}

/** The "couldn't load" card: offline, a server error, or failed content, catalog or code. Never a 404. */
function loadFailed(err: unknown): void {
  const kind = classifyLoadError(err, navigator.onLine);
  // A failed module import stays failed in this document: only a reload fetches it again.
  const needsReload = kind !== "offline" && isChunkLoadError(err);
  const retry = needsReload ? (): void => window.location.reload() : retryRoute;
  failedRetry = retry;
  document.title = TE().loadFailedPageTitle;
  showPage(null);
  const body =
    kind === "offline" ? TE().loadFailedOffline : needsReload ? TE().loadFailedCode : kind === "server" ? TE().loadFailedServer : TE().loadFailedOther;
  fillApp(
    errorCard(
      "load-failed",
      { role: "alert" },
      h("h1", {}, TE().loadFailedTitle),
      h("p", { class: "muted" }, body),
      // the dry line only when nothing is wrong on our side (docs/BRAND.md: no wit on a real failure)
      kind === "offline" ? h("p", { class: "error-card-voice" }, TE().offlineLine) : null,
      h(
        "div",
        { class: "row-center" },
        h("button", { type: "button", class: "btn btn-primary", onclick: retry }, needsReload ? TE().reloadPage : T().tryAgain),
        h("a", { class: "btn btn-ghost", href: "#/cases" }, T().backToCases),
      ),
    ),
  );
}

// Back online with the card up: try again without waiting for a click.
window.addEventListener("online", () => failedRetry?.());

// Vite's preload helper fires this when a dynamic import, its dependencies or its CSS fail. Reloading here covers
// every dynamic import, not only the router's. No preventDefault: that would make the import resolve to
// undefined, and the caller would take a missing module for a loaded one. The import still rejects.
window.addEventListener("vite:preloadError", () => {
  if (navigator.onLine) reloadForUpdate();
});

/**
 * The route's skeleton in #app (#237): its own layout in placeholder blocks, shown 150 ms into the navigation
 * (shell/skeleton.ts; on the first route that clock is the page load's, like index.html's static skeleton, so
 * nothing blinks), with #app aria-busy until the page is mounted.
 */
function loadingView(kind: SkeletonKind = "page", title: string | null = null): void {
  setChildren(appRoot, routeSkeleton(kind, { title }));
  appRoot.setAttribute("aria-busy", "true");
}

/**
 * Render a view whose code or content loads asynchronously. A language switch keeps the current page up
 * until the re-render is ready (no skeleton flash); a navigation shows the route's skeleton.
 */
function lazyView(load: () => Promise<View>, kind: SkeletonKind = "page", title: string | null = null): void {
  if (!isRelabel() || appRoot.childElementCount === 0) loadingView(kind, title);
  const token = routeToken;
  // The lazy pages' Hebrew tables (the case, its tools, the console) load beside their code.
  Promise.all([load(), getLang() === "he" ? loadHebrew("more").catch(() => undefined) : undefined])
    .then(([view]) => {
      if (token === routeToken) mount(view());
      clearReloadGuard(sessionStore()); // this route's code loaded and ran: a later deploy may reload once again
    })
    .catch((err: unknown) => {
      console.error(err);
      if (reloading || token !== routeToken) return;
      if (navigator.onLine && isChunkLoadError(err) && reloadForUpdate()) return;
      loadFailed(err);
    });
}

let routeToken = 0;
/** Case ids already re-checked against a fresh catalog (once per page load, so an unknown id can't loop). */
const recheckedCases = new Set<string>();

/*
 * The case workspace, stats and sign-in views (and the markdown renderer they pull in) are chunks of their
 * own. Every view that uses the account gate imports the auth view, so each of their loaders also loads it
 * here: whenever auth's timers could be running, `authView` is set and the router can stop them.
 */
type AuthView = typeof import("./views/auth");
type CaseViews = typeof import("./views/case");
let authView: AuthView | null = null;
let caseViews: CaseViews | null = null;
/** The class page and class management (#182): their timers stop on every route change once loaded. */
type ClassPage = typeof import("./views/classPage");
type ClassManage = typeof import("./views/classManage");
let classPage: ClassPage | null = null;
let classManage: ClassManage | null = null;
const loadClassPage = (): Promise<ClassPage> => Promise.all([import("./views/classPage"), loadAuthView()]).then(([m]) => (classPage = m));
const loadClassManage = (): Promise<ClassManage> => Promise.all([import("./views/classManage"), loadAuthView()]).then(([m]) => (classManage = m));
const loadAuthView = (): Promise<AuthView> => import("./views/auth").then((m) => (authView = m));
const loadCaseViews = (): Promise<CaseViews> => Promise.all([import("./views/case"), loadAuthView()]).then(([caseView]) => (caseViews = caseView));

/** Every case (the dashboards show all titles); a failed catalog rejects, so the route shows "couldn't load". */
const loadEveryCase = (): Promise<void> =>
  loadAllCases().then(() => {
    if (catalogFailed()) throw new Error("The case catalog could not be loaded.");
  });

/**
 * Does `id` name a case this site can show? The content API's catalog (GET /api/cases) is the only list of
 * cases; the router asks before loading any case content. Kept as its own function so the check has one home.
 */
function isKnownCase(id: string): boolean {
  return caseSummary(id) !== undefined;
}

/**
 * Routes whose view has a page panel: the settings sections list (#219). The column is reserved while the view
 * loads. The case workspace (#281) has none: its Explorer draws its own files pane and its Commands tab its own
 * controls. public/settings-boot.js runs the same test before first paint; keep them in step.
 */
function asideRoute(parts: readonly string[]): boolean {
  return parseSettingsRoute(parts)?.kind === "section";
}

function route(): void {
  routeToken++;
  failedRetry = null;
  if (reloading) return; // the page is about to reload for a new deploy
  // Strip the "?query" part (the case tab and the Explorer's state: #/case/<id>?tab=evidence&f=...) before matching.
  const [path, queryString] = window.location.hash.replace(/^#\/?/, "").split("?");
  const hash = path ?? "";
  const query = new URLSearchParams(queryString ?? "");
  const parts = hash.split("/").filter((part) => part.length > 0).map(decodeURIComponent);
  noteRoute();
  // #281: the Explorer and the Toolbox are tabs of the case workspace now; their old addresses (and the
  // workbench's ?pane=) go there with their queries, replacing themselves in the history.
  const caseRedirect = legacyCaseRedirect(parts, query) ?? (parts[0] === "case" && parts[1] !== undefined && parts.length === 2 ? paneRedirect(parts[1], query) : null);
  if (caseRedirect !== null) {
    window.location.replace(caseRedirect);
    return;
  }
  // A tab or Explorer link while that case's workspace is on screen: it follows the link in place, so nothing
  // remounts (the Explorer, the drafts and the scroll stay). A language switch still re-renders the page.
  // Overlays (a tooltip, a menu) belong to what was on screen, as on any navigation (#282).
  if (!isRelabel() && parts[0] === "case" && parts[1] !== undefined && parts.length === 2 && caseViews?.adoptCaseRoute(parts[1], query) === true) {
    closeOverlays();
    return;
  }
  caseViews?.stopCaseTimers();
  authView?.stopAuthTimers();
  stopLeaderboard();
  classPage?.stopClassPage();
  classManage?.stopClassManage(window.location.hash);
  if (!isRelabel()) {
    closeOverlays(); // a dialog or menu belongs to the page it was opened on
    resetContentScroll();
    // The next page's panel column is there (or gone) before its code loads, so it never shifts in.
    if (asideRoute(parts)) reserveAside(true);
    else showPage(null);
  }

  try {
    // #279: #/ is the landing for everyone; Home (#/home) is the dashboard (continue, today, classes, streak, a few
    // recommended cases); Cases is the catalog (#221).
    // The landing's route flag (#295): CSS drops the app rail for visitors there (settings-boot.js sets it first).
    document.documentElement.toggleAttribute("data-landing", parts.length === 0);
    if (parts.length === 0) {
      mount(landingView());
      return;
    }
    if (parts[0] === "home" && parts.length === 1) {
      mount(homeView("home"));
      // Today's case is the likeliest next click: its code and content load in idle time (the same /api/today answer).
      void loadToday()
        .then((t) => {
          if (t.caseId !== null) prefetchWhenIdle(t.caseId);
        })
        .catch(() => undefined);
      return;
    }
    if (parts[0] === "cases" && parts.length === 1) {
      mount(homeView("cases"));
      return;
    }
    if ((parts[0] === "login" || parts[0] === "signup") && parts.length === 1) {
      const signUp = parts[0] === "signup";
      document.title = `${signUp ? TA().signUpBtn : TA().signIn} · IncidentLab`;
      const code = query.get("code")?.trim();
      const urlMode = query.get("mode"); // #/login?mode=recover: the reset form (A-15)
      // Both routes run the account gate: signed out -> the form (a `?code=` class link prefills the class
      // code); signed in -> the pending / rejected / password screens, or the dashboard (#/home) once approved. The
      // instructor's session goes to the admin panel instead of the "sign in as a player" card.
      lazyView(() =>
        loadAuthView().then((auth) =>
          legacy((root) =>
            auth.withApprovedAccount(root, "IncidentLab", () => void (window.location.hash = "#/home"), {
              onAdmin: () => void (window.location.hash = "#/admin"),
              signedOutMode: auth.isUrlMode(urlMode) ? urlMode : signUp ? "sign-up" : "sign-in",
              inviteCode: code !== undefined && code.length > 0 ? code.slice(0, 40) : undefined,
              titled: true,
            }),
          ),
        ),
      );
      return;
    }
    // #225: the static About and Privacy pages (no API calls).
    // #336: the Terms of Use, beside them.
    // The accessibility statement too (was the standalone public/accessibility.html, now a redirect here).
    if ((parts[0] === "about" || parts[0] === "privacy" || parts[0] === "terms" || parts[0] === "accessibility") && parts.length === 1) {
      const which = parts[0];
      lazyView(() =>
        import("./views/pages").then(
          (m): View => (which === "about" ? m.aboutView : which === "privacy" ? m.privacyView : which === "terms" ? m.termsView : m.accessibilityView),
        ),
      );
      return;
    }
    // #223: "Play now" as an address (the static hero's link in index.html works before the app boots): a guest
    // session when signed out, then the start-here case. It replaces itself in the history, so Back skips it.
    if (parts[0] === "play" && parts.length === 1) {
      loadingView("case"); // it ends on the start-here case
      const token = routeToken;
      void playNow({ replace: true }).then((ok) => {
        if (!ok && token === routeToken) window.location.replace("#/home");
      });
      return;
    }
    if (parts[0] === "leaderboard" && parts.length === 1) {
      // The case picker and titles come from the catalog: wait for it on a cold load (instant afterwards).
      if (catalogLoading()) lazyView(() => catalogReady.then(() => legacy((root) => renderLeaderboard(root, query))), "board");
      else mount(legacy((root) => renderLeaderboard(root, query))());
      return;
    }
    // Classes (#182): my classes, the join link, a class page, its management and its board (a capability URL).
    if (parts[0] === "classes" && parts.length === 1) {
      lazyView(() => Promise.all([import("./views/classes"), loadAuthView()]).then(([m]): View => m.classesView), "classes");
      return;
    }
    if (parts[0] === "join" && parts[1] !== undefined && parts.length === 2) {
      const code = parts[1];
      lazyView(() => Promise.all([import("./views/classes"), loadAuthView()]).then(([m]): View => () => m.joinView(code)), "classes");
      return;
    }
    if (parts[0] === "class" && parts[1] !== undefined && (parts.length === 2 || (parts.length === 3 && parts[2] === "manage"))) {
      const id = parts[1];
      // Case titles come from the catalog; management also shows question names (live grid): load every case.
      if (parts[2] === "manage") lazyView(() => Promise.all([loadClassManage(), loadEveryCase()]).then(([m]): View => () => m.classManageView(id)), "class");
      else lazyView(() => Promise.all([loadClassPage(), catalogReady]).then(([m]): View => () => m.classPageView(id)), "class");
      return;
    }
    if (parts[0] === "classboard" && parts[1] !== undefined && parts.length === 2) {
      const board = parts[1];
      const show = legacy((root) => renderLeaderboard(root, query, { board }));
      if (catalogLoading()) lazyView(() => catalogReady.then(() => show), "board");
      else mount(show());
      return;
    }
    if (parts[0] === "me" && parts.length === 1) {
      lazyView(() => Promise.all([import("./views/stats"), loadAuthView(), catalogReady]).then(([m]) => legacy(m.renderStats)), "stats");
      return;
    }
    // Settings (#219): #/settings goes to its first section; an unknown section is a 404.
    const settings = parseSettingsRoute(parts);
    if (settings?.kind === "redirect") {
      window.location.replace(settings.to);
      return;
    }
    if (settings?.kind === "section") {
      const section = settings.section;
      lazyView(() => Promise.all([import("./views/settings"), loadAuthView()]).then(([m]): View => () => m.settingsView(section)));
      return;
    }
    if (parts[0] === "author" && parts.length === 1) {
      lazyView(() => import("./views/author").then((m) => legacy(m.renderAuthor)));
      return;
    }
    // The review queue is part of the platform console (#221); its old address under Authoring still works.
    if (parts[0] === "author" && parts[1] === "reviews" && parts.length === 2) {
      window.location.replace("#/admin/reviews");
      return;
    }
    if (parts[0] === "admin" && parts[1] === "reviews" && parts.length === 2) {
      lazyView(() =>
        Promise.all([import("./views/reviews"), import("./views/admin")]).then(([reviews, admin]): View => () => {
          const main = h("div", { class: "view" });
          return { main, nav: admin.consoleNav("reviews"), start: () => reviews.renderReviews(main) };
        }),
        "admin",
      );
      return;
    }
    if (parts[0] === "admin" && parts.length === 1) {
      // Admin shows titles and question names of every case: load them all (in parallel with its code).
      // Its sections are nested items in the global nav; the view re-attaches the same dashboard on #/admin?tab=… changes.
      lazyView(() => Promise.all([import("./views/admin"), loadEveryCase()]).then(([m]): View => m.adminView), "admin");
      return;
    }
    if (parts[0] === "case" && parts[1] !== undefined) {
      const id = parts[1];
      const sub = parts[2];
      if (sub !== undefined && sub !== "present") {
        notFound(TO().notOnRunbook);
        return;
      }
      if (catalogLoading() || (!isKnownCase(id) && !catalogSettled())) {
        // Cold deep link: the catalog has not answered yet (or the snapshot doesn't list this case: it may be
        // newer). Wait for the live catalog once, then decide. The page's code loads meanwhile.
        loadingView(sub === undefined ? "case" : "page");
        if (sub === undefined) void loadCaseViews().catch(() => undefined);
        const token = routeToken;
        void (catalogLoading() ? catalogReady : catalogRevalidated()).then(() => {
          if (token === routeToken) route();
        });
        return;
      }
      if (!isKnownCase(id)) {
        if (catalogFailed()) {
          loadFailed(undefined); // the catalog never answered: not knowing is not "does not exist"
          return;
        }
        if (!recheckedCases.has(id)) {
          // A case published after this page loaded is not in its catalog yet: ask again once before the 404.
          recheckedCases.add(id);
          void reloadCatalog();
          route();
          return;
        }
        notFound(T().caseMissing(id), id);
        return;
      }
      // The case's content comes from the content API (per language), fetched only now.
      const missing: View = () => ({ main: h("div", { class: "view" }), start: () => notFound(T().caseMissing(id), id) });
      // The catalog already names the case: its nav item and the skeleton's title show at once (#237).
      const title = caseSummary(id)?.title ?? id;
      if (!isRelabel()) showPage({ nav: createCaseNav({ id, title }, sub === "present" ? "present" : "case") });
      if (sub === "present") {
        lazyView(() => Promise.all([loadCase(id), import("./views/present")]).then(([c, m]): View => (c === undefined ? missing : () => m.presentView(c))));
      } else {
        // A likely player's progress starts now, beside the content and code, not after them and the gate (#244).
        // Only for a case the catalog lists, so a mistyped link costs no call the page wouldn't have made.
        if (likelyFrame().plays) startProgress(id);
        // The one case workspace (#281): Question, Evidence, Commands, Hints and Debrief as tabs of one page.
        lazyView(() => Promise.all([loadCase(id), loadCaseViews()]).then(([c, views]): View => (c === undefined ? missing : () => views.caseView(c))), "case", title);
      }
      return;
    }
    notFound(TO().notOnRunbook);
  } catch (err) {
    console.error(err);
    pageBroke();
  }
}

// The skip link must not touch the hash, or the router would treat it as a route.
document.querySelector(".skip-link")?.addEventListener("click", (ev) => {
  ev.preventDefault();
  appRoot.focus();
});

// The browser's install prompt fires early and once: catch it now for Settings > Display's install row (#332).
watchInstall();

// The Hebrew tables load only for Hebrew (#244); settings-boot.js already started their fetch. If they fail, the
// page draws in English rather than not at all. (No top-level await: it would split the entry into many chunks.)
if (getLang() === "he") void loadHebrew("core").catch(() => undefined).then(start);
else start();
