// Pure helpers for the site's AI-assistant notes (#336), kept apart from the DOM so node:test covers them:
// the copy note's clipboard text (lib/copy-note.ts) and the class board's "very fast" mark (views/manage).
import { AI_POLICY_PATH, AI_POLICY_SHORT } from "../../shared/ai-policy.ts";
import type { ScoreBreakdown } from "../../shared/contract.ts";

/** The clipboard text: the selection, a blank line, then the note (once, however often it is copied). */
export function withCopyNote(text: string, lang: "en" | "he", origin: string): string {
  const note = `${AI_POLICY_SHORT[lang]} ${origin}${AI_POLICY_PATH}`;
  const trimmed = text.replace(/\s+$/, "");
  return trimmed.endsWith(note) ? trimmed : `${trimmed}\n\n${note}`;
}

/**
 * "Very fast": a stage solved in under 15% of its target time (the stage's `targetMinutes`, as the score breakdown
 * records it), with a floor of at least a minute. A prompt for the instructor's own judgement (a pasted answer, or a
 * player who simply knew it), never a verdict.
 */
export const VERY_FAST_SHARE = 0.15;
export const VERY_FAST_MIN_SECONDS = 60;
export const veryFastFloor = (targetSeconds: number): number => Math.max(VERY_FAST_MIN_SECONDS, Math.round(targetSeconds * VERY_FAST_SHARE));
/** Solved with a breakdown (stages scored before v2 have none, so they are never marked) and below the floor. */
export const isVeryFast = (b: ScoreBreakdown | null | undefined): b is ScoreBreakdown => b != null && b.solveSeconds < veryFastFloor(b.targetSeconds);
