// Hebrew for strings-landing.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { LandingStrings } from "../strings-landing";

// The landing page at #/ (#279, views/landing.ts). The hero's own strings (title, sub, calls to action, trust line)
// stay in strings-onboard.ts, because site/index.html paints a static copy of the hero and keeps them in step.
// The example stage in the hero is illustrative: a made-up service, not from any case (no answers here).


export const he: LandingStrings = {
  pageTitle: "IncidentLab: תקלות אמיתיות, ראיות אמיתיות, ה-RCA שלכם",
  dashboardTitle: "בית · IncidentLab",
  crumb: "IncidentLab",
  goDashboard: "למסך הבית שלכם",
  playSecondary: "לשחק עכשיו",

  figureLabel: "שלב לדוגמה",
  figureCaption: "שלב מתוך תיק: מחפשים בראיות, ואז עונים על השאלה.",
  figureStage: "שלב 2 מתוך 6",
  figureQuestion: "איזה שירות נשאר ראשון בלי חיבורים למסד הנתונים?",
  figureAnswerLabel: "התשובה שלכם",
  figureResult: "נכון. שלב 3 פתוח.",

  howTitle: "איך זה עובד",
  how1Title: "פותחים את הראיות",
  how1Body: "לוגים, מטריקות, צ'אט והיסטוריית git מלילה רע בחברה בדיונית. הכול נפתח בדפדפן, ויש גם קובץ zip לטרמינל שלכם.",
  how2Title: "עונים על שש שאלות",
  how2Body: "כל שלב שואל דבר אחד, והתשובה נבדקת בשרת. נתקעתם? רמזים ופקודות מוכנות עולים כמה נקודות.",
  how3Title: "קוראים את התחקיר",
  how3Body: "אחרי שזיהיתם את שורש הבעיה, קוראים מה באמת קרה ורואים כמה נקודות צברתם.",

  casesTitle: "התיקים",
  casesLead: "כל תיק הוא תקלה בדיונית שבנויה על דפוס כשל מהעולם האמיתי. חדשים כאן? התחילו בתיק שמסומן \"מתחילים כאן\": הוא קצר ומראה איך עובד תיק.",
  casesLoading: "טוענים את התיקים…",
  casesFailed: "רשימת התיקים לא נטענה.",
  casesRetry: "לנסות שוב",
  casesAll: "לכל התיקים",
  casesEmpty: "עוד לא פורסמו תיקים.",

  practiceTitle: "מה תתרגלו",

  teachTitle: "למורים ולכיתות",
  teachLead: "מריצים תיק עם הכיתה. כולם חוקרים את אותה תקלה, כל אחד בקצב שלו או נגד השעון, ואף אחד לא צריך כתובת אימייל כדי להצטרף.",
  teachCta: "לפתוח כיתה",

  closingTitle: "נסו תיק אחד, בלי חשבון",
  closingTitleIn: "ממשיכים מאיפה שעצרתם",
  footerLabel: "האתר",
};
