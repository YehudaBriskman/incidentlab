import { test } from "node:test";
import assert from "node:assert/strict";
import { SCORING } from "../../shared/contract.ts";
import { stageHelpPenalty, tipsBought } from "./stage-costs.ts";

test("a bought Explorer tip is on the hints line, as the server bills it (audit E1)", () => {
  assert.equal(stageHelpPenalty([10, 20, 40], { hintsRevealed: 0, tipRevealed: false }), 0);
  assert.equal(stageHelpPenalty([10, 20, 40], { hintsRevealed: 2, tipRevealed: false }), 30);
  assert.equal(stageHelpPenalty([10, 20, 40], { hintsRevealed: 0, tipRevealed: true }), SCORING.EXPLORER_TIP_COST);
  assert.equal(stageHelpPenalty([10, 20, 40], { hintsRevealed: 1, tipRevealed: true }), 10 + SCORING.EXPLORER_TIP_COST);
});

test("tips bought across a case are counted for Costs so far", () => {
  const stages = { q1: { tipRevealed: true }, q2: { tipRevealed: false }, q3: { tipRevealed: true } };
  assert.deepEqual(tipsBought({ stages }), { count: 2, points: 2 * SCORING.EXPLORER_TIP_COST });
  assert.deepEqual(tipsBought({ stages: {} }), { count: 0, points: 0 });
});
