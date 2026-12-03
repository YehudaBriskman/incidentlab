// Hebrew for strings-event-run.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { EventRunStrings } from "../strings-event-run";


// Event runs (#253): the case page's choice between a class event run and the player's own run, and the status
// line's "Event run · <class>". Class names are never concatenated in here: the view puts them in their own <bdi>.

export const he: EventRunStrings = {
  choiceLabel: "ריצת אירוע של הכיתה",
  choiceTitle: "אירוע כיתה פעיל עכשיו בתיק הזה",
  choiceBody:
    "ריצת אירוע מתחילה את התיק מחדש. הנקודות שלה נספרות רק בלוח של הכיתה, לא בלוח הכללי ולא בסטטיסטיקה שלי. מרגע שפתחת אותה, היא תופסת בלוח של הכיתה את מקום הריצה שלך לאירוע של הערב, כולל שלבים שכבר פתרת הערב. רמזים, הדרכות, פקודות ותשובות שתחשוף בה נספרים גם בריצה שלך.",
  choiceDone:
    "סיימת את התיק הזה בריצה שלך. בלוח של הכיתה נספרים רק פתרונות מזמן האירוע של הערב. מרגע שפתחת את ריצת האירוע, היא תופסת בלוח של הכיתה את מקום הריצה שלך להערב; הריצה שלך עצמה נשארת כמו שהיא.",
  choiceMore: "איך ריצת האירוע נספרת",
  choiceClass: "כיתה:",
  playEvent: "שחק את ריצת האירוע של",
  playEventNote: "(נספרת רק בלוח של הכיתה)",
  continueOwn: "המשך בריצה שלך",
  runChip: "ריצת אירוע",
  runSr: "אתה משחק את ריצת האירוע של",
  switchOwn: "החלף",
  switchOwnLong: "חזור לריצה שלך",
  switchEvent: "שחק את ריצת האירוע",
  runClosed: "ריצת האירוע הזו לא פתוחה עכשיו (האירוע נגמר, או שאתה כבר לא בכיתה). חזרת לריצה שלך.",
  runRefused: "ריצת האירוע לא פתוחה עכשיו: האירוע נגמר או שאתה כבר לא בכיתה. חזור לריצה שלך כדי להמשיך לשחק.",
};
