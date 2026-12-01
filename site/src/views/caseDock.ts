// The answer dock (#281): "Stage n · goal [answer] ⓘ [Check]" in the case head on the Evidence, Commands and Hints
// tabs, through the same answer form (drafts, format check, cooldown) as the Question tab. The stage line opens the
// prompt. A solve moves on in place: "✓ Stage 1 solved +143 · Stage 2 …", on the same tab. Phones hide it; the
// pinned answer bar takes its place (CSS).
import { QUESTION_ORDER, type ProgressView } from "../../shared/contract";
import { h, setChildren } from "../lib/dom";
import { contentText } from "../lib/bidi";
import { answerForm } from "./answerForm";
import { isCleanSoFar } from "./toolbox";
import { boughtTip, tipOffer } from "./explorerTip";
import { T } from "../i18n/strings-player";
import { TW } from "../i18n/strings-case";
import { activeStage, inlineMd, prose, questionFor, readPref, stageProgress, writePref, type CaseCtx } from "./caseParts";

/** The stage line is open (the prompt shows): remembered per device. */
let dockOpen = readPref("dockOpen") === "1";

export function drawDock(ctx: CaseCtx, p: ProgressView): void {
  const { c, ws, update } = ctx;
  const justSolved = ctx.justSolved();
  const id = activeStage(p);
  const solvedNote = justSolved !== null ? h("p", { class: "dock-solved" }, h("span", { "aria-hidden": "true" }, "✓ "), TW().dockSolved(justSolved.index, justSolved.points)) : null;
  if (id === null) {
    const done = p.setupDoneAt !== null;
    const action = h(
      "button",
      {
        type: "button",
        class: `btn btn-sm ${done ? "btn-primary" : ""} dock-next`,
        onclick: () => {
          if (done) return ws.show("debrief", { focusTab: true });
          ctx.goToStep("setup");
        },
      },
      done ? TW().dockToDebrief : TW().dockToSetup,
    );
    setChildren(ws.dock, h("section", { class: "dock", "aria-label": TW().dockLabel }, h("div", { class: "dock-line" }, solvedNote, h("p", { class: "dock-note" }, done ? TW().dockDone : TW().dockNotStarted), action)));
    ctx.syncDock();
    return;
  }
  const q = questionFor(c, id);
  const s = stageProgress(p, id);
  if (q === undefined || s === undefined) return;
  const index = QUESTION_ORDER.indexOf(id) + 1;
  const af = answerForm({
    caseId: c.id,
    questionId: id,
    question: q,
    stage: s,
    index,
    cleanOpen: isCleanSoFar(s),
    variant: "dock",
    // Phones hide the dock: when the Question tab isn't showing this stage's form, the dock's bar is the way in.
    withBar: ws.bar.firstElementChild === null,
    onSolved: (next) => ctx.solvedFrom("dock", index, id, next),
    onServerProgress: (server) => update(server, undefined, { kind: "dock" }),
  });
  ctx.cleanup(af.dispose);
  if (af.bar !== null) setChildren(ws.bar, af.bar.el);
  // The stage line is a disclosure (APG): one line until opened, then the prompt, what to look for and the tip.
  const promptId = "dock-prompt";
  const text = boughtTip(p, id);
  const tip = text !== null
    ? prose("prose", text)
    : tipOffer({ caseId: c.id, id, q, progress: p, onProgress: (next) => update(next, undefined, { kind: "dock" }) });
  const more = h(
    "div",
    { class: "dock-prompt", id: promptId, hidden: !dockOpen },
    prose("prose", q.prompt),
    q.stage && q.stage.lookFor.length > 0 ? h("ul", { class: "dock-look" }, q.stage.lookFor.map((l) => inlineMd("li", l))) : null,
    tip !== null ? h("div", { class: "tip" }, h("h3", {}, T().inExplorer), tip) : null,
  );
  const toggle = h(
    "button",
    { type: "button", class: "dock-toggle", "aria-expanded": String(dockOpen), "aria-controls": promptId },
    h("span", { class: "dock-chev", "aria-hidden": "true" }),
    h("span", { class: "dock-stage" }, TW().dockStage(index)),
    h("span", { class: "dock-sep", "aria-hidden": "true" }, " · "),
    contentText("span", { class: "dock-goal", title: q.stage?.goal ?? q.title }, q.stage?.goal ?? q.title),
    h("span", { class: "visually-hidden" }, ` (${TW().dockPromptMore})`),
  );
  toggle.addEventListener("click", () => {
    dockOpen = !dockOpen;
    writePref("dockOpen", dockOpen ? "1" : "0");
    more.hidden = !dockOpen;
    toggle.setAttribute("aria-expanded", String(dockOpen));
  });
  setChildren(ws.dock, h("section", { class: "dock", "aria-label": TW().dockLabel }, h("div", { class: "dock-line" }, solvedNote, toggle, af.form), more));
  ctx.syncDock();
}
