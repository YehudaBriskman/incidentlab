// Hebrew for strings-errors.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { ErrorsStrings } from "../strings-errors";


/** Load-failure and auth-loss texts (#208, #209): the "couldn't load" card, the update reload, 401/403. */
export const he: ErrorsStrings = {
  loadFailedTitle: "לא הצלחנו לטעון את הדף",
  loadFailedOffline: "אין חיבור לרשת. ננסה שוב כשהחיבור יחזור.",
  loadFailedServer: "לשרת של IncidentLab הייתה תקלה. ההתקדמות שלכם שמורה.",
  loadFailedOther: "משהו השתבש בטעינה. ההתקדמות שלכם שמורה.",
  loadFailedCode: "חלק מהאתר לא נטען. רענון הדף בדרך כלל פותר את זה.",
  loadFailedPageTitle: "לא נטען · IncidentLab",
  reloadPage: "לרענן את הדף",
  updatedReloading: "IncidentLab עודכן, מרעננים…",
  signedOut: "התנתקתם. היכנסו שוב כדי להמשיך; התשובה שלכם נשמרה.",
  forbidden: "אי אפשר לעשות את זה עם החשבון הזה.",
  panelLoadFailed: "לא הצלחנו לטעון את הנתונים.",
  staleData: "מוצגים הנתונים האחרונים שנטענו.",
  adminLoadFailedTitle: "לא הצלחנו לטעון את המסוף",
  notFoundLine: "לא כל שורה מובילה למקום כלשהו.",
  offlineLine: "אין קליטה. הלוגים יחכו.",
  brokeTitle: "משהו נשבר בטעינת הדף",
  brokeLine: "ההתקדמות שלכם שמורה. נסו שוב, או התחילו ממסך הבית.",
  backHome: "למסך הבית",
};
