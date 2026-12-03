// The landing page at #/ (#279, #331), for everyone: the brand story "Find the line." told in seven scenes as the page
// scrolls. 1 the hero; 2 a log that scrolls past until the outlier lights up; 3 how a case works (the evidence
// pack, six questions in order, help that costs points); 4 the Explorer and the Toolbox; 5 for instructors
// (classes, live events, the projector board); 6 the cases from the public catalog; 7 a closing call to action
// and the footer. The pictures are drawn in DOM and SVG from made-up data (landingFigures.ts).
// - Visitors: one primary, "Play now, no sign-up" (a guest, straight into the start-here case, lib/playNow.ts),
//   "Set up a class" secondary and Sign in as a text link; Create account is in the closing scene.
// - Signed-in players and guests: "Go to your dashboard" (#/home) is the one primary, Set up a class secondary.
// site/index.html paints the same hero before the app boots (both languages and both call-to-action sets;
// public/settings-boot.js picks one), so the app's hero takes its place without a shift. Keep the two in step.
// Motion (landing.css): CSS scroll-driven animations where they run, else a reveal-once fallback
// (landingMotion.ts); compositor-only, no scroll-jacking, and with reduced motion the page is static and final.
// API budget: only CDN-cached public reads (the catalog, /api/today and the public board), each once per load.
import "../landing.css";
import { SCORING, type LeaderboardResponse, type TodayResponse } from "../../shared/contract";
import type { CaseSummary } from "../content/catalog-schema";
import { caseSummaries, catalogFailed, catalogReady, reloadCatalog, startHereCaseId } from "../content/load";
import { fetchLeaderboard } from "../lib/api";
import { listNode, nameNode } from "../lib/bidi";
import { h, setChildren, type Child } from "../lib/dom";
import { likelySignedIn, loadToday, onAccountChange } from "../lib/session";
import { TL } from "../i18n/strings-landing";
import { TO } from "../i18n/strings-onboard";
import { TS } from "../i18n/strings-shell";
import { brandLockup, brandMark } from "../components/brand";
import { buildLine } from "../components/buildLine";
import type { ViewResult } from "../shell/types";
import { difficultyCell, playNowButton } from "./home";
import { boardFigure, explorerFigure, heroLog, ledgerFigure, lineScene, packFigure, stagesFigure, toolboxFigure } from "./landingFigures";
import { revealOnce } from "./landingMotion";

/** Players fewer than this on the public board: the proof line says only how many cases there are (no weak numbers). */
const PROOF_MIN_PLAYERS = 5;

/** The public board (CDN-cached), asked for once per page load for the proof line. */
let boardOnce: Promise<LeaderboardResponse | null> | null = null;
const publicBoard = (): Promise<LeaderboardResponse | null> => (boardOnce ??= fetchLeaderboard(null).catch(() => null));

/* ================= the hero (same markup as the static copy in site/index.html) ================= */

/** The hero's calls to action: visitors play now; signed-in players and guests go to their dashboard. */
function heroActions(signedIn: boolean): HTMLElement {
  if (signedIn) {
    return h(
      "div",
      { class: "lp-actions lp-actions-in" },
      h("a", { class: "btn btn-primary btn-lg lp-go", href: "#/home" }, TL().goDashboard),
      h("a", { class: "btn btn-lg lp-class", href: "#/classes" }, TL().heroClass),
    );
  }
  return h(
    "div",
    { class: "lp-actions lp-actions-out" },
    playNowButton("btn btn-primary btn-lg lp-play", TO().playNow),
    h("a", { class: "btn btn-lg lp-class", href: "#/classes" }, TL().heroClass),
    h("a", { class: "lp-signin hit-link", href: "#/login" }, TO().signInLink),
  );
}

/* ================= the scenes ================= */

/** A scene's heading block: the h2 and its lead, revealed as one. */
function head(id: string, title: string, lead: string | null): HTMLElement {
  return h("div", { class: "lp-head lp-rv" }, h("h2", { id, class: "lp-h2" }, title), lead === null ? null : h("p", { class: "lp-lead" }, lead));
}

