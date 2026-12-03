// The case page (#281): one workspace (views/caseWorkspace.ts) with a sticky head that is the same on every tab
// (the status line with the case title as the only h1, the stepper as the stage nav, the tabs and the answer
// dock) and five panes that stay mounted: Question, Evidence (the Explorer), Commands, Hints and Debrief.
// This file holds the page: the account gate, the progress and its cross-tab sync, the status line with the class
// event and run choice, the stepper, the Question tab and the lazy Evidence and Commands panes. The setup, Hints,
// dock and Debrief live in their own modules (caseSetup, caseHints, caseDock, caseDebrief) and draw through `CaseCtx`.
import { QUESTION_ORDER, type ProgressView, type QuestionId } from "../../shared/contract";
import type { Case } from "../../shared/case";
import { ApiError, getProgress } from "../lib/api";
import { takeProgress } from "../lib/early-progress";
import { recordVisit } from "../lib/recent";
import { handleAuthLoss, onAuthLoss } from "../lib/auth-loss";
import { followProgress, type ProgressFollower } from "../lib/progress-bus";
import { cachedAccount, isAdmin, isGuest, likelyFrame, loadAccount, signOut } from "../lib/session";
import { delayed, stageSkeleton, stepperSkeleton } from "../shell/skeleton";
import { brandLoader } from "../components/brand";
import { TGu } from "../i18n/strings-guest";
import { confirmGuestSignOut } from "../shell/frame";
import { withApprovedAccount } from "./auth";
import { copyButton, ensureAnnouncer, h, setChildren, type Child } from "../lib/dom";
import { confirm, popover, toast, tooltip } from "../lib/overlay";
import { eventRunOpen, readRunChoice, runClassOf, runOffer, writeRunChoice, type RunChoice } from "../lib/case-run";
import { TR } from "../i18n/strings-event-run";
import { serverNow } from "../lib/event";
import { caseClassContext, type CaseClassContext } from "../components/classEventStatus";
import { setClassEventChip } from "../shell/topbar";
import { TCT } from "../i18n/strings-class-tools";
import { listText } from "../lib/bidi";
import { guestSaveCard } from "./guestSave";
import { aiNote } from "../components/aiNote";
import { markCopyNote } from "../lib/copy-note";
import { contentText, nameNode } from "../lib/bidi";
import { answerForm, clearAnswerDrafts } from "./answerForm";
import { createWorkspace, type Workspace } from "./caseWorkspace";
import { TW } from "../i18n/strings-case";
import "../player.css";
import { formatClock } from "../lib/time";
import { formatNumber, isRelabel } from "../i18n/i18n";
import { commandsPane, isCleanSoFar, type CommandsPane, type CommandsState } from "./toolbox";
import { T } from "../i18n/strings-player";
import { TP } from "../i18n/strings-play";
import { T as TT } from "../i18n/strings-tools";
import type { ViewResult } from "../shell/types";
import { contentScrollTop, scrollContentTo } from "../shell/scroll";
import { createCaseNav } from "./caseNav";
import { caseTabHash, readLastTab, tabAvailability, tabFromQuery, type CaseTab } from "../lib/case-tabs";
import type { ExplorerHandle } from "./explorer";
import {
  STEP_KEYS,
  activeStage,
  breakdownTable,
  costsPopover,
  currentStage,
  defaultTab,
  defaultViewing,
  errorMessage,
  inlineIcon,
  inlineMd,
  isDone,
  prose,
  questionFor,
  readPref,
  stageCommandCount,
  stageLabel,
  stageMeter,
  stageProgress,
  stepState,
  writePref,
  type CaseCtx,
  type FocusTarget,
  type StageKey,
  type StepKey,
} from "./caseParts";
import { renderSetup } from "./caseSetup";
import { drawHints } from "./caseHints";
import { drawDock } from "./caseDock";
import { createDebrief } from "./caseDebrief";
import { stageSide } from "./caseSide";

/** The stage last shown, so a language switch (which re-renders the route) keeps the player where they were. */
let lastView: { caseId: string; stage: StageKey } | null = null;

/** The case page on screen: the router hands it same-case links (`adoptCaseRoute`) and stops it on leaving. */
type CasePage = { readonly caseId: string; readonly root: HTMLElement; readonly adopt: (query: URLSearchParams) => void; readonly dispose: () => void };
let page: CasePage | null = null;

/** Leaving the case page (main.ts) or rendering it again: timers, the progress follower and the Explorer stop. */
export function stopCaseTimers(): void {
  page?.dispose();
  page = null;
}

/**
 * A link to `#/case/<id>?…` while that case's workspace is on screen: it switches the tab (and opens an Explorer
 * file) in place. False when no live workspace shows that case; the router then mounts the page.
 */
export function adoptCaseRoute(caseId: string, query: URLSearchParams): boolean {
  const current = page;
  if (current === null || current.caseId !== caseId || !current.root.isConnected) return false;
  current.adopt(query);
  return true;
}


/* ================= entry ================= */

/** The case as a frame view: the workspace in main; under Cases in the global nav, just the case (#281). */
export function caseView(c: Case): ViewResult {
  const main = h("div", { class: "view case-view" });
  const start = (): void => {
    recordVisit({ kind: "case", caseId: c.id }); // the home page's "Continue" card
    startCase(main, c);
  };
  return { main, nav: createCaseNav(c, "case"), start };
}

const queryOf = (): URLSearchParams => new URLSearchParams(window.location.hash.split("?")[1] ?? "");

