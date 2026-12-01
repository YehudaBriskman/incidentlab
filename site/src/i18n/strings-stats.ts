import { defineStrings, formatNumber as num } from "./i18n";
import { TC } from "./strings-challenges";
import { plural, type PluralForms } from "../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("en", n, forms, shown);

// Strings for the slimmed My stats page (#240): its four groups, the zero state, achievement progress and the
// history list. Case titles and achievement names are never concatenated in here: the view puts them in <bdi>.

const en = {
  summaryTitle: "Summary",
  progressTitle: "Progress per case",
  historyTitle: "History",
  historyNote: "Your latest finished cases and achievements.",
  histCompleted: "Case finished",
  histEarned: "Achievement earned",
  zeroEyebrow: "Start here",
  zeroTitle: "Your stats start with your first stage",
  zeroBody: "Solve a stage to see your score, accuracy, daily streak and achievements here.",
  zeroPlay: "Play the start-here case",
  zeroBrowse: "Browse the cases",
  firstBloods: (n: number): string => pl(n, { one: `# first blood`, other: `# first bloods` }),
  stagesSolved: (n: number): string => pl(n, { one: `# stage solved`, other: `# stages solved` }),
  streakBest: (n: number): string => `best ${num(n)} · a stage solved each day`,
  achStages: (have: number, need: number): string => `${num(have)} of ${num(need)} stages`,
  achProgress: "Progress",
};
export type StatsStrings = typeof en;
export const TS = defineStrings("stats", en);

/** "2 of 3 days", "1 of 7 cases", "3 of 5 stages": progress toward a counted achievement in its own unit. */
export function achievementCountText(id: string, have: number, need: number): string {
  if (id === "all-cases") return TC().nextCases(have, need);
  if (id === "no-hints-5") return TS().achStages(have, need);
  return TC().nextDays(have, need);
}
