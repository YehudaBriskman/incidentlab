// Hebrew for strings-landing.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import { formatNumber as num } from "../i18n";
import type { LandingStrings } from "../strings-landing";

// The landing page at #/ (#279, #331, views/landing.ts). site/index.html paints a static copy of the hero
// (heroTitle, heroLead and the calls to action), so keep those in step with it.
// Every example on the page is made up: a fictional service, not from any case (no answers here).

const ltr = (text: string): string => `⁦${text}⁩`;

export const he: LandingStrings = {
  pageTitle: "IncidentLab: תקלות אמיתיות, ראיות אמיתיות, ה-RCA שלכם",
  dashboardTitle: "בית · IncidentLab",
  crumb: "IncidentLab",
  goDashboard: "למסך הבית שלכם",

  heroTitle: "מצאו את השורה.",
  heroLead: "חקרו תקלה מציאותית מתוך הראיות: הלוגים, המטריקות, הצ'אט והיסטוריית ה-git של לילה רע אחד, שש שאלות, ושורה אחת שמסבירה הכול.",
  heroClass: "לפתוח כיתה",

  lineTitle: "אלפי שורות רגילות. אחת שלא.",
  lineLead: "כל תיק נגמר באותה דרך. איפשהו בלילה של לוגים יש שורה שמסבירה הכול. התיק הוא למצוא אותה.",
  lineCaption: (n: number, of: number): string => `שורה ${num(n)} מתוך ${num(of)}. זאת השורה.`,
  lineFigure: "לוג שגולל עד ששורה אחת מסומנת: השורה שמסבירה את התקלה.",

  howTitle: "איך עובד תיק",
  howLead: "חברה בדיונית, לילה רע אחד ותחקיר בסוף. תיק ראשון לוקח בערך חצי שעה.",
  packTitle: "חבילת הראיות",
  packBody: "לוגים, מטריקות, צ'אט והיסטוריית git. הכול נפתח בדפדפן, ויש גם קובץ zip לטרמינל שלכם.",
  packFigure: "חבילת ראיות לדוגמה: קובצי לוג, ייצוא מטריקות, תמליל צ'אט ומאגר git.",
  stagesTitle: "שש שאלות, לפי הסדר",
  stagesBody: "כל שלב שואל דבר אחד, והתשובה נבדקת בשרת. פותרים אותו, והשלב הבא נפתח.",
  stagesFigure: "שלב 2 מתוך 6, עם תשובה נכונה; שלבים 3 עד 6 עדיין סגורים.",
  figureStage: "שלב 2 מתוך 6",
  figureQuestion: "איזה שירות נשאר ראשון בלי נעילות מושבים?",
  figureAnswerLabel: "התשובה שלכם",
  figureResult: "נכון. שלב 3 פתוח.",
  helpTitle: "עזרה עולה נקודות",
  helpBody: "נתקעתם? רמזים, פקודות מוכנות וההדרכה ל-Explorer זמינים כשצריך, כל אחד בכמה נקודות.",
  helpFigure: "כמה עולה עזרה: רמזים, פקודה מוכנה, ההדרכה ל-Explorer ותשובה שגויה עולים נקודות; פתרון מהיר מזכה בבונוס.",
  ledgerTitle: "שלב 2 · נקודות",
  ledgerHint: "רמז ראשון",
  ledgerCommand: "פקודה מוכנה",
  ledgerTip: "הדרכה ל-Explorer",
  ledgerWrong: "תשובה שגויה",
  ledgerFast: "פתרון מהיר",
  ledgerNet: "השלב הזה",
  ledgerTry: "הקישו על שורה כדי להוסיף אותה",
  figureCheck: "בדיקה",
  figureWrong: "לא זה. נסו שוב.",
  tryIt: "נסו",
  pointsLost: (n) => ltr(`−${num(n)}`),
  pointsWon: (n) => ltr(`+${num(n)}`),

  toolsTitle: "קוראים את הראיות בדרך שלכם",
  toolsLead: "בדפדפן עם ה-Explorer, או בטרמינל שלכם עם ארגז הכלים. רק כלים סטנדרטיים: grep,‏ awk ו-sort, בלי להתקין כלום.",
  explorerTitle: "ה-Explorer",
  explorerBody: "כל קובצי התיק במקום אחד. מסננים לפי רמה, מחפשים בביטוי רגולרי ורואים מתי התחילו השגיאות.",
  explorerFigure: "ה-Evidence Explorer: רשימת קבצים, חיפוש של lock עם 14 התאמות, היסטוגרמה עם קפיצה ב-20:00 והשורות שהתאימו.",
  toolboxTitle: "ארגז הכלים",
  toolboxBody: (cost) => `כל שלב מציג את הפקודות שעוזרות. התחביר בחינם; פקודה מוכנה עולה ${cost} נקודות.`,
  toolboxFigure: "פקודה מארגז הכלים: הכותרת, התחביר החינמי עם מצייני מקום, והגרסה המוכנה בכמה נקודות.",
  toolboxCmdTitle: "סופרים את השגיאות בכל דקה",
  toolboxReveal: (cost) => `פקודה מוכנה · ${ltr(`−${num(cost)}`)}`,

  teachTitle: "למדריכים",
  teachLead: "מריצים תיק עם הכיתה. כולם חוקרים את אותה תקלה, כל אחד בקצב שלו או נגד השעון, ואף אחד לא צריך כתובת אימייל כדי להצטרף.",
  teachClasses: "כיתות",
  teachClassesBody: "מזמינים תלמידים בקישור או בקוד, ובוחרים את תיק היום.",
  teachEvents: "אירועים חיים",
  teachEventsBody: "קובעים אירוע עם זמן מוגבל. הטבלה ננעלת כשהזמן נגמר.",
  teachBoard: "טבלת ההקרנה",
  teachBoardBody: "טבלת מובילים לכיתה שלכם בלבד, בגודל שקוראים מקצה החדר.",
  teachCta: "לפתוח כיתה",
  boardFigure: "טבלת כיתה לדוגמה באירוע חי: חמישה שחקנים לפי נקודות, עם השלבים שפתרו והזמן שנשאר.",
  boardTitle: "טבלת הכיתה",
  boardClass: "משמרת לילה 2ב",
  boardLeft: (clock) => `נשארו ${ltr(clock)}`,
  boardStages: (n) => `${num(n)} מתוך 6`,
  boardSolve: "הדמיית פתרון",
  explorerMatches: (n) => `${num(n)} התאמות`,

  casesTitle: "התיקים",
  casesLead: "כל תיק הוא תקלה בדיונית שבנויה על דפוס כשל מהעולם האמיתי. חדשים כאן? התחילו בתיק שמסומן \"מתחילים כאן\": הוא קצר ומראה איך עובד תיק.",
  casesFailed: "רשימת התיקים לא נטענה.",
  casesRetry: "לנסות שוב",
  casesAll: "לכל התיקים",
  casesEmpty: "עוד לא פורסמו תיקים.",

  closingTitle: "מצאו את השורה.",
  closingLead: "נסו תיק אחד, בלי חשבון.",
  closingTitleIn: "ממשיכים מאיפה שעצרתם.",
  closingCreate: "פתיחת חשבון",
  footerLabel: "האתר",
};
