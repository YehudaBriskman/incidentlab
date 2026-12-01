// Hebrew for strings-present.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { PresentStrings } from "../strings-present";
import { formatNumber as num } from "../i18n";
import { plural, type PluralForms } from "../../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("he", n, forms, shown);

// The instructor's case preview (#/case/<id> as admin) and presentation mode (#/case/<id>/present).
// Case titles are never concatenated in here: the views put them in their own <bdi>.

export const he: PresentStrings = {
  eyebrow: "תצוגת מדריך",
  previewNote: "מה שהמשתתפים רואים לפני שהם מתחילים. התשובות וסיכום התיק נשארים חתומים כאן.",
  present: "הצגה לכיתה",
  liveBoard: "טבלת מובילים חיה",
  liveBoardTip: "הדירוג בתיק הזה במצב מקרן, מתעדכן כל 10 שניות",
  backToPreview: "חזרה לתצוגת התיק",
  openExplorer: "סייר הראיות",
  stagesCount: (n: number): string => pl(n, { one: `שלב אחד`, two: `שני שלבים`, other: `# שלבים` }),
  story: "הסיפור",
  inspired: "בהשראת",
  evidence: "הראיות",
  evidenceCount: (n: number): string => pl(n, { one: `קובץ אחד`, two: `שני קבצים`, other: `# קבצים` }),
  stages: "השלבים",
  stageN: (n: number): string => `שלב ${num(n)}`,
  goSlideTitle: "תורכם",
  goSlideBody: "פתחו את התיק, הורידו את הראיות ופתרו את השלבים לפי הסדר. הטבלה החיה מראה מי מוביל.",
  slideOf: (i: number, n: number): string => `${num(i)} מתוך ${num(n)}`,
  prev: "הקודם",
  next: "הבא",
  slides: "מצגת",
  keysHint: "← → שקפים · ↑ ↓ גלילה · Esc ליציאה",
};
