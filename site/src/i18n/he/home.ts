// Hebrew for strings-home.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { HomeStrings } from "../strings-home";
import { formatNumber as num } from "../i18n";
import { plural, type PluralForms } from "../../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("he", n, forms, shown);

// Strings for the home dashboard (views/home.ts): the "Continue" and "Today's case" cards and the cases table.
// Case titles, file paths and user names are never concatenated in here: the view puts them in their own <bdi>.

export const he: HomeStrings = {
  pageHeading: "בית",
  casesHeading: "תיקים",
  casesPageTitle: "תיקים · IncidentLab",
  casesIntro: "כל התיקים שפורסמו: חיפוש, סינון ומיון.",
  browseAll: "לכל התיקים",
  introLabel: "על IncidentLab",

  continueTitle: "להמשיך",
  inProgress: "בתהליך",
  recent: "ביקרתם לאחרונה",
  recentNone: "עדיין אין כאן כלום. תיקים, ארגזי כלים וקבצים שפתחתם בסייר יופיעו כאן.",
  upNext: "הבא בתור",
  upNextKind: "טרם התחלתם",
  placeToolbox: "ארגז הכלים",
  placeExplorer: "סייר הראיות",
  placeCase: "תיק",
  stageCount: (done: number, total: number): string => `${num(done)}/${num(total)}`,
  stagesDone: (done: number, total: number): string => `${num(done)} מתוך ${num(total)} שלבים הושלמו`,
  howTitle: "איך זה עובד",

  todayTitle: "התיק של היום",
  todayNone: "לא נקבע תיק להיום. בחרו כל תיק מהרשימה.",
  todayError: "לא הצלחנו לטעון את התיק של היום.",
  casesError: "לא הצלחנו לטעון את התיקים.",
  start: "להתחיל",
  resume: "להמשיך",

  casesTitle: "תיקים",
  search: "חיפוש תיקים",
  searchPlaceholder: "חיפוש…",
  filter: "סינון",
  filterTitle: "סינון התיקים",
  filterCount: (n: number): string => `(${num(n)})`,
  filterActive: (n: number): string => pl(n, { one: `מסנן אחד פעיל`, two: `שני מסננים פעילים`, other: `# מסננים פעילים` }),
  sort: "מיון",
  sortDefault: "מומלץ",
  sortTitle: "שם, א עד ת",
  sortEasy: "הקלים קודם",
  sortHard: "הקשים קודם",
  sortShort: "הקצרים קודם",
  sortScore: "הניקוד הגבוה קודם",
  colCase: "תיק",
  colDifficulty: "רמת קושי",
  colMinutes: "זמן משוער",
  colStages: "שלבים",
  colStatus: "מצב",
  colScore: "ניקוד",
  colTags: "נושאים",
  loadingCases: "טוענים את התיקים…",
  retry: "לנסות שוב",
  noData: "אין נתונים",
  statsError: "לא הצלחנו לטעון את ההתקדמות שלכם. ייתכן שחסרים מצבים וניקוד.",
  shown: (n: number, total: number): string => `${num(n)} מתוך ${num(total)} תיקים`,
};
