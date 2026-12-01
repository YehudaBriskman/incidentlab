import { defineStrings, formatNumber as num } from "./i18n";
import { plural, type PluralForms } from "../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("en", n, forms, shown);

// The instructor's case preview (#/case/<id> as admin) and presentation mode (#/case/<id>/present).
// Case titles are never concatenated in here: the views put them in their own <bdi>.

const en = {
  eyebrow: "Instructor preview",
  previewNote: "What players see before they start. Answers and the debrief stay sealed here.",
  present: "Present to class",
  liveBoard: "Live leaderboard",
  liveBoardTip: "This case's standings in projector mode, refreshed every 10 seconds",
  backToPreview: "Back to case preview",
  openExplorer: "Evidence Explorer",
  stagesCount: (n: number): string => pl(n, { one: `# stage`, other: `# stages` }),
  story: "The story",
  inspired: "Inspired by",
  evidence: "The evidence",
  evidenceCount: (n: number): string => pl(n, { one: `# file`, other: `# files` }),
  stages: "The stages",
  stageN: (n: number): string => `Stage ${num(n)}`,
  goSlideTitle: "Your turn",
  goSlideBody: "Open the case, get the evidence and solve the stages in order. The live board shows who is ahead.",
  slideOf: (i: number, n: number): string => `${num(i)} of ${num(n)}`,
  prev: "Previous",
  next: "Next",
  slides: "Presentation",
  keysHint: "← → slides · ↑ ↓ scroll · Esc exits",
};
export type PresentStrings = typeof en;
export const TR = defineStrings("present", en);
