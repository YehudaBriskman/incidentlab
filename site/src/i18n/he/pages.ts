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
};
