// The Hints tab (F5, #281): the active stage's bought hints, the next one to buy and the answer reveal. It owns
// both paid actions; the Question tab's "Need help?" points here. Hint texts come from the server once they are
// paid for (`progress.unlocked.hints`), never from the bundle.
import { QUESTION_ORDER, SCORING, type ProgressView } from "../../shared/contract";
import { revealAnswer, revealHint } from "../lib/api";
import { recoverFromWrite } from "../lib/errors";
import { handleAuthLoss } from "../lib/auth-loss";
import { announce, h, setChildren } from "../lib/dom";
import { confirm } from "../lib/overlay";
import { contentText } from "../lib/bidi";
import { isCleanSoFar } from "./toolbox";
import { cachedAccount } from "../lib/session";
import { T } from "../i18n/strings-player";
import { TP } from "../i18n/strings-play";
import { TW } from "../i18n/strings-case";
import { activeStage, errorMessage, prose, questionFor, stageProgress, type CaseCtx } from "./caseParts";

export function drawHints(ctx: CaseCtx, p: ProgressView): void {
  const { c, ws, update } = ctx;
  const viewing = ctx.viewing();
  const pane = ws.pane("hints");
  const id = activeStage(p);
  if (id === null) {
    setChildren(pane, h("h2", { class: "visually-hidden" }, TW().paneHints), h("p", { class: "muted" }, p.setupDoneAt === null ? TW().hintsNotStarted : TW().hintsAllDone));
    return;
  }
  const q = questionFor(c, id);
  const s = stageProgress(p, id);
  if (q === undefined || s === undefined) return;
  const index = QUESTION_ORDER.indexOf(id) + 1;
  const cleanOpen = isCleanSoFar(s);
  const completionOpen = QUESTION_ORDER.every((qid) => p.stages[qid]?.status !== "revealed");

  /* hints: the texts come from the server (paid-for content), never from the bundle */
  const hintTexts = p.unlocked.hints[id] ?? [];
  const hintList = q.hints
    .slice(0, s.hintsRevealed)
    .map((hint, i) => h("li", { class: "hint", tabindex: "-1", "data-hint": String(i) }, h("span", { class: "hint-label" }, TP().hintLabel(i + 1, hint.cost)), prose("prose", hintTexts[i] ?? "")));
  const nextHint = q.hints[s.hintsRevealed];
  const hintError = h("p", { class: "form-error", role: "alert" });
  // A hint costs more than a full command, so it gets the same confirm (Cancel focused, Escape cancels).
  const hintBtn = nextHint
    ? h("button", { type: "button", class: "btn hint-trigger" }, TP().revealHint(s.hintsRevealed + 1, q.hints.length, nextHint.cost, SCORING.CLEAN_BONUS, cleanOpen))
    : null;
  hintBtn?.addEventListener("click", () => {
    if (nextHint === undefined) return;
    hintError.textContent = "";
    const charged: { progress: ProgressView | null } = { progress: null };
    confirm({
      title: TP().hintTitle,
      body: TP().hintPrompt(s.hintsRevealed + 1, nextHint.cost, SCORING.CLEAN_BONUS, cleanOpen),
      confirmLabel: TP().cmdConfirm(nextHint.cost),
      run: async () => {
        // Names the hint this page shows as next: if another tab (or a lost reply) already bought it, the
        // server charges nothing and sends the current progress back (#202, #203).
        charged.progress = await revealHint(c.id, id, s.hintsRevealed);
      },
    })
      .then((ok) => {
        const next = charged.progress;
        if (!ok || next === null) return;
        announce(TP().hintAnnounce(s.hintsRevealed + 1, nextHint.cost));
        update(next, viewing, { kind: "hint", index: s.hintsRevealed });
      })
      .catch((err: unknown) => {
        if (handleAuthLoss(err)) return;
        const server = recoverFromWrite(err);
        // Already bought (another tab, a lost reply): show the hints, as a purchase would.
        if (server !== null) return update(server, viewing, { kind: "hint", index: s.hintsRevealed });
        hintError.textContent = errorMessage(err);
      });
  });

  const isGuest = cachedAccount()?.kind === "guest";
  const revealError = h("p", { class: "form-error", role: "alert" });
  // The confirm states the full cost; the stage re-renders once the server has charged it.
  const reveal = h("button", { type: "button", class: "btn btn-sm reveal-trigger" }, TP().revealAnswer(SCORING.COMPLETION_BONUS, completionOpen));
  reveal.addEventListener("click", () => {
    revealError.textContent = "";
    const charged: { progress: ProgressView | null } = { progress: null };
    confirm({
      title: TP().revealTitle,
      body: TP().revealPrompt(index, SCORING.COMPLETION_BONUS, completionOpen),
      confirmLabel: TP().revealConfirm,
      cancelLabel: TP().keepTrying,
      run: async () => {
        charged.progress = await revealAnswer(c.id, id);
      },
    })
      .then((ok) => {
        const next = charged.progress;
        if (!ok || next === null) return;
        announce(TP().revealedAnnounce(next.stages[id]?.revealedAnswer ?? ""));
        // The revealed answer is shown with the stage, on the Question tab.
        update(next, id, { kind: "result" });
      })
      .catch((err: unknown) => {
        if (handleAuthLoss(err)) return;
        const server = recoverFromWrite(err);
        if (server !== null) return update(server, id);
        revealError.textContent = errorMessage(err);
      });
  });

  const headId = "hints-h";
  setChildren(
    pane,
    h(
      "div",
      { class: "hints-pane" },
      h("h2", { class: "hints-h", id: headId }, TW().hintsHead(index)),
      contentText("p", { class: "hints-goal" }, q.stage?.goal ?? q.title),
      h("p", { class: "muted small" }, TW().hintsIntro),
      hintList.length > 0 ? h("ol", { class: "hint-list" }, hintList) : h("p", { class: "muted small hints-none" }, TW().hintsNoneBought),
      h("div", { class: "hint-actions" }, hintBtn ?? h("p", { class: "muted small" }, T().noMoreHints), hintError),
      h(
        "section",
        { class: "reveal-block", "aria-labelledby": "reveal-h" },
        h("h3", { id: "reveal-h" }, TW().revealHead),
        // Owner decision (C-12): guests buy hints and tips but never reveal an answer; the server refuses it too.
        isGuest ? h("p", { class: "muted small reveal-guest" }, TW().revealGuest) : [reveal, revealError],
      ),
    ),
  );
}
