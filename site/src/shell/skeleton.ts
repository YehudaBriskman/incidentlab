// Per-route loading skeletons (#237): while a route's code or data loads, #app shows the page's own layout in
// `.dt-skeleton` blocks (DESIGN.md "Skeleton") instead of a page-blocking "Loading…" card, so the page fills in where
// it already stands. The skeleton appears after 150 ms (a fast switch shows nothing at all), carries one
// role=status label, and the router marks #app aria-busy until the page is mounted. index.html's static first
// paint has the same markup for the case route and a generic page (public/settings-boot.js picks one).
import { h, type Child } from "../lib/dom";
import { T } from "../i18n/strings-player";
import { brandLoader } from "../components/brand";

export type SkeletonKind = "case" | "stats" | "board" | "classes" | "class" | "admin" | "page";

/** How long a route may load before its skeleton shows. */
export const SKELETON_DELAY_MS = 150;

/** When the current route started loading (performance.now() time; 0 for the first route: the page load itself). */
let routeStartedAt = 0;

/** The router calls this on every in-app navigation (not the first route): the skeleton delay counts from here. */
export function noteRouteStart(): void {
  routeStartedAt = performance.now();
}

/**
 * How much longer a skeleton should stay invisible: SKELETON_DELAY_MS from the start of the route, whoever draws
 * it (the router while the code loads, then the page while its data loads), so it never restarts or blinks.
 */
export function skeletonDelayMs(): number {
  return Math.max(0, SKELETON_DELAY_MS - (performance.now() - routeStartedAt));
}

const bar = (cls = ""): HTMLElement => h("span", { class: cls === "" ? "dt-skeleton" : `dt-skeleton ${cls}` });

/** The page heading: an h1-sized bar and the line under it. */
function head(): HTMLElement {
  return h("div", { class: "sk-head" }, bar("sk-h1"), bar("sk-sub"));
}

/** A card of text lines (`n` lines, the last one short). */
function card(n: number, extra: Child = null): HTMLElement {
  return h("div", { class: "sk-card" }, bar("sk-card-title"), Array.from({ length: n }, (_, i) => bar(i === n - 1 ? "sk-line is-short" : "sk-line")), extra);
}

/** KPI tiles in the stat grid's own geometry (components/statGrid.ts). */
function tiles(n: number, subs = 0): HTMLElement {
  return h(
    "div",
    { class: n > 4 ? "kpi-grid sk-kpi-wide" : "kpi-grid" },
    Array.from({ length: n }, () =>
      h(
        "div",
        { class: "stat-tile kpi is-loading" },
        bar("sk-label"),
        h("p", { class: "stat-value-row" }, bar("stat-skeleton")),
        // the sub lines a loaded tile carries (My stats: three), so the tiles hold their height (A-14)
        Array.from({ length: subs }, (_, i) => h("p", { class: "stat-sub small" }, bar(i === subs - 1 ? "sk-line is-short" : "sk-line"))),
      ),
    ),
  );
}

/** A table shell with a header row and `rows` skeleton rows (the data table's own `.dt-skeleton` loading state). */
export function tableSkeleton(rows: number, cols: number): HTMLElement {
  const el = table(rows, cols);
  el.setAttribute("aria-hidden", "true");
  return el;
}

function table(rows: number, cols: number): HTMLElement {
  const cells = (tag: "th" | "td"): HTMLElement[] => Array.from({ length: cols }, (_, i) => h(tag, { class: i === 0 ? "" : "num" }, bar(tag === "th" ? "sk-th" : "")));
  return h(
    "div",
    { class: "table-wrap sk-table" },
    h("table", { class: "stats-table data-table" }, h("thead", {}, h("tr", {}, cells("th"))), h("tbody", {}, Array.from({ length: rows }, () => h("tr", {}, cells("td"))))),
  );
}

/** Makes `el` wait out the rest of the route's skeleton delay before it shows (a page's own loading state). */
export function delayed<E extends HTMLElement>(el: E): E {
  el.classList.add("sk-wait");
  el.style.setProperty("--sk-delay", `${Math.round(skeletonDelayMs())}ms`);
  return el;
}

/** The case workspace's stepper while the progress loads: one placeholder per step (setup, six stages, debrief). */
export function stepperSkeleton(steps = 8): HTMLElement {
  return h("div", { class: "sk-steps", "aria-hidden": "true" }, Array.from({ length: steps }, () => bar("sk-step")));
}

/** The Question tab's stage card while the progress loads: kicker, title, the question and the answer row. */
export function stageSkeleton(): HTMLElement {
  return h(
    "div",
    { class: "sk-card sk-stage", "aria-hidden": "true" },
    bar("sk-kicker"),
    bar("sk-card-title is-wide"),
    bar("sk-line"),
    bar("sk-line"),
    bar("sk-line is-short"),
    h("div", { class: "sk-answer" }, bar("sk-input"), bar("sk-button")),
  );
}

/** The case workspace: the status line (the real title when the catalog has it), the stepper and tabs, the stage. */
function casePage(title: string | null): HTMLElement {
  return h(
    "div",
    { class: "sk-case" },
    h(
      "div",
      { class: "sk-case-head" },
      h("div", { class: "sk-case-status" }, title === null ? bar("sk-case-title-bar") : h("p", { class: "sk-case-title" }, title), bar("sk-chip")),
      h("div", { class: "sk-case-nav" }, stepperSkeleton(), h("div", { class: "sk-tabs" }, Array.from({ length: 5 }, () => bar("sk-tab")))),
    ),
    stageSkeleton(),
  );
}

function body(kind: SkeletonKind, title: string | null): Child[] {
  switch (kind) {
    case "case":
      return [casePage(title)];
    case "stats":
      return [h("div", { class: "stats-page sk-stats" }, head(), tiles(4, 3), table(8, 6))];
    case "board":
      return [head(), h("div", { class: "sk-controls" }, bar("sk-control"), bar("sk-control")), table(6, 5)];
    case "classes":
      return [head(), h("div", { class: "sk-cols" }, h("div", { class: "sk-card" }, bar("sk-card-title"), table(3, 3)), card(4))];
    case "class":
      return [head(), tiles(3), table(6, 4)];
    case "admin":
      return [head(), tiles(5), h("div", { class: "sk-cols" }, card(6), card(4))];
    case "page":
      return [head(), card(5)];
  }
}

/**
 * The skeleton for `kind`: invisible until SKELETON_DELAY_MS into the route (`skeletonDelayMs`), then the layout with
 * one status label (`label`, default "Loading…"). `title` is the case title when the catalog has it. A page whose
 * own header is already drawn passes `headless` to skip the heading bars.
 */
export function routeSkeleton(kind: SkeletonKind, opts: { title?: string | null; label?: string; headless?: boolean } = {}): HTMLElement {
  const parts = body(kind, opts.title ?? null);
  const el = h(
    "div",
    { class: `sk sk-wait sk-${kind}-page`, "data-skeleton": kind },
    // the branded loader (#319) is the one status: placed over the skeleton, it moves nothing
    brandLoader(opts.label ?? T().loading, { cls: "sk-loader" }),
    h("div", { class: "sk-body", "aria-hidden": "true" }, opts.headless === true ? parts.slice(1) : parts),
  );
  el.style.setProperty("--sk-delay", `${Math.round(skeletonDelayMs())}ms`);
  return el;
}
