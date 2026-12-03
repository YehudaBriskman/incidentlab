// Hebrew for strings-pages.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { PagesStrings } from "../strings-pages";

// The static About and Privacy pages (#225): #/about and #/privacy (views/pages.ts). Every statement on the Privacy
// page describes what the server and the client actually do; change it together with the code it describes:
// - account record: username, scrypt password hash, recovery-code hash (server/domain/types.ts AccountRecordSchema)
// - guests deleted after 30 days idle (GUEST_IDLE_DAYS, server/services/AccountHygieneService.ts)
// - rate limits keyed by a SHA-256 of the network address, swept within a day (RateLimiter, RATE_LIMIT_STALE_MS)
// - deletes are soft for 7 days (TrashService); the global board is opt-in (showOnGlobalBoard defaults to false).


export const he: PagesStrings = {
  aboutTitle: "אודות IncidentLab",
  aboutLead:
    "IncidentLab הוא אתר אימון חינמי לחקירת תקלות. כל תיק הוא תקלה בחברה בדיונית, עם ראיות מציאותיות: לוגים, מטריקות, צ'אט והיסטוריית git. חוקרים אותו מההתחלה ועד הסוף, שאלה אחר שאלה, עד שמזהים את שורש הבעיה.",
  howTitle: "איך עובד תיק",
  whoTitle: "למי זה מתאים",
  whoBody:
    "למהנדסים שרוצים להתאמן בקריאת ראיות מפרודקשן, ולמדריכים שמעבירים כיתות וערבי אירוע. לכל כיתה יש טבלת מובילים, לוח זמנים ואירועים משלה.",
  costTitle: "כמה זה עולה",
  costBody:
    "כלום. אין פרסומות ואין מסלול בתשלום, ולא צריך כתובת אימייל: אפשר לשחק כאורחים, או לפתוח חשבון עם שם משתמש וסיסמה.",
  aboutMore: "איך הנתונים שלכם נשמרים מוסבר בדף הפרטיות.",
  browseCases: "לכל התיקים",

  privacyTitle: "פרטיות",
  privacyLead: "מה IncidentLab שומר עליכם, מה לא, ולכמה זמן.",

  a11yUpdated: "תאריך עדכון אחרון: 26 בנובמבר 2026",
  a11yScopeTitle: "היקף ומחויבות",
  a11yScopeBody:
    "ההצהרה חלה על אתר IncidentLab ואפליקציית הווב שלו: דף הבית, ההרשמה וההתחברות, משחק התרחישים, הסייר (Explorer), הסטטיסטיקות, טבלת המובילים ולוח המדריך. אנו מחויבים לאפשר לכל משתמש, כולל משתמשים עם מוגבלות, ללמוד ולתרגל באתר.",
  a11yStandardTitle: "תקן ורמת התאמה",
  a11yStandardTarget: "היעד: WCAG 2.2 ברמה AA, ותקן ישראלי 5568 ברמה AA.",
  a11yStatus: "מצב ההתאמה: האתר תואם באופן חלקי.",
  a11yStatusNote: "חלקים מהתוכן עדיין אינם עומדים בתקן במלואו, כמפורט למטה.",
  a11yDoneTitle: "מה כבר נעשה",
  a11yDone1: "תפעול מלא במקלדת, עם טבעת מיקוד גלויה וללא מלכודות מיקוד.",
  a11yDone2: "ניהול מיקוד במעבר בין מסכים, בדיאלוגים ובשגיאות טפסים.",
  a11yDone3: "צבעי הממשק מוגדרים כטוקנים שניגודיות הצבע שלהם נבדקה (WCAG 2 ו-APCA) בערכות בהירה, כהה וניגודיות גבוהה.",
  a11yDone4: "תמיכה מלאה בעברית ובכיווניות מימין לשמאל.",
  a11yDone5: "כיבוד ההגדרה „הפחתת תנועה” של מערכת ההפעלה.",
  a11yDone6: "תמיכה במצב צבעים כפויים (ניגודיות גבוהה של Windows).",
  a11yDone7: "אזורי הכרזה חיים (live regions) להודעות סטטוס עבור קוראי מסך.",
  a11yGapsTitle: "מגבלות ידועות",
  a11yGap1: "טרם בוצעה בדיקה מלאה עם קוראי מסך (NVDA, VoiceOver) ובהגדלה ל-200%. החלופה: דווחו לנו על כל חסם ונטפל בו.",
  a11yGap2: "חלונית הלוגים בסייר (Explorer) תמיד כהה, גם בערכה הבהירה.",
  a11yEvalTitle: "אופן הבדיקה",
  a11yEvalBody:
    "הערכה עצמית: בדיקות אוטומטיות וידניות של מקלדת, מיקוד, ניגודיות, כיווניות, תנועה וצבעים כפויים. בדיקות אוטומטיות אינן מוכיחות התאמה מלאה.",
  a11yContactTitle: "יצירת קשר בנושא נגישות",
  a11yContactBody: "נתקלתם בחסם נגישות? פנו למדריך/ת הקורס.",
  a11yContactEmail: "דוא״ל לפניות נגישות:",
  a11yReply: "נשיב תוך 2 ימי עבודה, ונתקן או נציע חלופה תוך 60 יום מקבלת הפנייה.",
  a11yEscalate: "אם לא קיבלתם מענה, ניתן לפנות לנציבות שוויון זכויות לאנשים עם מוגבלות במשרד המשפטים.",
};
