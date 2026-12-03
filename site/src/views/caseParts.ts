// Shared parts of the case workspace (#281): its types, the page context the tab modules draw with, progress and
// scoring helpers (display only; server/services/scoring.ts decides), and the widgets more than one tab shows.
import { QUESTION_ORDER, SCORING, type ProgressView, type QuestionId, type ScoreBreakdown, type StageProgress } from "../../shared/contract";
import type { Case, Question } from "../../shared/case";
import { playErrorText } from "../lib/errors";
import { h, html, type Child } from "../lib/dom";
import { ICONS, type IconName } from "../shell/icons";
import { bidiProse } from "../lib/bidi";
import { md, mdInline } from "../lib/markdown";
import { formatClock, formatDuration } from "../lib/time";
import { formatNumber } from "../i18n/i18n";
import { caseSummaries } from "../content/load";
import type { CaseTab } from "../lib/case-tabs";
import { isCleanSoFar } from "./toolbox";
import { stageHelpPenalty, tipCostOf, tipsBought } from "../lib/stage-costs";
import type { Workspace } from "./caseWorkspace";
import { TG } from "../i18n/strings-game";
import { TP } from "../i18n/strings-play";
import { TW } from "../i18n/strings-case";
import { getLang } from "../i18n/i18n";

/** What the Question tab shows: the setup, or one of the six stages. The debrief is a tab of its own. */
export type StageKey = "setup" | QuestionId;
/** A step of the stepper: the stages, then the debrief (★). */
export type StepKey = StageKey | "debrief";
export type StepState = "locked" | "active" | "solved" | "revealed";
/**
 * Where focus goes after the next redraw. Every action that redraws names one, so focus never falls back to
 * <body>: the stage heading (stepper, Continue, I'm ready), the result (a solve or a reveal on the Question tab),
 * the hint just bought, the command just revealed (#210), or the answer dock's field after a solve from there.
 */
export type FocusTarget =
  | { kind: "heading" }
  | { kind: "result" }
  | { kind: "hint"; index: number }
  | { kind: "command"; toolId: string }
  | { kind: "dock" }
  | { kind: "bar" };

/* ---------- UI prefs (best effort, never required) ---------- */
export function readPref(key: string): string | null {
  try {
    return window.localStorage.getItem(`il.pref.${key}`);
  } catch {
    return null;
  }
}
export function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(`il.pref.${key}`, value);
  } catch {
    /* ignore */
  }
}

export const errorMessage = playErrorText;

/** A decorative stroke icon (shell/icons.ts) before a text label, which carries the meaning (#137). */
export const inlineIcon = (name: IconName): HTMLElement => html("span", { class: "inline-icon", "aria-hidden": "true" }, ICONS[name]);

/* ---------- scoring v2 helpers (mirror server/services/scoring.ts; display only) ---------- */

/** Time-bonus target for a stage: `targetMinutes`, else the case estimate split over six stages. */
export function targetSeconds(c: Case, q: Question): number {
  return Math.max(1, Math.round((q.targetMinutes ?? c.estMinutes / QUESTION_ORDER.length) * 60));
}

/** Full bonus within the target, fading linearly to 0 at 3x the target. */
export function timeBonus(solveSeconds: number, target: number): number {
  const ratio = Math.min(1, Math.max(0, (3 * target - solveSeconds) / (2 * target)));
  return Math.round(SCORING.TIME_BONUS_MAX * ratio);
}

export function hintPenalty(q: Question, revealed: number): number {
  return q.hints.slice(0, revealed).reduce((sum, hint) => sum + hint.cost, 0);
}

export function wrongPenalty(wrong: number): number {
  return Math.min(SCORING.WRONG_CAP, SCORING.WRONG_COST * wrong);
}

/* ---------- progress helpers ---------- */

export function questionFor(c: Case, id: QuestionId): Question | undefined {
  return c.questions.find((q) => q.id === id);
}

export function stageLabel(c: Case, id: QuestionId): string {
  const q = questionFor(c, id);
  return q?.stage?.name ?? q?.title ?? id.toUpperCase();
}

export function stageProgress(player: ProgressView, id: QuestionId): StageProgress | undefined {
  return player.stages[id];
}

export function isDone(s: StageProgress | undefined): boolean {
  return s !== undefined && (s.status === "solved" || s.status === "revealed");
}

