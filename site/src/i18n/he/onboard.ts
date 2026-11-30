// Hebrew for strings-onboard.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { OnboardStrings } from "../strings-onboard";
import { formatNumber, locale } from "../i18n";

// Strings for onboarding and the public pages (wave 3): auth form errors, the pending / rejected / forced
// password screens, 404, the home landing, the stats KPIs and the leaderboard states.
// Values that come from users or content (names, case titles) are never concatenated in here: views put
// them in their own <bdi> next to these fragments.

/** "+835" / "−12" / "0" with the locale's separators and a true minus sign. */
const signed = (n: number): string =>
  new Intl.NumberFormat(locale(), { signDisplay: "exceptZero", maximumFractionDigits: 0 })
    .formatToParts(n)
    .map((p) => (p.type === "minusSign" ? "−" : p.value))
    .join("");

/** "0:47" style clock for short countdowns. */
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;


export const he: OnboardStrings = {
  errorSummaryTitle: "יש בעיה",
  errorTitlePrefix: "שגיאה: ",
  enterUsername: "הזינו שם משתמש.",
  enterPassword: "הזינו סיסמה.",
  enterCurrentPassword: "הזינו את הסיסמה הנוכחית.",
  enterTempPassword: "הזינו את הסיסמה הזמנית שאיתה נכנסתם.",
  // starts with the visible word "הצגה" (Label in Name, WCAG 2.5.3)
  showField: (label: string): string => `הצגה: ${label}`,
  hideField: (label: string): string => `הסתרת ${label}`,
  rateLimited: (seconds: number): string => `יותר מדי ניסיונות לשם המשתמש הזה. נסו שוב בעוד ${clock(seconds)}.`,
  rateLimitOver: "אפשר לנסות שוב עכשיו.",
  offline: "אין חיבור לשרת. בדקו את החיבור ונסו שוב.",
  signInForStats: "היכנסו כדי לראות את הסטטיסטיקות",
  skipToContent: "דילוג לתוכן",
  footerTagline: "IncidentLab · חברות בדיוניות, תקלות אמיתיות · נבנה למהנדסים שאוהבים תקלה טובה",
  countdownLong: (days: number, hours: number, minutes: number): string =>
    `${days === 1 ? "יום 1" : `${formatNumber(days)} ימים`} ${formatNumber(hours)} שע' ${formatNumber(minutes)} דק'`,

  pendingHi: "היי ",
  pendingBody: "החשבון הזה ממתין לאישור. הדף מתעדכן לבד, אפשר להשאיר אותו פתוח.",
  pendingLastChecked: (time: string): string => `בדיקה אחרונה: ${time}`,
  pendingApproved: "החשבון אושר. פותחים את התיקים…",
  pendingRejected: "החשבון הזה לא אושר.",
  rejectedLead: "החשבון ",
  rejectedTail: " לא אושר, ולכן אי אפשר להשתמש בו. אפשר לפתוח חשבון חדש.",
  createNewAccount: "פתיחת חשבון חדש",
  backToSignIn: "חזרה לכניסה",

  pwHelpForcedCarried: "הסיסמה שלכם אופסה. בחרו סיסמה חדשה שרק אתם יודעים.",
  pwChangedContinue: "הסיסמה שונתה. פותחים את התיקים…",

  notOnRunbook: "הדף הזה לא מופיע בספר הנהלים.",
  notFoundHint: "אולי הקישור ישן, או שהדף קיבל שם אחר.",
  toLeaderboard: "טבלת מובילים",

  heroTitle: "חקרו תקלות פרודקשן מציאותיות, מהראיות ועד שורש הבעיה.",
  heroSub: "חידות תקלה מעשיות למהנדסים ולכיתות: לוגים, מטריקות, צ'אט ומאגר git, שאלה אחר שאלה.",
  ctaCreate: "פתיחת חשבון",
  ctaSignIn: "כניסה",
  playNow: "לשחק עכשיו, בלי הרשמה",
  signInLink: "כניסה",
  ctaNote: "בחינם · בלי אימייל · בלי להתקין כלום",
  proofLabel: "IncidentLab במספרים",
  proofCases: (cases: number): string => (cases === 1 ? "תיק אחד" : `${formatNumber(cases)} תיקים`),
  proofLine: (players: number, stages: number): string =>
    `${players === 1 ? "חוקר/ת אחד/ת" : `${formatNumber(players)} חוקרים`} בטבלת המובילים · ${stages === 1 ? "שלב אחד נפתר" : `${formatNumber(stages)} שלבים נפתרו`}`,
  startHereTitle: "מתחילים כאן",
  startHereTutorial: "תיק הדרכה קצר שמראה איך עובד תיק.",
  startHereNote: "תיק ראשון טוב. הראיות נפתחות בדפדפן, אז אין מה להתקין.",
  startHereBtn: "להתחיל את התיק",
  learnTitle: "מה תתרגלו",
  learn1Title: "לקרוא ראיות כמו בתורנות",
  learn1Body: "לחפש ולפלח לוגים, הקלטות רשת וקונפיגורציות עם grep,‏ awk ו‑sort.",
  learn2Title: "לבנות ציר זמן",
  learn2Body: "לסדר מטריקות, צ'אט והיסטוריית git עד שהסיפור מתחבר.",
  learn3Title: "לזהות את שורש הבעיה",
  learn3Body: "לענות על שש שאלות קצרות, ואז לקרוא תחקיר של מה שקרה באמת.",

  welcome: "ברוכים השבים, ",
  resumeKicker: "להמשיך מאיפה שעצרתם",
  resume: "להמשיך:",
  stageOf: (n: number, total: number): string => `שלב ${n} מתוך ${total}`,
  allSolved: (total: number): string => `כל ${total} השלבים הושלמו`,
  reviewDebrief: "לתחקיר",
  openCase: "לפתוח את התיק",
  todayTag: "היום",

  difficulty: (d: "easy" | "medium" | "hard"): string => (d === "easy" ? "קל" : d === "medium" ? "בינוני" : "קשה"),
  minutes: (n: number): string => `~${n} דק'`,
  stages: (n: number): string => (n === 1 ? "שלב אחד" : `${n} שלבים`),

  statsSub: "איך אתם מתקדמים בכל התיקים שפורסמו.",
  kpiScore: "ניקוד כולל",
  kpiRank: "דירוג בכיתה",
  kpiCases: "תיקים שהושלמו",
  kpiStreak: "רצף יומי",
  rankOfN: (rank: number, total: number): string => `מקום ${formatNumber(rank)} מתוך ${formatNumber(total)}`,
  rankAlone: (rank: number): string => `מקום ${formatNumber(rank)}`,
  unranked: "ללא דירוג",
  unrankedSub: "פתרו שלב כדי לקבל דירוג.",
  vsMedian: (diff: number, median: number): string => `${signed(diff)} לעומת החציון בלוח הכללי (${formatNumber(median)})`,
  ofPar: (pct: number): string => `${formatNumber(pct)}% מהיעד בתיקים שהושלמו`,
  pts: (n: number): string => `${formatNumber(n)} נק'`,
  ptsUnit: "נק'",
  casesOf: (done: number, total: number): string => `${formatNumber(done)} מתוך ${formatNumber(total)}`,
  inProgress: (n: number): string => `${formatNumber(n)} בתהליך`,
  streakDays: (n: number): string => (n === 1 ? "יום אחד" : n === 2 ? "יומיים" : `${formatNumber(n)} ימים`),
  streakBest: (n: number): string => `שיא ${formatNumber(n)} · התקלה של היום, באותו יום`,
  detailTitle: "פירוט",
  stagesSolved: "שלבים שנפתרו",
  accuracy: "דיוק",
  accuracyOf: (pct: string, solved: number, tries: number): string => `${pct} (${formatNumber(solved)} מתוך ${formatNumber(tries)} ניסיונות)`,
  noData: "אין נתונים",
  perCaseRegion: "תוצאות לפי תיק (גלילה לצדדים)",

  lbFrozenTitle: (time: string): string => `הטבלה הוקפאה ב‑${time}`,
  lbFrozenTitleNoTime: "הטבלה מוקפאת",
  lbFrozenBody: "נקודות שנצברו אחרי ההקפאה מוסתרות עד שהמדריכים יפשירו את הטבלה.",
  lbSubLive: "דירוג חי. מתעדכן כל 10 שניות.",
  lbSubFrozen: "הטבלה מוקפאת. היא ממשיכה להתעדכן, אבל נקודות חדשות מוסתרות.",
  lbSubPaused: "העדכון מושהה כל עוד הלשונית מוסתרת.",
  lbEmptyLive: "עוד אין ניקוד. פתרו שלב כדי להופיע כאן.",
  lbEmptyFrozen: "לא נרשם ניקוד לפני ההקפאה.",
  lbUnrankedRow: "עוד לא בדירוג: פתרו שלב כדי להיכנס לטבלה.",
  lbCaptionOverall: "דירוג כללי",
  lbCaptionCase: (title: string): string => `דירוג עבור ${title}`,
  lbCaptionFrozen: (time: string): string => `, מוקפא ב‑${time}`,
  lbExitProjector: "יציאה ממצב מקרן (Esc)",
};
