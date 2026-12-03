// What a stage's bought help costs, the way the server's scoreStage bills it (server/services/scoring.ts): the
// hint costs paid so far plus the Explorer tip, both on the breakdown's hints line. Pure (no DOM), so node:test
// covers it; the stage meter and "Costs so far" both use it, so neither promises points the server won't give.
import { QUESTION_ORDER, SCORING } from "../../shared/contract.ts";
import type { QuestionId, StageProgress } from "../../shared/contract.ts";

type Help = Pick<StageProgress, "hintsRevealed" | "tipRevealed">;

/** The hints line of a stage: its paid hint costs plus the Explorer tip when bought. */
export function stageHelpPenalty(hintCosts: readonly number[], stage: Help, tipCost: number = SCORING.EXPLORER_TIP_COST): number {
  const hints = hintCosts.slice(0, stage.hintsRevealed).reduce((sum, cost) => sum + cost, 0);
  return hints + (stage.tipRevealed ? tipCost : 0);
}

/** A stage's Explorer tip cost (audit D-04): its own `tipCost` when the case sets one, else the default. */
export const tipCostOf = (stage: { readonly tipCost?: number | undefined } | undefined): number => stage?.tipCost ?? SCORING.EXPLORER_TIP_COST;

/** Explorer tips bought across the case, and the points they cost. */
export function tipsBought(
  player: { readonly stages: Readonly<Partial<Record<QuestionId, Pick<StageProgress, "tipRevealed">>>> },
  costOf: (id: QuestionId) => number = () => SCORING.EXPLORER_TIP_COST,
): { count: number; points: number } {
  const bought = QUESTION_ORDER.filter((id) => player.stages[id]?.tipRevealed === true);
  return { count: bought.length, points: bought.reduce((sum, id) => sum + costOf(id), 0) };
}