function scene(id: string, cls: string, ...body: Child[]): HTMLElement {
  return h("section", { class: `lp-section ${cls}`, "aria-labelledby": id }, body);
}

/** A figure with its title and text under it; `i` staggers the reveal. */
function feature(i: number, fig: HTMLElement, title: string, body: string): HTMLElement {
  return h("div", { class: "lp-feature lp-rv", style: `--i: ${i}` }, fig, h("h3", { class: "lp-h3" }, title), h("p", { class: "lp-feature-body" }, body));
}

/** 2: the log scrolls past until the outlier lights up. Tall only where it is scroll-driven (landing.css). */
function lineSection(): HTMLElement {
  return h(
    "section",
    { class: "lp-section lp-scene", "aria-labelledby": "lp-line-h" },
    h("div", { class: "lp-scene-stick" }, h("div", { class: "lp-scene-text" }, h("h2", { id: "lp-line-h", class: "lp-h2 lp-h2-big lp-rv" }, TL().lineTitle), h("p", { class: "lp-lead lp-rv", style: "--i: 1" }, TL().lineLead)), lineScene()),
  );
}

/** 3: how a case works. */
function howSection(): HTMLElement {
  return scene(
    "lp-how-h",
    "lp-how",
    head("lp-how-h", TL().howTitle, TL().howLead),
    h(
      "div",
      { class: "lp-trio" },
      feature(0, packFigure(), TL().packTitle, TL().packBody),
      feature(1, stagesFigure(), TL().stagesTitle, TL().stagesBody),
      feature(2, ledgerFigure(), TL().helpTitle, TL().helpBody),
    ),
  );
}

/** 4: the Explorer and the Toolbox. */
function toolsSection(): HTMLElement {
  return scene(
    "lp-tools-h",
    "lp-tools",
    head("lp-tools-h", TL().toolsTitle, TL().toolsLead),
    h("div", { class: "lp-duo" }, feature(0, explorerFigure(), TL().explorerTitle, TL().explorerBody), feature(1, toolboxFigure(), TL().toolboxTitle, TL().toolboxBody(SCORING.COMMAND_COST))),
  );
}

/** 5: for instructors. */
function teachSection(): HTMLElement {
  const points = [
    [TL().teachClasses, TL().teachClassesBody],
    [TL().teachEvents, TL().teachEventsBody],
    [TL().teachBoard, TL().teachBoardBody],
  ] as const;
  return scene(
    "lp-teach-h",
    "lp-teach",
    h(
      "div",
      { class: "lp-teach-text" },
      head("lp-teach-h", TL().teachTitle, TL().teachLead),
      h("ul", { class: "lp-points" }, points.map(([title, body], i) => h("li", { class: "lp-rv", style: `--i: ${i + 1}` }, h("h3", { class: "lp-h3" }, title), h("p", {}, body)))),
      h("p", { class: "lp-teach-cta lp-rv", style: "--i: 4" }, h("a", { class: "btn btn-lg", href: "#/classes" }, TL().teachCta)),
    ),
    h("div", { class: "lp-teach-fig lp-rv", style: "--i: 1" }, boardFigure()),
  );
}

/** Marks an element (an SVG mark) to reveal on scroll (.lp-rv) or rise in on load (.lp-in), staggered by --i. */
function rvAt<T extends Element>(el: T, i: number, cls = "lp-rv"): T {
  el.classList.add(cls);
  el.setAttribute("style", `--i: ${i}`);
  return el;
}
const inAt = <T extends Element>(el: T, i: number): T => rvAt(el, i, "lp-in");

/** One case as a card: the title links to the case; difficulty, time, stages and a few tags. */
function caseCard(c: CaseSummary, startHere: boolean, i: number): HTMLElement {
  return h(
    "li",
    { class: `lp-case lp-rv${startHere ? " is-start" : ""}`, "data-case": c.id, style: `--i: ${i % 3}` },
    startHere ? h("p", { class: "chip lp-case-start" }, TO().startHereTitle) : null,
    h("h3", { class: "lp-h3 lp-case-title" }, h("a", { class: "lp-case-link", href: `#/case/${encodeURIComponent(c.id)}` }, nameNode(c.title))),
    h("p", { class: "lp-case-sub" }, c.subtitle),
    h(
      "p",
      { class: "lp-case-meta" },
      difficultyCell(c.difficulty),
      h("span", { class: "lp-sep", "aria-hidden": "true" }, "·"),
      h("bdi", {}, TO().minutes(c.estMinutes)),
      h("span", { class: "lp-sep", "aria-hidden": "true" }, "·"),
      TO().stages(c.questionCount),
    ),
    c.tags.length > 0 ? h("p", { class: "lp-case-tags" }, listNode(c.tags.slice(0, 4))) : null,
  );
}