function startCase(root: HTMLElement, c: Case): void {
  stopCaseTimers();
  ensureAnnouncer();
  const phone = window.matchMedia("(max-width: 640px)");
  const relabel = isRelabel();
  /** The tab the URL or this browser tab asked for; used once the player's tabs are known. */
  let wanted: CaseTab | null = tabFromQuery(queryOf()) ?? readLastTab(c.id);
  let mode: "gate" | "player" = "gate";
  let gateKind: "loading" | "signed-out" | "admin" | "other" = "loading";
  let player: ProgressView | null = null;
  let viewing: StageKey = relabel && lastView !== null && lastView.caseId === c.id ? lastView.stage : "setup";
  let keepViewing = relabel && lastView !== null && lastView.caseId === c.id;
  /** The stage the player just solved, for the dock's "✓ Stage 1 solved +143" until they move on. */
  let justSolved: { index: number; points: number } | null = null;
  let focusNext: FocusTarget | null = null;
  let follower: ProgressFollower | null = null;
  let explorer: ExplorerHandle | null = null;
  let commands: CommandsPane | null = null;
  let disposed = false;
  /** Timers and observers of what is drawn now: stopped on every redraw. */
  const timers = new Set<number>();
  const cleanups = new Set<() => void>();
  const every = (ms: number, fn: () => void): void => {
    timers.add(window.setInterval(fn, ms));
  };
  const stopDrawn = (): void => {
    for (const t of timers) window.clearInterval(t);
    timers.clear();
    for (const stop of cleanups) stop();
    cleanups.clear();
  };

  const ws: Workspace = createWorkspace({
    caseId: c.id,
    initial: wanted ?? "question",
    available: tabAvailability({ player: false, finished: false, narrow: phone.matches }),
    onShow: (tab) => onShow(tab),
  });
  // What the tab modules draw with; every member reads the page's state when it is called.
  const ctx: CaseCtx = {
    c,
    ws,
    update: (next, view, focus) => update(next, view, focus),
    viewing: () => viewing,
    justSolved: () => justSolved,
    solvedFrom: (where, index, id, next) => solvedFrom(where, index, id, next),
    goToStep: (key) => goToStep(key),
    cleanup: (stop) => cleanups.add(stop),
    syncDock: () => syncDock(),
  };
  const debrief = createDebrief(ctx);
  setChildren(root, ws.el);
  const qPane = h("div", { class: "ws-question" });
  ws.pane("question").append(qPane);

  /* ---------- the status line: the title (the only h1), stage, score and par, clock, event, costs ---------- */
  const elScore = h("span", { class: "cs-item cs-score" });
  const elTime = h("span", { class: "cs-item cs-time" });
  const elFill = h("span", { class: "progress-fill" });
  const eventSlot = h("span", { class: "cs-item cs-event", hidden: true });
  /** The class event on this case (live, or starting soon), looked up once per page load. */
  let eventPick: CaseClassContext["event"] = null;
  /** The classes that assigned this case (#231): one chip in the status line. */
  const assignedSlot = h("span", { class: "cs-item cs-assigned", hidden: true });
  let eventLooked = false;

  const tick = (): void => {
    const p = player;
    if (p === null) return;
    const solved = QUESTION_ORDER.filter((id) => isDone(stageProgress(p, id))).length;
    setChildren(elScore, h("bdi", { class: "tnum" }, TW().statusScore(formatNumber(p.score), formatNumber(p.maxScore))));
    // The clock starts at "I'm ready" (setupDoneAt), not while the player reads the briefing.
    if (p.setupDoneAt === null) {
      elTime.textContent = TW().statusClock;
      delete elTime.dataset.clock;
    } else {
      const start = Date.parse(p.setupDoneAt);
      const end = p.completedAt !== null ? Date.parse(p.completedAt) : Date.now();
      const clock = formatClock(end - start);
      if (elTime.dataset.clock !== clock) {
        elTime.dataset.clock = clock;
        setChildren(elTime, h("span", { "aria-hidden": "true" }, "⏱ "), h("span", { class: "visually-hidden" }, `${TW().statusTimeSr} `), h("bdi", { class: "tnum", dir: "ltr" }, clock));
      }
    }
    elFill.style.width = `${(solved / QUESTION_ORDER.length) * 100}%`;
  };

  const stepName = (key: StepKey): string => (key === "setup" ? T().setup : key === "debrief" ? T().debrief : stageLabel(c, key));

  /** "Stage 2 of 6: What changed?" for the stage the player is on (the number shortens to "2/6" on phones). */
  const stageItem = (p: ProgressView): HTMLElement => {
    const now = currentStage(p);
    if (now === "setup" || now === "debrief")
      return h("span", { class: "cs-item cs-stage" }, h("span", { class: "cs-n" }, now === "setup" ? TW().statusSetup : TW().statusDebrief));
    const n = QUESTION_ORDER.indexOf(now) + 1;
    const total = QUESTION_ORDER.length;
    return h(
      "span",
      { class: "cs-item cs-stage" },
      h("span", { class: "cs-n cs-n-long" }, `${TW().statusStage(n, total)}:`),
      h("span", { class: "cs-n cs-n-short", "aria-hidden": "true", dir: "ltr" }, TW().statusStageShort(n, total)),
      " ",
      contentText("bdi", { class: "cs-name", title: stepName(now) }, stepName(now)),
    );
  };

  /**
   * The case title is the page's one h1. While the account gate (or the instructor's preview) fills the Question
   * tab, that pane has its own h1, so there the title is plain text.
   */
  const titleEl = (): HTMLElement => {
    const tag = mode === "gate" && ws.tab() === "question" ? "p" : "h1";
    return h(tag, { class: "cs-title", title: c.title }, nameNode(c.title)); // it ellipsises: the full title on hover
  };

  const drawStatus = (): void => {
    const p = player;
    if (mode === "gate" || p === null) {
      setChildren(ws.status, h("div", { class: "cs-line" }, titleEl()));
      return;
    }
    // The short label fits the narrowest phones (#275); the name stays the full one, which contains it (2.5.3).
    const costsBtn = h(
      "button",
      { type: "button", class: "btn btn-ghost btn-sm cs-costs", "aria-label": TW().costs },
      h("span", { class: "cs-costs-long" }, TW().costs),
      h("span", { class: "cs-costs-short", "aria-hidden": "true" }, TW().costsShort),
    );
    const costsPanel = costsPopover(c, p);
    popover(costsBtn, costsPanel, { align: "end", onOpen: () => costsPanel.focus() });
    setChildren(
      ws.status,
      h("div", { class: "cs-line" }, titleEl(), assignedSlot, stageItem(p), elScore, elTime, eventSlot, costsBtn, costsPanel),
      h("span", { class: "cs-progress", "aria-hidden": "true" }, elFill),
    );
  };

  /* ---------- event runs (#253): one chip in the status line, the run choice as a popover from it (F6) ---------- */

  const switchRun = (choice: RunChoice): void => {
    writeRunChoice(c.id, choice);
    reload();
  };

  const drawEvent = (): void => {
    const p = player;
    if (p === null) return;
    const picked = eventPick;
    const onEventRun = p.run !== null;
    const className = p.run?.className ?? picked?.className ?? null;
    if (className === null) {
      eventSlot.hidden = true;
      setChildren(eventSlot);
      return;
    }
    const open = picked !== null && eventRunOpen(picked.event, serverNow());
    // The event's clock is the top bar's class chip (#283), the page's one event clock: the status line shows the
    // class only while there is a run to choose, as the chip that opens the choice (F6), and not while the first
    // visit's choice card names it already (the class is named once).
    const cardUp = ws.notice.querySelector(".run-choice") !== null;
    if ((!onEventRun && !open) || (!onEventRun && cardUp)) {
      eventSlot.hidden = true;
      setChildren(eventSlot);
      return;
    }
    const label: Child[] = [
      h("span", { class: "visually-hidden" }, `${onEventRun ? TR().runSr : `${TW().classEventSr}:`} `),
      onEventRun ? h("span", { class: "chip pill-info cs-run-chip", "aria-hidden": "true" }, TR().runChip) : null,
      h("bdi", { class: "cs-class", title: className }, className),
    ];
    eventSlot.classList.toggle("cs-run", onEventRun);
    eventSlot.hidden = false;
    const chip = h("button", { type: "button", class: "btn btn-ghost btn-sm cs-event-chip" }, label);
    const titleId = `run-pop-h-${c.id}`;
    const panel = h(
      "div",
      { class: "costs-panel run-panel", role: "dialog", "aria-labelledby": titleId, tabindex: "-1" },
      h("h2", { class: "costs-h", id: titleId }, TW().runMenuTitle),
      onEventRun
        ? [
            h("p", {}, TR().runSr, " ", h("bdi", {}, className), "."),
            h("button", { type: "button", class: "btn btn-sm cs-run-switch", onclick: () => switchRun({ kind: "own" }) }, TR().switchOwnLong),
          ]
        : [
            h("p", {}, p.completedAt !== null ? TR().choiceDone : TR().choiceBody),
            h(
              "button",
              { type: "button", class: "btn btn-sm cs-run-switch", onclick: () => picked !== null && switchRun({ kind: "event", classId: picked.classId }) },
              h("span", { class: "run-choice-label" }, TR().playEvent, " ", h("bdi", {}, className)),
            ),
          ],
    );
    popover(chip, panel, { align: "start", onOpen: () => panel.focus() });
    setChildren(eventSlot, chip, panel);
  };

  /** The full choice card: only on a first visit to the case while its class event is open, never on the debrief. */
  const drawRunCard = (): void => {
    const p = player;
    const picked = eventPick;
    setChildren(ws.notice);
    if (p === null || picked === null || p.completedAt !== null) return;
    const offer = runOffer({ onEventRun: p.run !== null, eventOpen: eventRunOpen(picked.event, serverNow()), choice: readRunChoice(c.id) });
    if (offer !== "ask") return;
    // Seen once is enough: the next visit shows only the chip, which keeps the same choice.
    writeRunChoice(c.id, { kind: "own" });
    setChildren(
      ws.notice,
      runChoiceCard({
        className: picked.className,
        onEvent: () => switchRun({ kind: "event", classId: picked.classId }),
        onOwn: () => {
          setChildren(ws.notice);
          drawEvent();
          ws.status.querySelector<HTMLElement>(".cs-title")?.focus();
        },
      }),
    );
  };

  const lookupEvent = (): void => {
    if (eventLooked) return;
    eventLooked = true;
    void caseClassContext(c.id).then(({ event: picked, assignedBy }) => {
      if (disposed || !root.isConnected) return;
      eventPick = picked;
      if (assignedBy.length > 0) {
        const names = listText(assignedBy);
        setChildren(assignedSlot, h("span", { class: "chip pill-info cs-assigned-chip", title: TCT().assignedBy(names) }, TCT().assigned, h("span", { class: "visually-hidden" }, ` (${TCT().assignedBy(names)})`)));
        assignedSlot.hidden = false;
      }
      setClassEventChip(picked === null ? null : { caseId: c.id, classId: picked.classId, className: picked.className, event: picked.event });
      drawRunCard();
      drawEvent();
    });
  };

  /* ---------- the stepper: the stage nav, the same on every tab ---------- */

  const goToStep = (key: StepKey): void => {
    const p = player;
    if (p === null || stepState(p, key) === "locked") return;
    if (key === "debrief") {
      ws.show("debrief");
      ws.pane("debrief").querySelector<HTMLElement>(".stage-goal")?.focus({ preventScroll: true });
      return;
    }
    viewing = key;
    keepViewing = true;
    focusNext = { kind: "heading" };
    ws.show("question");
    draw();
  };

  const drawStepper = (): void => {
    const p = player;
    if (p === null) {
      setChildren(ws.stepper);
      return;
    }
    const current = currentStage(p);
    const onQuestion = ws.tab() === "question";
    setChildren(
      ws.stepper,
      h(
        "ol",
        { class: "stepper ws-steps", "aria-label": T().stagesLabel },
        STEP_KEYS.map((key, i) => {
          const state = stepState(p, key);
          const label = stepName(key);
          const num = key === "setup" ? "0" : key === "debrief" ? "★" : String(i);
          const icon = state === "solved" ? "✓" : state === "revealed" ? "–" : num;
          const stateText = { locked: T().stLocked, active: T().stCurrent, solved: T().stSolved, revealed: T().stRevealed }[state];
          const isViewing = key === "debrief" ? ws.tab() === "debrief" : onQuestion && key === viewing;
          const locked = state === "locked";
          // aria-current marks the stage the player is on; the one on screen is named "viewing" and underlined.
          // Locked steps stay focusable (aria-disabled), so their names can be read ahead.
          const btn = h(
            "button",
            {
              type: "button",
              class: `step step-${state}${isViewing ? " is-viewing" : ""}${key === current ? " is-current" : ""}`,
              "aria-disabled": locked ? "true" : null,
              "aria-current": key === current ? "step" : null,
              "aria-label": `${key === "setup" || key === "debrief" ? "" : T().stageN(i)}${label} (${stateText})${isViewing ? `, ${TP().viewing}` : ""}`,
              onclick: () => goToStep(key),
            },
            // The glyph is drawn by CSS (attr(data-glyph)) so it is not text: the button's name is its label and
            // state (WCAG 2.5.3); the label shows in a tooltip.
            h("span", { class: "step-icon", "aria-hidden": "true", "data-glyph": icon }),
          );
          tooltip(btn, label);
          return h("li", {}, btn);
        }),
      ),
    );
  };

  /* ---------- account gate and progress ---------- */

  /** The Question tab while the session and the progress load: the stage card's skeleton, one status label (#237). */
  const questionLoading = (): HTMLElement =>
    delayed(h("div", { class: "sk" }, brandLoader(T().loadingInvestigation, { cls: "sk-loader" }), stageSkeleton()));

  /** Signed out, pending, the instructor, a forced password change: the gate fills the Question tab. */
  const gate = (): void => {
    mode = "gate";
    gateKind = "loading";
    player = null;
    follower?.stop();
    follower = null;
    stopDrawn();
    ws.setTabs(tabAvailability({ player: false, finished: false, narrow: phone.matches }), { commands: null, hints: null });
    drawStatus();
    // A likely player keeps the stepper's room while the session and progress load (#237): no jump when it fills.
    setChildren(ws.stepper, likelyFrame().plays ? stepperSkeleton(STEP_KEYS.length) : null);
    setChildren(ws.dock);
    setChildren(ws.notice);
    setChildren(ws.bar);
    setChildren(ws.pane("hints"));
    debrief.reset();
    commands?.update({ kind: "loading" });
    syncDock();
    // a 401 mid-play re-runs the gate; the answer drafts and the Explorer survive it
    onAuthLoss(() => {
      gate();
      ws.show("question");
    });
    withApprovedAccount(qPane, c.title, () => loadProgress(), {
      loading: questionLoading,
      onAdmin: () => {
        gateKind = "admin";
        // Only the instructor sees the preview: its code loads for that session alone (#244).
        void import("./present").then((m) => {
          if (!disposed && mode === "gate" && gateKind === "admin") m.renderInstructorPreview(qPane, c);
        });
        commands?.update({ kind: "admin" });
        onShowTitle(ws.tab());
      },
      allowGuest: true,
    });
    void loadAccount()
      .then((account) => {
        if (mode !== "gate" || disposed) return;
        if (account === null) gateKind = "signed-out";
        else if (isAdmin(account)) gateKind = "admin";
        else gateKind = "other";
        commands?.update(gateState());
      })
      .catch(() => undefined);
  };

  const gateState = (): CommandsState =>
    gateKind === "signed-out" ? { kind: "signed-out" } : gateKind === "admin" ? { kind: "admin" } : { kind: "loading" };

  const reload = (): void => {
    gate();
  };

  const loadProgress = (): void => {
    setChildren(qPane, questionLoading());
    const onEventRun = runClassOf(c.id) !== null;
    // The router may have asked already, beside the content and code (#244): take that answer instead of asking twice.
    (takeProgress(c.id) ?? getProgress(c.id))
      .catch((err: unknown) => {
        // A stored event run that the server no longer opens (#253): back to the own run, and say so.
        if (!onEventRun || !(err instanceof ApiError) || (err.code !== "event-not-live" && err.code !== "not-a-member")) throw err;
        writeRunChoice(c.id, { kind: "own" });
        toast({ tone: "warning", text: TR().runClosed });
        return getProgress(c.id);
      })
      .then((progress) => {
        if (!disposed) becomePlayer(progress);
      })
      .catch((err: unknown) => {
        // Session expired or approval revoked since the page loaded: re-run the gate with fresh state.
        if (handleAuthLoss(err)) return;
        // Say so where it can be seen, whichever tab was asked for; Try again comes back to it.
        const asked = wanted;
        ws.show("question", { quiet: true });
        wanted = asked;
        setChildren(
          qPane,
          h(
            "section",
            { class: "center-card", role: "alert" },
            h("h2", {}, T().cantLoadProgress),
            h("p", { class: "muted" }, errorMessage(err)),
            h("button", { type: "button", class: "btn btn-primary", onclick: reload }, T().tryAgain),
          ),
        );
      });
  };

  const becomePlayer = (progress: ProgressView): void => {
    mode = "player";
    player = progress;
    if (!keepViewing || stepState(progress, viewing) === "locked") viewing = defaultViewing(progress);
    follower?.stop();
    // Progress bought or answered in another tab, or changed while this one was hidden (#203). The player keeps
    // the stage they were reading unless it was the current one and has moved on.
    follower = followProgress({
      initial: progress,
      load: () => getProgress(c.id),
      alive: () => !disposed && root.isConnected,
      apply: (next) => {
        const p = player;
        const followCurrent = p === null || viewing === defaultViewing(p);
        update(next, followCurrent ? undefined : viewing, null);
      },
    });
    const tab = wanted ?? defaultTab(progress);
    wanted = null;
    initialShown = true;
    draw();
    ws.show(tab);
    lookupEvent();
    drawRunCard();
    drawEvent();
  };

  /** `focus: null` (a sync from another tab): focus stays where it was, or on the same field once redrawn. */
  const update = (next: ProgressView, view?: StageKey, focus: FocusTarget | null = { kind: "heading" }): void => {
    player = next;
    // A stage the server's progress says is locked (after a reset seen in a stale-write reply) is never shown.
    viewing = view !== undefined && stepState(next, view) !== "locked" ? view : defaultViewing(next);
    focusNext = focus;
    if (focus !== null && focus.kind !== "dock" && focus.kind !== "bar" && focus.kind !== "result") justSolved = null;
    const active = document.activeElement;
    const typing = focus === null && active instanceof HTMLElement && root.contains(active) ? active.id : "";
    const y = contentScrollTop();
    draw();
    if (focus === null && ws.tab() !== "evidence") scrollContentTo(y);
    if (typing !== "") document.getElementById(typing)?.focus({ preventScroll: true });
  };

  /* ---------- the panes ---------- */

  const applyFocus = (): void => {
    const target = focusNext;
    focusNext = null;
    if (target === null) return;
    let el: HTMLElement | null = null;
    if (target.kind === "heading" || target.kind === "result") {
      if (ws.tab() !== "question") ws.show("question");
      const pane = ws.pane("question");
      el = (target.kind === "result" ? pane.querySelector<HTMLElement>(".result-title") : null) ?? pane.querySelector<HTMLElement>(".stage-goal");
    } else if (target.kind === "hint") {
      if (ws.tab() !== "hints") ws.show("hints");
      el = ws.pane("hints").querySelector<HTMLElement>(`[data-hint="${target.index}"]`);
    } else if (target.kind === "command") {
      el = ws.pane("commands").querySelector(`[data-tool="${CSS.escape(target.toolId)}"]`)?.querySelector<HTMLElement>(".btn-copy") ?? null;
    } else if (target.kind === "dock") {
      el = ws.dock.querySelector<HTMLElement>("input, .dock-next");
    } else {
      // The phone bar shows once its observer has seen the field off screen: focus it after that.
      const bar = ws.bar.querySelector<HTMLElement>(".answer-bar-input");
      window.setTimeout(() => bar?.focus({ preventScroll: true }), 150);
      return;
    }
    if (el === null) return;
    el.focus({ preventScroll: true });
    if (target.kind !== "dock") el.scrollIntoView({ block: "nearest", behavior: "auto" });
  };

  const draw = (): void => {
    const p = player;
    if (p === null || disposed) return;
    stopDrawn();
    lastView = { caseId: c.id, stage: viewing };
    const active = activeStage(p);
    const q = active === null ? undefined : questionFor(c, active);
    const s = active === null ? undefined : stageProgress(p, active);
    ws.setTabs(tabAvailability({ player: true, finished: p.completedAt !== null, narrow: phone.matches }), {
      commands: stageCommandCount(c, active),
      hints: q !== undefined && s !== undefined ? { used: s.hintsRevealed, total: q.hints.length } : null,
    });
    drawStatus();
    drawEvent();
    drawStepper();
    drawQuestion(p);
    drawHints(ctx, p);
    drawDock(ctx, p);
    commands?.update({ kind: "player", progress: p });
    if (p.completedAt !== null) debrief.draw(p);
    applyFocus();
    tick();
    if (p.completedAt === null) every(1000, tick);
  };

  /** The active stage's phone answer bar, set while the Question tab draws its form. */
  let pendingBar: HTMLElement | null = null;

  /** The Question tab: setup, or the stage the stepper names, and "Playing as … · switch". */
  const drawQuestion = (p: ProgressView): void => {
    pendingBar = null;
    const main = h("section", { class: "stage-wrap", id: "stage", tabindex: "-1" });
    if (viewing === "setup") main.append(renderSetup(ctx, p));
    else main.append(renderQuestionStage(p, viewing));
    setChildren(qPane, main, playerTag(p));
    setChildren(ws.bar, pendingBar);
  };

  // On a shared lab computer this is the quickest way to hand over, so it stays next to the name, but it asks
  // first: signing out clears the unchecked answer drafts. Then straight to sign-in (the local session clears
  // even if logout fails). A guest can never sign back in, so a guest gets the account menu's warning, with
  // "Create an account first" (#206), instead of "your progress is saved".
  const switchPlayer = (): void => {
    const asked = isGuest(cachedAccount()) ? confirmGuestSignOut() : confirm({ title: T().switchTitle, body: T().switchBody, confirmLabel: T().switchConfirm });
    void asked.then((ok) => {
      if (!ok) return;
      clearAnswerDrafts();
      void signOut()
        .catch(() => undefined)
        .finally(() => {
          location.hash = "#/login";
        });
    });
  };

  /** "Playing as … · not you? switch", under the stage (moved out of the header in #216). */
  const playerTag = (p: ProgressView): HTMLElement =>
    h(
      "p",
      { class: "player-tag" },
      T().playingAs,
      // textContent only; a guest's generated name (guest-<id>) means nothing to them, so "Guest" (#206)
      h("strong", { dir: "auto" }, isGuest(cachedAccount()) ? TGu().guestName : p.username),
      " · ",
      h("button", { type: "button", class: "link-btn", onclick: switchPlayer }, T().switchPlayer),
    );

  /* ---------- a question stage ---------- */

  const renderQuestionStage = (p: ProgressView, id: QuestionId): HTMLElement => {
    const q = questionFor(c, id);
    const s = stageProgress(p, id);
    const index = QUESTION_ORDER.indexOf(id) + 1;
    const kicker = h("p", { class: "stage-kicker" }, T().stageOf(index, QUESTION_ORDER.length));
    if (q === undefined || s === undefined) return h("div", { class: "stage" }, kicker, h("h2", { class: "stage-goal", tabindex: "-1" }, T().stageUnavailable));
    const stage = q.stage;
    const nextKey: StepKey = QUESTION_ORDER[index] ?? "debrief";
    const goal = contentText("h2", { class: "stage-goal", tabindex: "-1" }, stage?.goal ?? q.title);
    // A one-line summary until the player opens it (remembered), so the answer field stays near the top (#213).
    const lookFor =
      stage && stage.lookFor.length > 0
        ? h("details", { class: "look-for", open: readPref("lookForOpen") === "1" }, h("summary", {}, T().lookFor), h("ul", {}, stage.lookFor.map((l) => inlineMd("li", l))))
        : null;
    lookFor?.addEventListener("toggle", () => writePref("lookForOpen", lookFor.open ? "1" : "0"));

    /* finished stage: read-only */
    if (s.status === "solved" || s.status === "revealed") {
      const solved = s.status === "solved";
      // The hints were paid for, so they stay readable after the stage is over.
      const usedHints = p.unlocked.hints[id] ?? [];
      const note = p.unlocked.notes[id] ?? q.successNote;
      const answer = s.revealedAnswer;
      const continueBtn =
        currentStage(p) !== id
          ? h(
              "button",
              {
                type: "button",
                class: "btn btn-primary btn-lg",
                onclick: () => {
                  if (nextKey === "debrief" && p.completedAt !== null) {
                    ws.show("debrief");
                    ws.pane("debrief").querySelector<HTMLElement>(".stage-goal")?.focus({ preventScroll: true });
                    return;
                  }
                  update(p, defaultViewing(p), { kind: "heading" });
                },
              },
              nextKey === "debrief" ? T().continueDebrief : T().continueStage(index + 1),
            )
          : null;
      return h(
        "div",
        { class: "stage" },
        kicker,
        goal,
        lookFor,
        markCopyNote(prose("prose prompt", q.prompt)),
        h(
          "div",
          { class: `result-panel ${solved ? "is-solved" : "is-revealed"}${justSolved?.index === index ? " pop" : ""}` },
          // Focus target after a solve or a reveal; the result itself is announced through the shared region.
          h("p", { class: "result-title with-icon", tabindex: "-1" }, solved ? null : inlineIcon("eye"), solved ? T().solvedPts(s.points) : T().revealedPts),
          // The player's own answer (#133): only in their own progress; stages solved before it have none.
          solved && s.solvedAnswer !== null ? h("p", { class: "answer-line own-answer" }, T().yourAnswerLabel, h("code", { class: "answer-code", dir: "ltr" }, s.solvedAnswer)) : null,
          solved && s.breakdown !== null ? breakdownTable(s.breakdown) : null,
          !solved && answer !== null ? h("p", { class: "answer-line" }, T().answerLabel, h("code", { class: "answer-code" }, answer), copyButton(() => answer)) : null,
          // The success note comes with the finished stage's progress (audit D-01); the served content has it empty.
          note !== "" ? prose("prose", note) : null,
          continueBtn,
        ),
        // A guest is asked to save right after a solve, when the run has just shown its value (#227).
        solved && justSolved?.index === index ? guestSaveCard("stage") : null,
        usedHints.length > 0
          ? h(
              "div",
              { class: "block hints hints-used" },
              h("h3", {}, TP().hintsUsedHead),
              h(
                "ol",
                { class: "hint-list" },
                usedHints.map((text, i) => h("li", { class: "hint" }, h("span", { class: "hint-label" }, TP().hintLabel(i + 1, q.hints[i]?.cost ?? 0)), prose("prose", text))),
              ),
            )
          : null,
      );
    }

    if (s.status === "locked") return h("div", { class: "stage" }, kicker, h("h2", { class: "stage-goal", tabindex: "-1" }, T().finishPrevious));

    /* the active stage */
    const meterRef: { current: ReturnType<typeof stageMeter> | null } = { current: null };
    const af = answerForm({
      caseId: c.id,
      questionId: id,
      question: q,
      stage: s,
      index,
      cleanOpen: isCleanSoFar(s),
      withBar: true,
      note: justSolved !== null && ws.tab() !== "question" ? `✓ ${TW().dockSolved(justSolved.index, justSolved.points)}` : undefined,
      onSolved: (next) => solvedFrom("question", index, id, next),
      onWrong: (next) => meterRef.current?.refresh(next),
      onServerProgress: (server) => update(server, id),
    });
    cleanups.add(af.dispose);
    const meter = stageMeter(c, q, s);
    meterRef.current = meter;
    every(1000, () => meter.tick());

    // The tip, this stage's commands and the bought hints: a side column above 1200px, the tip alone below (#300).
    const side = stageSide({
      c,
      id,
      q,
      progress: p,
      openEvidence: openTip,
      openCommand,
      openCommands: () => ws.show("commands", { focusTab: true }),
      openHints: () => ws.show("hints", { focusTab: true }),
      onProgress: (next) => update(next, id),
    });

    // "Need help?" points to the Hints tab, which owns buying a hint and revealing the answer (F5).
    const helpLabelId = `need-help-${id}`;
    const needHelp = h(
      "div",
      { class: "need-help", role: "group", "aria-labelledby": helpLabelId },
      h("p", { class: "need-help-label", id: helpLabelId }, TW().needHelp),
      h("p", { class: "muted small need-help-body" }, TW().needHelpBody(s.hintsRevealed, q.hints.length)),
      h("div", { class: "need-help-actions" }, h("button", { type: "button", class: "btn btn-ghost btn-sm need-help-open", onclick: () => ws.show("hints", { focusTab: true }) }, TW().needHelpOpen)),
    );

    pendingBar = af.bar?.el ?? null;
    return h("div", { class: `stage is-active${side !== null ? " has-side" : ""}` }, h("div", { class: "q-col" }, kicker, goal, markCopyNote(prose("prose prompt", q.prompt)), lookFor, af.form, meter.el, needHelp, aiNote(q.aiCoach)), side);
  };

  /** "Open in Evidence" on a stage tip (#300): the Evidence tab on the tip's file, with its filters on. */
  const openTip = (query: string | null): void => {
    if (query !== null) {
      // A mounted Explorer swaps its file and filters; a new one reads them from the address as it starts.
      if (explorer !== null) explorer.applyQuery(query);
      else history.replaceState(history.state, "", caseTabHash(c.id, "evidence", new URLSearchParams(query)));
    }
    ws.show("evidence", { focusTab: true });
  };

  /** A command row in the side column: its row on the Commands tab, open, with focus on its summary. */
  const openCommand = (toolId: string): void => {
    ws.show("commands");
    const row = ws.pane("commands").querySelector<HTMLDetailsElement>(`details[data-tool="${CSS.escape(toolId)}"]`);
    if (row === null || row.hidden) {
      ws.show("commands", { focusTab: true });
      return;
    }
    row.open = true;
    const sum = row.querySelector<HTMLElement>("summary");
    sum?.focus({ preventScroll: true });
    sum?.scrollIntoView({ block: "nearest", behavior: "auto" });
  };

  /** A correct answer: on the Question tab the stage shows its result; elsewhere the page moves on in place. */
  const solvedFrom = (where: "question" | "dock", index: number, id: QuestionId, next: ProgressView): void => {
    justSolved = { index, points: next.stages[id]?.points ?? 0 };
    if (where === "question" && ws.tab() === "question") return update(next, id, { kind: "result" });
    // "✓ Stage 1 solved +143 · Stage 2: …" on the same tab (#281): the Question tab moves on to the next stage too.
    update(next, undefined, where === "dock" ? { kind: "dock" } : { kind: "bar" });
  };

  /* ---------- the answer dock (Evidence, Commands, Hints) ---------- */

  /** The dock shows on the three working tabs for a player; phones use the pinned answer bar instead (CSS). */
  const syncDock = (): void => {
    ws.setDock(mode === "player");
  };

  /* ---------- tabs: lazy panes, titles ---------- */

  const onShowTitle = (tab: CaseTab): void => {
    if (gateKind === "admin" && tab === "question") return; // the preview names itself
    const t = c.title;
    document.title =
      tab === "evidence"
        ? TT().exDocTitle(t)
        : tab === "commands"
          ? T().allCommandsTitle(t)
          : tab === "hints"
            ? `${TW().paneHints} · ${t} · IncidentLab`
            : tab === "debrief"
              ? `${TW().paneDebrief} · ${t} · IncidentLab`
              : `${t} · IncidentLab`;
  };

  /** False until the first (quiet) show: later shows while the gate is up are the player's own choice. */
  let initialShown = false;

  function onShow(tab: CaseTab): void {
    if (mode === "gate" && initialShown) wanted = tab;
    onShowTitle(tab);
    if (tab === "evidence" && explorer === null) mountExplorer();
    if (tab === "commands" && commands === null) {
      recordVisit({ kind: "toolbox", caseId: c.id });
      const pane = commandsPane({
        c,
        onProgress: (next, revealedTool) => update(next, viewing, revealedTool === undefined ? null : { kind: "command", toolId: revealedTool }),
        toQuestion: () => ws.show("question", { focusTab: true }),
      });
      commands = pane;
      ws.pane("commands").append(pane.el);
      pane.update(player !== null ? { kind: "player", progress: player } : gateState());
    }
    if (tab === "debrief" && player !== null && player.completedAt !== null) debrief.draw(player);
    // The status title is plain text only while the gate's own h1 is on screen; the stepper marks the stage viewed.
    if (mode === "gate") drawStatus();
    else drawStepper();
    syncDock();
    // The run choice card never shows on the debrief (F6).
    ws.notice.hidden = tab === "debrief";
  }

  const hintBadge = (p: ProgressView): { used: number; total: number } | null => {
    const id = activeStage(p);
    const q = id === null ? undefined : questionFor(c, id);
    const s = id === null ? undefined : stageProgress(p, id);
    return q !== undefined && s !== undefined ? { used: s.hintsRevealed, total: q.hints.length } : null;
  };

  const explorerHost = h("div", { class: "ws-explorer" });
  ws.pane("evidence").append(h("h2", { class: "visually-hidden" }, TW().evidenceHeadSr), explorerHost);
  const mountExplorer = (): void => {
    void import("./explorer").then((m) => {
      if (disposed || explorer !== null) return;
      explorer = m.renderExplorer(explorerHost, c, {
        // the Explorer's own query, with the workspace's tab beside it
        route: (q) => {
          const query = new URLSearchParams(q);
          const out = new URLSearchParams();
          out.set("tab", ws.tab());
          for (const [k, v] of query) out.append(k, v);
          return `#/case/${encodeURIComponent(c.id)}?${out.toString()}`;
        },
      });
    });
  };

  // A narrower screen hides a locked debrief tab (four phone segments); a wider one shows it again.
  const onWidth = (): void => {
    const p = player;
    if (p === null) return;
    ws.setTabs(tabAvailability({ player: true, finished: p.completedAt !== null, narrow: phone.matches }), { commands: stageCommandCount(c, activeStage(p)), hints: hintBadge(p) });
  };
  phone.addEventListener("change", onWidth);

  const me: CasePage = {
    caseId: c.id,
    root,
    adopt: (query) => {
      const tab = tabFromQuery(query);
      const file = query.get("f");
      if (file !== null) {
        // a link with filters (a stage tip's preset) replaces the Explorer's; a bare file link keeps them
        if (explorer !== null && (query.has("q") || query.has("jf"))) explorer.applyQuery(query.toString());
        else if (explorer !== null) explorer.openFile(file);
        else mountExplorer(); // it reads the file from the URL as it starts
      }
      const target = tab ?? (file !== null ? "evidence" : ws.tab());
      ws.show(target);
      // still behind the gate: Hints and the Debrief open once the progress says they can
      if (mode === "gate" && (target === "hints" || target === "debrief")) wanted = target;
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      stopDrawn();
      follower?.stop();
      follower = null;
      explorer?.dispose();
      explorer = null;
      phone.removeEventListener("change", onWidth);
      ws.dispose();
    },
  };
  page = me;

  // The first tab shows at once (the Explorer starts loading while the account is checked); the URL and the
  // remembered tab are written once the page knows which tabs it offers.
  ws.show(wanted ?? "question", { quiet: true });
  initialShown = true;
  gate();
  if (!relabel) scrollContentTo(0);
}