/** The step the player is on: setup, the first unfinished stage, or the debrief once all six are done. */
export function currentStage(player: ProgressView): StepKey {
  if (player.setupDoneAt === null) return "setup";
  for (const id of QUESTION_ORDER) {
    if (!isDone(stageProgress(player, id))) return id;
  }
  return "debrief";
}

/** The active stage (answerable now), or null before setup and after the last stage. */
export function activeStage(player: ProgressView): QuestionId | null {
  const now = currentStage(player);
  return now === "setup" || now === "debrief" ? null : now;
}

/** What the Question tab shows by default: the current stage, or the last one once the case is finished. */
export function defaultViewing(player: ProgressView): StageKey {
  const now = currentStage(player);
  return now === "debrief" ? (QUESTION_ORDER[QUESTION_ORDER.length - 1] ?? "q6") : now;
}

export function stepState(player: ProgressView, key: StepKey): StepState {
  if (key === "setup") return player.setupDoneAt === null ? "active" : "solved";
  if (key === "debrief") return currentStage(player) === "debrief" ? "active" : "locked";
  const s = stageProgress(player, key);
  if (s === undefined) return "locked";
  return s.status;
}

export const STEP_KEYS: readonly StepKey[] = ["setup", ...QUESTION_ORDER, "debrief"];

/** The tab a player lands on when the URL and this browser tab name none: the debrief once finished. */
export function defaultTab(player: ProgressView): CaseTab {
  return player.completedAt !== null ? "debrief" : "question";
}

/** How many commands the active stage suggests (the Commands tab's badge). */
export function stageCommandCount(c: Case, id: QuestionId | null): number | null {
  if (id === null) return null;
  const ids = questionFor(c, id)?.stage?.tools ?? [];
  return c.toolbox.flatMap((sec) => sec.items).filter((it) => it.id !== undefined && ids.includes(it.id)).length;
}

/** The next case in the catalog after this one (wrapping), for the debrief's "Next case". */
export function nextCaseId(c: Case): string | null {
  const ids = caseSummaries().map((s) => s.id);
  if (ids.length < 2) return null;
  const at = ids.indexOf(c.id);
  return ids[(at + 1) % ids.length] ?? null;
}

/** Trusted build-time markdown, with the Hebrew-UI direction fix applied. */
export const prose = (cls: string, markdown: string): HTMLElement => bidiProse(html("div", { class: cls }, md(markdown)));
export const inlineMd = <K extends keyof HTMLElementTagNameMap>(tag: K, markdown: string): HTMLElementTagNameMap[K] => bidiProse(html(tag, {}, mdInline(markdown)));

/**
 * "Costs so far" (#216): every penalty of the case in one popover from the status line, so the meter only shows
 * the ones the stage on screen has paid. Hints, commands and wrong answers with their points, revealed answers,
 * and what the active stage has left in hints.
 */
export function costsPopover(c: Case, player: ProgressView): HTMLElement {
  let used = 0;
  let total = 0;
  let hintPts = 0;
  let commands = 0;
  let wrong = 0;
  let wrongPts = 0;
  let revealed = 0;
  for (const id of QUESTION_ORDER) {
    const q = questionFor(c, id);
    const s = stageProgress(player, id);
    if (q === undefined) continue;
    const hints = s?.hintsRevealed ?? 0;
    total += q.hints.length;
    used += hints;
    hintPts += hintPenalty(q, hints);
    commands += s?.commandsRevealed ?? 0;
    wrong += s?.wrongAttempts ?? 0;
    wrongPts += wrongPenalty(s?.wrongAttempts ?? 0);
    if (s?.status === "revealed") revealed += 1;
  }
  const commandPts = commands * SCORING.COMMAND_COST;
  // The Explorer tip is billed on the hints line too (audit E1), so it counts here as spent help.
  const tips = tipsBought(player, (id) => tipCostOf(questionFor(c, id)?.stage));
  const now = currentStage(player);
  const q = now === "setup" || now === "debrief" ? undefined : questionFor(c, now);
  const revealedNow = now === "setup" || now === "debrief" ? 0 : (stageProgress(player, now)?.hintsRevealed ?? 0);
  const next = q?.hints[revealedNow];
  const spent = hintPts + tips.points + commandPts + wrongPts;
  const titleId = `costs-h-${c.id}`;
  return h(
    "div",
    { class: "costs-panel", role: "dialog", "aria-labelledby": titleId, tabindex: "-1" },
    h("h2", { class: "costs-h", id: titleId }, TW().costs),
    used + tips.count + commands + wrong + revealed === 0
      ? h("p", { class: "costs-none" }, TW().costsNone)
      : h(
          "ul",
          { class: "costs-list" },
          h("li", {}, TW().costsHints(used, total, hintPts)),
          tips.count > 0 ? h("li", {}, TW().costsTips(tips.count, tips.points)) : null,
          commands > 0 ? h("li", {}, TW().costsCommands(commands, commandPts)) : null,
          wrong > 0 ? h("li", {}, TW().costsWrong(wrong, wrongPts)) : null,
          revealed > 0 ? h("li", {}, TW().costsRevealed(revealed)) : null,
          spent > 0 ? h("li", { class: "costs-total" }, TW().costsTotal(spent)) : null,
        ),
    q === undefined ? null : h("p", { class: "costs-stage" }, next !== undefined ? TW().costsStageHints(q.hints.length - revealedNow, next.cost) : TW().costsStageNoHints),
  );
}