function caseSkeleton(): HTMLElement {
  return h("li", { class: "lp-case is-skeleton", "aria-hidden": "true" }, h("span", { class: "dt-skeleton lp-skel-title" }), h("span", { class: "dt-skeleton" }), h("span", { class: "dt-skeleton lp-skel-short" }));
}

/** The cases in landing order: the start-here case first, then easiest and shortest first. */
function landingOrder(cases: readonly CaseSummary[], startId: string | null): CaseSummary[] {
  const rank = { easy: 0, medium: 1, hard: 2 } as const;
  return [...cases].sort(
    (a, b) => Number(b.id === startId) - Number(a.id === startId) || rank[a.difficulty] - rank[b.difficulty] || a.estMinutes - b.estMinutes || a.title.localeCompare(b.title),
  );
}

/* ================= the page ================= */

export function landingView(): ViewResult {
  const main = h("div", { class: "view landing" });
  return { main, start: () => renderLanding(main) };
}

let activeRender: symbol | null = null;
let accountChanged: (() => void) | null = null;
let stopReveal: (() => void) | null = null;
onAccountChange(() => accountChanged?.());

function renderLanding(root: HTMLElement): void {
  document.title = TL().pageTitle;
  const token = Symbol("landing");
  activeRender = token;
  const onLanding = (): boolean => activeRender === token && root.isConnected;

  let signedIn = likelySignedIn();
  let today: TodayResponse | null = null;
  let board: LeaderboardResponse | null = null;
  let loaded = false;

  // 1: the hero. The same markup as index.html's static copy; the quiet log behind it is the app's alone and is
  // absolutely placed, so adding it moves nothing.
  const proof = h("p", { class: "lp-proof lp-in", style: "--i: 5", "aria-label": TO().proofLabel });
  const actionsSlot = h("div", { class: "lp-actions-slot lp-in", style: "--i: 3" }, heroActions(signedIn));
  const hero = h(
    "section",
    { class: "lp-hero", "aria-labelledby": "lp-h1" },
    heroLog(),
    h(
      "div",
      { class: "lp-hero-text" },
      inAt(brandMark(48), 0),
      h("h1", { id: "lp-h1", class: "lp-title lp-in", style: "--i: 1" }, TL().heroTitle),
      h("p", { class: "lp-sub lp-in", style: "--i: 2" }, TL().heroLead),
      actionsSlot,
      h("p", { class: "lp-trust lp-in", style: "--i: 4" }, TO().ctaNote),
      proof,
    ),
  );

  // 6: the cases
  const caseList = h("ul", { class: "lp-cases", "aria-busy": "true" }, caseSkeleton(), caseSkeleton(), caseSkeleton());
  const caseNote = h("div", { class: "lp-cases-note" });
  const cases = scene(
    "lp-cases-h",
    "lp-cases-sec",
    head("lp-cases-h", TL().casesTitle, TL().casesLead),
    caseList,
    caseNote,
    h("p", { class: "lp-more lp-rv", style: "--i: 1" }, h("a", { class: "hit-link", href: "#/cases" }, TL().casesAll)),
  );

  // 7: the close and the footer
  const closingSlot = h("div", { class: "lp-closing" });
  const footer = h(
    "footer",
    { class: "lp-foot", "aria-label": TL().footerLabel },
    h("p", { class: "lp-foot-brand lp-rv" }, brandLockup({ size: 24, descriptor: TS().brandDescriptor })),
    h("p", { class: "lp-foot-trust lp-rv", style: "--i: 1" }, TO().ctaNote),
    h(
      "ul",
      { class: "lp-foot-links lp-rv", style: "--i: 2" },
      h("li", {}, h("a", { href: "#/about" }, TS().navAbout)),
      h("li", {}, h("a", { href: "#/privacy" }, TS().navPrivacy)),
      h("li", {}, h("a", { href: "/accessibility.html" }, TS().a11yStatement)),
    ),
    h("p", { class: "lp-foot-tag lp-rv", style: "--i: 3" }, TO().footerTagline),
    buildLine("lp-foot-tag"),
  );

  setChildren(root, hero, lineSection(), howSection(), toolsSection(), teachSection(), cases, closingSlot, footer);

  // The closing scene's buttons are secondary: the hero holds the page's one primary.
  const drawClosing = (): void => {
    setChildren(
      closingSlot,
      rvAt(brandMark(40), 0),
      h("h2", { class: "lp-h2 lp-h2-big lp-rv", style: "--i: 1", id: "lp-closing-h" }, signedIn ? TL().closingTitleIn : TL().closingTitle),
      signedIn ? null : h("p", { class: "lp-lead lp-rv", style: "--i: 2" }, TL().closingLead),
      signedIn
        ? h("div", { class: "lp-actions lp-rv", style: "--i: 3" }, h("a", { class: "btn btn-lg", href: "#/home" }, TL().goDashboard))
        : h(
            "div",
            { class: "lp-actions lp-rv", style: "--i: 3" },
            playNowButton("btn btn-lg lp-play-again", TO().playNow),
            h("a", { class: "btn btn-lg lp-create", href: "#/signup" }, TL().closingCreate),
            h("a", { class: "lp-signin hit-link", href: "#/login" }, TO().signInLink),
          ),
    );
  };

  const released = (): CaseSummary[] => {
    const ids = today?.releasedCaseIds;
    return caseSummaries().filter((c) => ids === undefined || ids.includes(c.id));
  };

  const drawProof = (): void => {
    if (!loaded) return;
    const count = released().length;
    const players = board?.entries.length ?? 0;
    const stages = board?.entries.reduce((sum, e) => sum + e.stagesSolved, 0) ?? 0;
    const parts = [count > 0 ? TO().proofCases(count) : null, players >= PROOF_MIN_PLAYERS ? TO().proofLine(players, stages) : null];
    proof.textContent = parts.filter((p): p is string => p !== null).join(" · ");
  };

  const drawCases = (): void => {
    caseList.removeAttribute("aria-busy");
    if (catalogFailed()) {
      setChildren(caseList);
      setChildren(caseNote, h("p", { role: "alert" }, TL().casesFailed, " "), h("button", { type: "button", class: "btn btn-sm", onclick: reload }, TL().casesRetry));
      return;
    }
    const list = released();
    const startId = startHereCaseId(today?.releasedCaseIds ?? null);
    setChildren(caseNote, list.length === 0 ? h("p", { class: "lp-empty" }, TL().casesEmpty) : null);
    setChildren(caseList, landingOrder(list, startId).map((c, i) => caseCard(c, c.id === startId, i)));
  };

  function load(): void {
    const catalog = catalogFailed() ? reloadCatalog() : catalogReady;
    const todayLoad = loadToday().catch(() => null);
    void Promise.all([catalog, todayLoad]).then(([, t]) => {
      if (!onLanding()) return;
      today = t;
      loaded = true;
      drawCases();
      drawProof();
    });
    void publicBoard().then((b) => {
      board = b;
      if (onLanding()) drawProof();
    });
  }
  function reload(): void {
    caseList.setAttribute("aria-busy", "true");
    setChildren(caseNote);
    setChildren(caseList, caseSkeleton(), caseSkeleton(), caseSkeleton());
    load();
  }

  // Signing in, starting a guest session or signing out elsewhere changes the calls to action.
  accountChanged = (): void => {
    if (!onLanding()) return;
    const now = likelySignedIn();
    if (now === signedIn) return;
    signedIn = now;
    setChildren(actionsSlot, heroActions(signedIn));
    drawClosing();
  };

  drawClosing();
  load();
  stopReveal?.();
  stopReveal = revealOnce(root);
}