/* ================= event runs (#253) ================= */

/**
 * The choice on the own run while a class event is open on this case: play the event run (counts on the class
 * board only) or continue the own run. Never for a finished case (the status line's event chip tells that player
 * how the event run counts). Shown on the first visit only (F6); the event chip keeps the same choice after that.
 */
function runChoiceCard(input: { className: string; onEvent: () => void; onOwn: () => void }): HTMLElement {
  const titleId = "run-choice-title";
  return h(
    "section",
    { class: "run-choice", "aria-labelledby": titleId },
    h("h2", { class: "run-choice-title", id: titleId }, TR().choiceTitle),
    h("p", { class: "run-choice-class" }, TR().choiceClass, " ", h("bdi", {}, input.className)),
    // A-10: on phones the explanation folds behind a summary so the card stays a few lines tall above the tab's work
    // (the play button already names the class and says where the points count)
    h(
      "details",
      { class: "run-choice-more", open: !window.matchMedia("(max-width: 640px)").matches },
      h("summary", { class: "run-choice-summary" }, TR().choiceMore),
      h("p", { class: "run-choice-body" }, TR().choiceBody),
    ),
    h(
      "div",
      { class: "run-choice-actions" },
      h(
        "button",
        { type: "button", class: "btn btn-primary run-choice-event", onclick: input.onEvent },
        // one span, so the flex button wraps the label as text rather than as columns
        h("span", { class: "run-choice-label" }, TR().playEvent, " ", h("bdi", {}, input.className), " ", h("span", { class: "run-choice-note" }, TR().playEventNote)),
      ),
      h("button", { type: "button", class: "btn btn-ghost run-choice-own", onclick: input.onOwn }, TR().continueOwn),
    ),
  );
}