/* ================= Stage 0: setup ================= */

/**
 * Every gain and cost, stated before the player starts: the bonuses a hint, command, wrong answer or
 * revealed answer forfeits are otherwise first met mid-stage. Open until the player has started.
 */
export function scoringRules(player: ProgressView): HTMLElement {
  return h(
    "details",
    { class: "briefing scoring-rules", open: player.setupDoneAt === null },
    h("summary", {}, TP().scoringHead),
    h(
      "ul",
      {},
      h("li", {}, TP().scoringGain(SCORING.TIME_BONUS_MAX, SCORING.CLEAN_BONUS, SCORING.FIRST_BLOOD_BONUS)),
      h("li", {}, TP().scoringCost(SCORING.COMMAND_COST, SCORING.WRONG_COST, SCORING.WRONG_CAP, SCORING.CLEAN_BONUS)),
      h("li", {}, TP().scoringReveal(SCORING.COMPLETION_BONUS)),
      h("li", {}, TP().scoringPar(formatNumber(player.maxScore))),
    ),
  );
}

/* ================= scoring widgets ================= */

/** A running clock from seconds (the live score meter). */
export const mmss = (seconds: number): string => formatClock(seconds * 1000);
const spent = (seconds: number): string => formatDuration(seconds, getLang());

export function breakdownTable(b: ScoreBreakdown): HTMLElement {
  const row = (label: Child, value: number, detail?: string, extra = ""): HTMLElement =>
    h(
      "tr",
      { class: `${value === 0 ? "is-zero" : value < 0 ? "is-minus" : "is-plus"}${extra}` },
      h("th", { scope: "row" }, label, detail ? h("span", { class: "bd-detail muted" }, detail) : null),
      h("td", { class: "num" }, TG().pts(value)),
    );
  return h(
    "table",
    { class: "breakdown" },
    h("caption", {}, TG().breakdownCaption),
    h(
      "tbody",
      {},
      row(TG().bdBase, b.base),
      row(TG().bdHints, b.hints),
      row(TG().bdCommands, b.commands),
      row(TG().bdWrong, b.wrong),
      row(TG().bdTime, b.time, TG().bdTimeDetail(spent(b.solveSeconds), spent(b.targetSeconds))),
      // A bonus that scored 0 says why, so the table explains itself.
      row(TG().bdClean, b.clean, b.clean === 0 && (b.hints < 0 || b.commands < 0 || b.wrong < 0) ? TP().cleanLost(b.hints < 0, b.commands < 0, b.wrong < 0) : undefined),
      row(h("span", { class: "with-icon" }, inlineIcon("drop"), TG().bdFirstBlood), b.firstBlood, b.firstBlood === 0 ? TP().firstTaken : undefined),
    ),
    h("tfoot", {}, h("tr", { class: "is-total" }, h("th", { scope: "row" }, TG().bdTotal), h("td", { class: "num" }, formatNumber(b.total)))),
  );
}

/**
 * Live "this stage so far": what the stage can still be worth, the time bonus counting down, the clean and
 * first-solver bonuses still on the table (or lost), and the penalties once there are any.
 */
