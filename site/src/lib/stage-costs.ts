// What a stage's bought help costs, the way the server's scoreStage bills it (server/services/scoring.ts): the
// hint costs paid so far plus the Explorer tip, both on the breakdown's hints line. Pure (no DOM), so node:test
// covers it; the stage meter and "Costs so far" both use it, so neither promises points the server won't give.
import { QUESTION_ORDER, SCORING } from "../../shared/contract.ts";
import type { QuestionId, StageProgress } from "../../shared/contract.ts";

type Help = Pick<StageProgress, "hintsRevealed" | "tipRevealed">;

/** The hints line of a stage: its paid hint costs plus the Explorer tip when bought. */
export function stageHelpPenalty(hintCosts: readonly number[], stage: Help): number {
  const hints = hintCosts.slice(0, stage.hintsRevealed).reduce((sum, cost) => sum + cost, 0);
  return hints + (stage.tipRevealed ? SCORING.EXPLORER_TIP_COST : 0);
}

/** Explorer tips bought across the case, and the points they cost. */
export function tipsBought(player: { readonly stages: Readonly<Partial<Record<QuestionId, Pick<StageProgress, "tipRevealed">>>> }): { count: number; points: number } {
  const count = QUESTION_ORDER.filter((id) => player.stages[id]?.tipRevealed === true).length;
  return { count, points: count * SCORING.EXPLORER_TIP_COST };
}
