// Hebrew for strings-board.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { BoardStrings } from "../strings-board";
import { plural, type PluralForms } from "../../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("he", n, forms, shown);


// Strings for the opt-in global leaderboard (#175): the switch on #/me, the rank tile, the account menu line
// and the note on the leaderboard page. Usernames are never concatenated in here.

export const he: BoardStrings = {
  sectionTitle: "טבלת המובילים העולמית",
  switchLabel: "הציגו אותי בטבלת המובילים העולמית",
  privacyNote: "כבוי כברירת מחדל. כל עוד הוא פועל, שם המשתמש והניקוד שלכם גלויים לכולם בטבלת המובילים. אפשר לכבות אותו בכל רגע.",
  shownToast: "אתם מופיעים בטבלת המובילים העולמית.",
  hiddenToast: "אתם מוסתרים מטבלת המובילים העולמית.",
  saveFailed: "לא הצלחנו לשנות את ההגדרה. נסו שוב.",
  guestNote: "אורחים לא מופיעים בטבלת המובילים. צרו חשבון כדי להופיע בה.",
  kpiRank: "דירוג עולמי",
  notOnBoard: "לא בטבלה",
  notOnBoardSub: "הפעילו את המתג של טבלת המובילים כדי לקבל דירוג.",
  menuHidden: "מוסתר מהטבלה",
  menuShown: "מוצג בטבלה הכללית",
  lbOptInNote: "מופיעים כאן רק שחקנים שבחרו להופיע.",
  lbYouHidden: "אתם מוסתרים מהטבלה הזו.",
  lbOptInLink: "הציגו אותי בטבלה",
  lbSubQuiet: "דירוג. מתעדכן כל דקה, וכל 10 שניות בזמן אירוע חי.",
  lbIdlePaused: "העדכונים הושהו אחרי 15 דקות ללא פעילות.",
  lbResume: "המשך",
  lbPeriodLabel: "תקופה",
  lbPeriodWeek: "השבוע",
  lbPeriodMonth: "החודש",
  lbPeriodAll: "כל הזמנים",
  lbPeriodSince: (when: string): string => `נקודות שנצברו מאז ${when}.`,
  lbSearchLabel: "חיפוש שחקן",
  lbSearchCount: (n: number, total: number): string => pl(n, { one: `שחקן אחד מתוך ${total} תואם.`, two: `שני שחקנים מתוך ${total} תואמים.`, other: `# מתוך ${total} שחקנים תואמים.` }),
  lbSearchNone: "אף שחקן בטבלה הזו לא תואם את השם הזה.",
  lbSearchCapped: (shown: number): string => `מוצגים ${shown} הראשונים. הקלידו עוד מהשם כדי לצמצם.`,
  lbJumpToMe: "קפיצה אליי",
  lbBackToTop: "חזרה לראש הטבלה",
  lbNearCaption: "סביבך",
  lbNearStatus: (rank: number, total: number): string => `מוצגים השחקנים סביבכם: אתם במקום ${rank} מתוך ${total}.`,
  lbEmptyWeek: "עוד אין ניקוד השבוע. פתרו שלב כדי להופיע כאן.",
  lbEmptyMonth: "עוד אין ניקוד החודש. פתרו שלב כדי להופיע כאן.",
  lbUnrankedWeek: "עוד אין לך נקודות השבוע: פתרו שלב כדי להיכנס לטבלה הזו.",
  lbUnrankedMonth: "עוד אין לך נקודות החודש: פתרו שלב כדי להיכנס לטבלה הזו.",
  lbUnrankedClassAdmin: "מנהלי הכיתה לא מופיעים בטבלה הזו. כדי שיופיעו, הפעילו את „הצגת מנהלי הכיתה בדירוג של טבלת הכיתה” בהגדרות הכיתה.",
  lbUpdating: "מתעדכן…",
};