export function stageMeter(c: Case, q: Question, initial: StageProgress): { el: HTMLElement; tick: () => void; refresh: (s: StageProgress) => void } {
  let stage = initial;
  const target = targetSeconds(c, q);
  const upTo = h("span", { class: "meter-item meter-upto" });
  const timeText = h("span", { class: "meter-value" });
  const timeSub = h("span", { class: "meter-sub muted" });
  const timeFill = h("span", { class: "meter-fill" });
  const clean = h("span", { class: "meter-item meter-bonus" });
  const first = h(
    "span",
    { class: "meter-item meter-bonus" },
    TP().meterFirst(SCORING.FIRST_BLOOD_BONUS),
    " ",
    h("span", { class: "meter-sub muted" }, TP().meterFirstSub),
  );
  const hints = h("span", { class: "meter-item" });
  const commands = h("span", { class: "meter-item" });
  const wrong = h("span", { class: "meter-item" });
  let penalties = 0;
  const tick = (): void => {
    const started = stage.startedAt === null ? Date.now() : Date.parse(stage.startedAt);
    const elapsed = Math.max(0, (Date.now() - started) / 1000);
    const bonus = timeBonus(elapsed, target);
    timeText.textContent = TP().meterTime(bonus);
    timeSub.textContent = elapsed < target ? TG().meterTimeFull(mmss(Math.ceil(target - elapsed))) : bonus > 0 ? TG().meterTimeFading : TG().meterTimeGone;
    timeFill.style.transform = `scaleX(${bonus / SCORING.TIME_BONUS_MAX})`;
    const possible = Math.max(0, q.points - penalties) + bonus + (isCleanSoFar(stage) ? SCORING.CLEAN_BONUS : 0) + SCORING.FIRST_BLOOD_BONUS;
    upTo.textContent = TP().meterUpTo(possible);
  };
  const refresh = (next: StageProgress): void => {
    stage = next;
    // The hints line as the server bills it: hint costs plus a bought Explorer tip (audit E1).
    const hp = stageHelpPenalty(q.hints.map((hint) => hint.cost), stage, tipCostOf(q.stage));
    const cp = SCORING.COMMAND_COST * stage.commandsRevealed;
    const wp = wrongPenalty(stage.wrongAttempts);
    penalties = hp + cp + wp;
    hints.textContent = TP().meterHints(hp);
    commands.textContent = TP().meterCommands(cp);
    wrong.textContent = TP().meterWrong(wp, wp >= SCORING.WRONG_CAP);
    hints.classList.toggle("is-minus", hp > 0);
    commands.classList.toggle("is-minus", cp > 0);
    wrong.classList.toggle("is-minus", wp > 0);
    // Penalties show only once they cost something; all of them are in the status line's "Costs so far" (#216).
    hints.hidden = hp === 0;
    commands.hidden = cp === 0;
    wrong.hidden = wp === 0;
    const cleanOpen = isCleanSoFar(stage);
    clean.textContent = cleanOpen ? TP().meterClean(SCORING.CLEAN_BONUS) : TP().meterCleanLost(SCORING.CLEAN_BONUS);
    clean.classList.toggle("is-lost", !cleanOpen);
    tick();
  };
  const el = h(
    "div",
    { class: "stage-meter", role: "group", "aria-label": TG().meterLabel },
    upTo,
    h(
      "span",
      { class: "meter-item meter-time" },
      h("span", { "aria-hidden": "true" }, "⏱ "),
      timeText,
      " ",
      timeSub,
      h("span", { class: "meter-track", "aria-hidden": "true" }, timeFill),
    ),
    clean,
    first,
    hints,
    commands,
    wrong,
  );
  refresh(stage);
  return { el, tick, refresh };
}

/** What the tab modules (setup, hints, dock, debrief) need from the case page that draws them. */
export type CaseCtx = {
  readonly c: Case;
  readonly ws: Workspace;
  /** Redraws the page with new progress: the stage to show on the Question tab and where focus goes. */
  readonly update: (next: ProgressView, view?: StageKey, focus?: FocusTarget | null) => void;
  /** The stage the Question tab shows. */
  readonly viewing: () => StageKey;
  /** The stage just solved, for "✓ Stage 1 solved +143" in the dock. */
  readonly justSolved: () => { readonly index: number; readonly points: number } | null;
  /** A correct answer from the Question tab's form or the dock. */
  readonly solvedFrom: (where: "question" | "dock", index: number, id: QuestionId, next: ProgressView) => void;
  /** The stepper's action: a stage on the Question tab, or the debrief. */
  readonly goToStep: (key: StepKey) => void;
  /** Registers teardown with the next redraw (an answer form's ticker and observers). */
  readonly cleanup: (stop: () => void) => void;
  /** Shows or hides the dock for the current tab and mode. */
  readonly syncDock: () => void;
};
