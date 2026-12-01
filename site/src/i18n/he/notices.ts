// Hebrew for strings-notices.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { NoticesStrings } from "../strings-notices";
import { plural, type PluralForms } from "../../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("he", n, forms, shown);

/** First-strong isolate: an admin-typed name keeps its own direction inside a sentence of the other script. */
const iso = (s: string): string => `\u2068${s}\u2069`;

export const he: NoticesStrings = {
  more: "עוד",
  less: "פחות",
  moreLabel: "להציג את כל ההודעה",
  lessLabel: "להציג את ההודעה בשורה אחת",
  classAnnouncement: (cls: string) => `הודעה מ־${iso(cls)}`,
  guestChip: "אורח: ההתקדמות נשמרת רק בדפדפן הזה",
  guestNoteTitle: "משחק כאורח",
  notices: "התראות",
  noticesCount: (n: number) => pl(n, { one: `התראות, אחת חדשה`, two: `התראות, שתיים חדשות`, other: `התראות, # חדשות` }),
  badgeLabel: (n: number) => pl(n, { one: `התראה אחת שלא נקראה`, two: `שתי התראות שלא נקראו`, other: `# התראות שלא נקראו` }),
  noticesEmpty: "אין חדש. כשמורה, בודק או בעל האתר מחליטים משהו בשבילכם, זה יופיע כאן.",
  markAllRead: "סימון הכול כנקרא",
  marking: "מסמנים…",
  markedRead: "כל ההתראות סומנו כנקראו.",
  markFailed: "לא הצלחנו לסמן. נסו שוב.",
  unread: "חדש",
  noteLabel: "הערת הבודק",
  openClass: "לכיתה",
  openCases: "לתיקים שלכם",
  openSettings: "החלפת סיסמה",
  joinApproved: (cls: string) => `הבקשה שלכם להצטרף ל־${iso(cls)} אושרה. התיקים והאירועים שלה מופיעים בדף הבית.`,
  joinDeclined: (cls: string) => `הבקשה שלכם להצטרף ל־${iso(cls)} נדחתה.`,
  reviewApproved: (title: string) => `${iso(title)} עבר בדיקה והוא עכשיו ציבורי.`,
  reviewRejected: (title: string) => `${iso(title)} צריך תיקונים לפני שיוכל להיות ציבורי.`,
  authorGranted: "קיבלתם הרשאת כתיבה: אפשר עכשיו להעלות ולפרסם תיקים.",
  authorDeclined: "הבקשה שלכם להרשאת כתיבה נדחתה.",
  resetApproved: (cls: string | null) =>
    cls === null
      ? "איפוס הסיסמה אושר. אצל המורה שלכם יש סיסמה זמנית בשבילכם; בחרו סיסמה משלכם כשתיכנסו איתה."
      : `איפוס הסיסמה אושר. אצל המורה שלכם ב־${iso(cls)} יש סיסמה זמנית בשבילכם; בחרו סיסמה משלכם כשתיכנסו איתה.`,
  unknownNotice: "יש לכם התראה חדשה.",
  aClass: "הכיתה שלכם",
  aCase: "התיק שלכם",
  annTextEn: "טקסט באנגלית",
  annTextHe: "טקסט בעברית",
  annTextsHelp: "כשאין טקסט בשפה אחת, מוצג הטקסט של השפה השנייה.",
  annNeedsText: "כתבו את ההודעה לפחות בשפה אחת.",
  annAudience: "מי רואה אותה",
  audEveryone: "כולם, מחוברים או לא",
  audSignedIn: "שחקנים מחוברים עם חשבון",
  audGuests: "אורחים בלבד",
  audClass: "חברי כיתה אחת",
  audienceHelp: "הודעות לשחקנים מחוברים או לכיתה לא נשלחות אף פעם למבקרים.",
  annClass: "כיתה",
  annClassPick: "בחרו כיתה",
  annClassNeeded: "בחרו את הכיתה שההודעה מיועדת לה.",
  annClassesFailed: "לא הצלחנו לטעון את הכיתות.",
  annCase: "איפה להציג",
  annCaseEvery: "בכל הדפים",
  annCaseOnly: (title: string) => `רק ב־${iso(title)}`,
  annCaseHelp: "בחרו תיק כדי להציג את ההודעה רק בדפים שלו.",
};
