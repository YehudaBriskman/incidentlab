// Which stage may buy a toolbox command's full text (audit D-02). A command that a stage lists in `stage.tools` is
// sold only while that stage is active, because its output can print a later stage's answer; a command no stage lists
// is sold on any stage. The server enforces the same rule (GameService.revealCommand). Pure, so node:test covers it.
import { QUESTION_ORDER } from "../../shared/contract.ts";
import type { QuestionId } from "../../shared/contract.ts";

type StageTools = { readonly id: string; readonly stage?: { readonly tools: readonly string[] } | undefined };

/** toolbox item id -> the stages that list it, in stage order. */
export function toolStages(questions: readonly StageTools[]): ReadonlyMap<string, readonly QuestionId[]> {
  const owners = new Map<string, QuestionId[]>();
  for (const q of questions) {
    const id = QUESTION_ORDER.find((o) => o === q.id);
    if (id === undefined) continue;
    for (const tool of q.stage?.tools ?? []) owners.set(tool, [...(owners.get(tool) ?? []), id]);
  }
  return owners;
}

/** Null when the command can be bought on `active`; otherwise the stage number it opens with (the next one, else the first). */
export function commandLockedUntil(owners: readonly QuestionId[] | undefined, active: QuestionId): number | null {
  if (owners === undefined || owners.length === 0 || owners.includes(active)) return null;
  const activeIndex = QUESTION_ORDER.indexOf(active);
  const later = owners.map((q) => QUESTION_ORDER.indexOf(q)).filter((i) => i > activeIndex);
  const index = later.length > 0 ? Math.min(...later) : Math.min(...owners.map((q) => QUESTION_ORDER.indexOf(q)));
  return index + 1;
}
