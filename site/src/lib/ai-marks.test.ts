import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_POLICY_SHORT } from "../../shared/ai-policy.ts";
import type { ScoreBreakdown } from "../../shared/contract.ts";
import { isVeryFast, veryFastFloor, withCopyNote } from "./ai-marks.ts";

test("the copy note follows a blank line, names the policy URL, and is added once", () => {
  const out = withCopyNote("What time did the deploy start?  \n", "en", "https://example.test");
  assert.equal(out, `What time did the deploy start?\n\n${AI_POLICY_SHORT.en} https://example.test/llms.txt`);
  assert.equal(withCopyNote(out, "en", "https://example.test"), out, "copying the copied text again adds nothing");
  assert.ok(withCopyNote("שאלה", "he", "https://example.test").endsWith(`${AI_POLICY_SHORT.he} https://example.test/llms.txt`));
});

const bd = (solveSeconds: number, targetSeconds: number): ScoreBreakdown =>
  ({ base: 100, hints: 0, commands: 0, wrong: 0, time: 0, clean: 0, firstBlood: 0, total: 100, solveSeconds, targetSeconds }) as ScoreBreakdown;

test("very fast: under 15% of the target, never a floor under a minute, never without a breakdown", () => {
  assert.equal(veryFastFloor(1200), 180, "20 min target: 3 min");
  assert.equal(veryFastFloor(240), 60, "4 min target: the 1 min floor");
  assert.equal(isVeryFast(bd(179, 1200)), true);
  assert.equal(isVeryFast(bd(180, 1200)), false);
  assert.equal(isVeryFast(bd(59, 240)), true);
  assert.equal(isVeryFast(bd(61, 240)), false);
  assert.equal(isVeryFast(null), false);
  assert.equal(isVeryFast(undefined), false);
});
