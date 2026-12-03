// The stage's "In the Explorer" tip. It spells out the file and the filters, so it is paid content: a button
// buys it on the active stage (EXPLORER_TIP_COST) and the text arrives in `progress.unlocked.tips`.
import { QUESTION_ORDER, SCORING, type ProgressView, type QuestionId } from "../../shared/contract";
import type { Question } from "../../shared/case";
import { announce, h, type Child } from "../lib/dom";
import { revealTip } from "../lib/api";
import { confirm } from "../lib/overlay";
import { playErrorText, recoverFromWrite } from "../lib/errors";
import { handleAuthLoss } from "../lib/auth-loss";
import { isCleanSoFar } from "./toolbox";
import { tipCostOf } from "../lib/stage-costs";
import { stageProgress } from "./caseParts";
import { TP } from "../i18n/strings-play";

export type TipInput = {
  readonly caseId: string;
  readonly id: QuestionId;
  readonly q: Question;
  readonly progress: ProgressView;
  readonly onProgress: (next: ProgressView) => void;
};

/** The bought tip's text, or null while it is not bought. */
export const boughtTip = (progress: ProgressView, id: QuestionId): string | null => progress.unlocked.tips[id] ?? null;

/** The button that buys the tip, or null when this stage has none to buy now. */
export function tipOffer({ caseId, id, q, progress, onProgress }: TipInput): Child {
  const stage = stageProgress(progress, id);
  if (q.stage?.hasExplorerTip !== true || boughtTip(progress, id) !== null || stage?.status !== "active") return null;
  const errorEl = h("p", { class: "form-error", role: "alert" });
  const cost = tipCostOf(q.stage); // per stage (audit D-04)
  const button = h("button", { type: "button", class: "btn btn-sm btn-reveal q-tip-buy" }, TP().tipBuy(cost));
  button.addEventListener("click", () => {
    errorEl.textContent = "";
    const charged: { progress: ProgressView | null } = { progress: null };
    confirm({
      title: TP().tipTitle,
      body: TP().cmdPrompt(cost, QUESTION_ORDER.indexOf(id) + 1, SCORING.CLEAN_BONUS, isCleanSoFar(stage)),
      confirmLabel: TP().cmdConfirm(cost),
      run: async () => {
        charged.progress = await revealTip(caseId, id);
      },
    })
      .then((ok) => {
        const next = charged.progress;
        if (!ok || next === null) return;
        onProgress(next);
        announce(TP().tipShownAnnounce);
      })
      .catch((err: unknown) => {
        if (handleAuthLoss(err)) return;
        const server = recoverFromWrite(err);
        if (server !== null) return onProgress(server);
        errorEl.textContent = playErrorText(err);
      });
  });
  return [button, errorEl];
}
