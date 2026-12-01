// Hebrew for strings-stats.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { StatsStrings } from "../strings-stats";
import { formatNumber as num } from "../i18n";
import { plural, type PluralForms } from "../../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("he", n, forms, shown);

// Strings for the slimmed My stats page (#240): its four groups, the zero state, achievement progress and the
// history list. Case titles and achievement names are never concatenated in here: the view puts them in <bdi>.

export const he: StatsStrings = {
  summaryTitle: "סיכום",
  progressTitle: "התקדמות לפי תיק",
  historyTitle: "היסטוריה",
  historyNote: "התיקים שסיימתם וההישגים האחרונים שלכם.",
  histCompleted: "תיק הושלם",
  histEarned: "הישג חדש",
  zeroEyebrow: "מתחילים כאן",
  zeroTitle: "הנתונים שלכם מתחילים בשלב הראשון",
  zeroBody: "פתרו שלב כדי לראות כאן ניקוד, דיוק, רצף יומי והישגים.",
  zeroPlay: "לשחק בתיק הפתיחה",
  zeroBrowse: "לכל התיקים",
  firstBloods: (n: number): string => pl(n, { one: `דם ראשון אחד`, two: `פעמיים דם ראשון`, other: `# פעמים דם ראשון` }),
  stagesSolved: (n: number): string => pl(n, { one: `שלב אחד נפתר`, two: `שני שלבים נפתרו`, other: `# שלבים נפתרו` }),
  streakBest: (n: number): string => `שיא ${num(n)} · שלב שנפתר בכל יום`,
  achStages: (have: number, need: number): string => `${num(have)} מתוך ${num(need)} שלבים`,
  achProgress: "התקדמות",
};
