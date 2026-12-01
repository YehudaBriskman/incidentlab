// Hebrew for strings-review.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { ReviewStrings } from "../strings-review";
import { formatNumber as num } from "../i18n";
import { plural, type PluralForms } from "../../lib/plural";

const CLASSES_HE: PluralForms = { one: "כיתה אחת", two: "שתי כיתות", other: "# כיתות" };

// Strings for private cases and the owner's review (#184): the visibility column, "Submit for review" and class
// assignment on #/author, and the owner's queue on #/admin/reviews. Case ids and titles are always parameters;
// views wrap them in <bdi>.

type Review = "none" | "submitted" | "approved" | "rejected";

export const he: ReviewStrings = {
  colVisibility: "נראוּת",
  visibility: (v: "public" | "private") => (v === "public" ? "ציבורי" : "פרטי"),
  review: (r: Review) => ({ none: "", submitted: "ממתין לבדיקה", approved: "אושר", rejected: "נדרשים שינויים" })[r],
  pendingVersion: (version: number) => `v${num(version)} ממתינה לבדיקה`,
  ownerNote: "הערת הבעלים:",
  classCount: (n: number) => plural("he", n, CLASSES_HE),
  privateLead: "התיקים שלכם מתחילים כפרטיים: אתם והכיתות שתשייכו יכולים לשחק בהם. הם הופכים לציבוריים אחרי בדיקה של בעלי האתר.",
  reviewQueueLink: "תור הבדיקה",

  menuSubmit: "שליחה לבדיקה",
  menuClasses: "כיתות…",
  submitTitle: (id: string) => `לשלוח את ${id} לבדיקה?`,
  submitBody: "בעלי האתר בודקים את התיק. אחרי אישור הוא ציבורי: כולם יכולים לראות ולשחק בו.",
  submitted: (id: string) => `${id} ממתין לבדיקה.`,
  livePrivately: (id: string, version: number) => `${id} v${num(version)} זמין לכם ולכיתות ששייכתם.`,
  pendingReview: (id: string, version: number) => `${id} v${num(version)} ממתינה לבדיקה. הגרסה הציבורית נשארת עד האישור.`,

  classesTitle: (id: string) => `כיתות שיכולות לשחק ב-${id}`,
  classesHelp: "חברים פעילים בכיתות האלה יכולים לשחק בתיק כל עוד הוא פרטי.",
  classesAddLabel: "להוסיף אותו גם לרשימת התיקים של כל כיתה (עמוד הכיתה והלוח שלה)",
  classesAddHelp: "רק לגרסה שפורסמה. בלי זה, מנהל כיתה מוסיף אותו בניהול › תיקים.",
  classesListed: (n: number) => (n === 0 ? "" : ` נוסף לרשימת התיקים של ${plural("he", n, CLASSES_HE)}.`),
  classesEmpty: "אתם עוד לא מנהלים אף כיתה פעילה. צרו כיתה קודם.",
  classesLoading: "טוענים את הכיתות שלכם…",
  classesLegend: "הכיתות שלכם",
  save: "שמירה",
  saving: "שומרים…",
  cancel: "ביטול",
  classesSaved: (id: string, n: number) => `${id}: ${plural("he", n, { one: "כיתה אחת שויכה", two: "שתי כיתות שויכו", other: "# כיתות שויכו" })}.`,

  reviewsTitle: "תור הבדיקה",
  reviewsLead: "תיקים של כותבים שממתינים לבדיקה שלכם. אישור הופך את הגרסה לציבורית; דחייה שולחת לכותב את ההערה שלכם.",
  reviewsEmpty: "אין כרגע תיקים שממתינים לבדיקה.",
  reviewsLoading: "טוענים את התור…",
  reviewsFailed: "לא הצלחנו לטעון את התור.",
  retry: "לנסות שוב",
  notAdmin: "רק בעלי האתר בודקים תיקים.",
  backToAuthoring: "חזרה לקונסולה",
  colCase: "תיק",
  colAuthor: "כותב",
  colVersion: "גרסה",
  colSubmitted: "נשלח",
  colActions: "פעולות",
  replacesPublic: (version: number) => `מחליפה את v${num(version)} הציבורית`,
  privateNow: "פרטי כרגע",
  answersChanged: "מפתח התשובות השתנה",
  unknownAuthor: "חשבון שנמחק",
  openCase: "פתיחת התיק",
  approve: "אישור…",
  reject: "דחייה…",
  actionsFor: (id: string) => `פעולות בדיקה עבור ${id}`,
  approveTitle: (id: string, version: number) => `להפוך את ${id} v${num(version)} לציבורי?`,
  approveBody: "אחרי האישור כולם יכולים לראות ולשחק בגרסה הזו.",
  approveConfirm: "אישור ופרסום",
  rejectTitle: (id: string) => `לדחות את ${id}?`,
  rejectBody: "התיק נשאר כמו שהוא. הכותב רואה את ההערה ויכול לשלוח שוב.",
  rejectConfirm: "דחייה",
  noteLabel: "הערה לכותב",
  noteOptional: "לא חובה. הכותב רואה אותה ליד התיק.",
  noteRequired: "חובה: כתבו לכותב מה לשנות.",
  approved: (id: string) => `${id} ציבורי עכשיו.`,
  rejected: (id: string) => `${id} הוחזר לכותב.`,
  driftTitle: "התשובות השתנו",
  driftBody: "לשחקנים כבר יש התקדמות בתיק. אישור יחשב את הניקוד שלהם מול מפתח התשובות החדש.",
  driftConfirm: "לאשר בכל זאת",
};
