// Hebrew for strings-play.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { PlayStrings } from "../strings-play";
import { formatNumber as num } from "../i18n";
import { plural, type PluralForms } from "../../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("he", n, forms, shown);

// Case play loop (wave 3): focus and announcements, upfront costs, the answer form, the stepper,
// the toolbox filter and the shared confirm/copy controls. Costs use U+2212 (−), which keeps its
// place before the digits in RTL.
/** Signed amounts as an LTR isolate (LRI…PDI), so "+10" and "−5" keep their sign before the digits in Hebrew. */
const ltr = (text: string): string => `\u2066${text}\u2069`;

export const he: PlayStrings = {
  copy: "העתקה",
  copied: "הועתק",
  onThisPage: "בעמוד זה",
  proseTable: "טבלה",
  copyFailed: "ההעתקה נכשלה",
  copiedAnnounce: "הועתק ללוח.",

  viewing: "מוצג",
  stepNow: (n: number, total: number, name: string): string => `שלב ${n} מתוך ${total}: ${name}`,
  progressLine: (solved: number, total: number, score: string, par: string, time: string): string =>
    `${solved} מתוך ${total} שלבים · ניקוד ${score} נק' · יעד ${par} · זמן ${time}`,
  progressLineSetup: (total: number, score: string, par: string): string =>
    `0 מתוך ${total} שלבים · ניקוד ${score} נק' · יעד ${par} · השעון מתחיל בשלב 1`,

  answerBarLabel: "תשובה לשלב",
  answerBarInput: (n: number): string => `התשובה שלכם לשלב ${n}`,
  answerBarCheck: "בדיקה",
  solvedAnnounce: (pts: number): string => `נפתר. ${ltr(`+${pts}`)} נקודות.`,
  revealedAnnounce: (answer: string): string => `התשובה נחשפה: ${answer}. השלב מקבל 0.`,
  hintAnnounce: (i: number, cost: number): string => `רמז ${i} נחשף, ${ltr(`−${cost}`)} נקודות.`,
  staleWrite: "הדף לא היה מעודכן, ולכן שום דבר לא חויב ולא נספר. עכשיו מוצגת ההתקדמות העדכנית שלכם.",
  unconfirmedWrite: "השרת לא אישר את הפעולה בזמן. הדף מציג עכשיו את מה שנשמר: בדקו אותו לפני שתנסו שוב.",

  checkAnswer: "בדיקת התשובה",
  checking: "בודקים…",
  costNote: (wrong: number, cap: number, clean: number, cleanOpen: boolean): string =>
    `תשובה שגויה עולה ${wrong} נק' (עד ${ltr(`−${cap}`)} לשלב)${cleanOpen ? ` ומבטלת את בונוס הפתרון הנקי (${ltr(`+${clean}`)})` : ""}. תשובה בפורמט לא נכון לא עולה כלום.`,
  formatMismatch: (format: string): string => `זה לא תואם את הפורמט (${format}). לא ירדו נקודות; תקנו ובדקו שוב.`,
  wrongValue: (n: number, cost: number): string =>
    `הפורמט נכון, הערך לא (${ltr(`−${cost}`)} נק'). ${pl(n, { one: "תשובה שגויה אחת", two: "שתי תשובות שגויות", other: "# תשובות שגויות" })} בשלב הזה.`,
  wrongValueCapped: (n: number, cap: number): string =>
    `הפורמט נכון, הערך לא. ${pl(n, { one: "תשובה שגויה אחת", two: "שתי תשובות שגויות", other: "# תשובות שגויות" })}; הקנס מוגבל ל־${ltr(`−${cap}`)}, כך שניסיונות נוספים לא עולים עוד.`,
  phTime: "HH:MM:SS",
  phOther: "התשובה שלכם",
  phInteger: "ספרות בלבד",
  phIpv4: "N.N.N.N",
  phSha: "7 תווי hex",
  phVersion: "X.Y.Z",
  phChange: "CHG-NNNN",
  phOrder: "ORD-XXXXXX",
  phAccessKey: "ASIA…",

  meterUpTo: (n: number): string => `עד ${n} נק'`,
  meterTime: (bonus: number): string => `בונוס זמן ${ltr(`+${bonus}`)}`,
  meterHints: (n: number): string => `רמזים ${n > 0 ? ltr(`−${n}`) : "0"}`,
  meterCommands: (n: number): string => `פקודות ${n > 0 ? ltr(`−${n}`) : "0"}`,
  meterWrong: (n: number, capped: boolean): string => `שגויות ${n > 0 ? ltr(`−${n}`) : "0"}${capped ? " (תקרה)" : ""}`,
  hintLabel: (i: number, cost: number): string => `רמז ${i} · ${ltr(`−${cost}`)} נק'`,
  meterClean: (bonus: number): string => `פתרון נקי ${ltr(`+${bonus}`)}`,
  meterCleanLost: (bonus: number): string => `פתרון נקי ${ltr(`+${bonus}`)} אבד`,
  meterFirst: (bonus: number): string => `ראשונים לפתור ${ltr(`+${bonus}`)}`,
  meterFirstSub: "אם אף אחד עוד לא פתר",

  revealHint: (i: number, total: number, cost: number, clean: number, cleanOpen: boolean): string =>
    `לחשוף רמז ${i} מתוך ${total} (${ltr(`−${cost}`)} נק'${cleanOpen ? `, מבטל את בונוס הפתרון הנקי ${ltr(`+${clean}`)}` : ""})`,

  cmdPrompt: (cost: number, stage: number, clean: number, cleanOpen: boolean): string =>
    `להוציא ${cost} נק' על חשבון שלב ${stage}?${cleanOpen ? ` זו ההוצאה הראשונה בשלב, ולכן היא מבטלת גם את בונוס הפתרון הנקי (${ltr(`+${clean}`)}).` : ""}`,
  cmdTitle: "לחשוף את הפקודה המלאה?",
  cmdConfirm: (cost: number): string => `כן, להוציא ${cost} נק'`,

  // the stage's Explorer tip (paid)
  tipBuy: (cost: number): string => `הצגת הדרך לביצוע (\u2066−${cost}\u2069 נק')`,
  tipTitle: "להציג את ההדרכה ל-Explorer?",
  tipShownAnnounce: "ההדרכה ל-Explorer מוצגת",

  revealAnswer: (completion: number, completionOpen: boolean): string =>
    `תקועים? חשיפת התשובה (0 נק' לשלב${completionOpen ? `, ${ltr(`−${completion}`)} בונוס סיום` : ""})`,
  revealPrompt: (stage: number, completion: number, completionOpen: boolean): string =>
    completionOpen
      ? `לחשוף את התשובה לשלב ${stage}? השלב יקבל 0 ותאבדו את בונוס הסיום (${ltr(`+${completion}`)}).`
      : `לחשוף את התשובה לשלב ${stage}? השלב יקבל 0 (בונוס הסיום כבר אבד).`,
  revealTitle: "לחשוף את התשובה?",
  revealConfirm: "כן, לחשוף את התשובה",
  keepTrying: "להמשיך לנסות",

  scoringHead: "איך מחשבים את הניקוד",
  scoringGain: (time: number, clean: number, first: number): string =>
    `כל שלב נותן את ניקוד הבסיס שלו, בונוס זמן של עד ${ltr(`+${time}`)} על פתרון מהיר, ${ltr(`+${clean}`)} על פתרון נקי (בלי רמזים, הדרכת Explorer, פקודות או תשובות שגויות) ו־${ltr(`+${first}`)} למי שפותר אותו ראשון.`,
  scoringCost: (cmd: number, wrong: number, cap: number, clean: number): string =>
    `רמז עולה את מה שכתוב על הכפתור שלו, וכך גם ההדרכה ל-Explorer של השלב. פקודה מלאה עולה ${cmd} נק'. תשובה שגויה עולה ${wrong} נק' (עד ${ltr(`−${cap}`)} לשלב); תשובה בפורמט לא נכון לא עולה כלום. הרמז, ההדרכה, הפקודה או התשובה השגויה הראשונים בשלב מבטלים גם את בונוס הפתרון הנקי (${ltr(`+${clean}`)}).`,
  scoringReveal: (completion: number): string =>
    `נתקעתם? אפשר לחשוף את התשובה של שלב: השלב יקבל 0 ותאבדו את בונוס הסיום (${ltr(`+${completion}`)}) על פתרון כל השלבים בעצמכם.`,
  scoringPar: (par: string): string =>
    `היעד (${par}) הוא כל השלבים פתורים מהר ונקי, ועוד בונוס הסיום. בונוסי "ראשונים לפתור" יכולים להעלות אתכם מעליו.`,

  hintsUsedHead: "הרמזים שפתחתם",
  cleanLost: (hint: boolean, command: boolean, wrong: boolean): string =>
    `אבד בגלל: ${[hint ? "רמז" : null, command ? "פקודה" : null, wrong ? "תשובה שגויה" : null].filter((x) => x !== null).join(", ")}`,
  firstTaken: "שחקן אחר פתר ראשון",

  hintTitle: "לקחת רמז?",
  hintPrompt: (i: number, cost: number, clean: number, cleanOpen: boolean): string =>
    `להוציא ${cost} נק' על רמז ${i}?${cleanOpen ? ` זו ההוצאה הראשונה בשלב, ולכן היא מבטלת גם את בונוס הפתרון הנקי (${ltr(`+${clean}`)}).` : ""}`,

  stageCosts: (hints: number, commands: number, wrong: number): string => {
    const parts = [
      hints > 0 ? pl(hints, { one: "רמז אחד", two: "שני רמזים", other: "# רמזים" }) : null,
      commands > 0 ? pl(commands, { one: "פקודה אחת", two: "שתי פקודות", other: "# פקודות" }) : null,
      wrong > 0 ? pl(wrong, { one: "שגיאה אחת", two: "שתי שגיאות", other: "# שגיאות" }) : null,
    ].filter((x) => x !== null);
    return parts.length === 0 ? "נקי" : parts.join(" · ");
  },

  shareHints: (n: number): string => (n === 0 ? "ללא רמזים" : pl(n, { one: "רמז אחד", two: "שני רמזים", other: "# רמזים" })),
  sharePts: (score: number): string => `${num(score)} נק'`,
  sharePar: (par: number): string => `יעד ${num(par)}`,

  filterLabel: "סינון פקודות",
  filterHint: "מחפש בכותרות, בתחביר ובהסברים.",
  filterCount: (n: number, total: number): string => `${n} מתוך ${total} פקודות`,
  filterNone: "אף פקודה לא מתאימה לסינון.",
  filterShortcut: "לחצו / כדי לקפוץ לכאן. אפשר לכבות ב־⚙ ‏מקשי קיצור.",
  stageChip: (n: number): string => `השלב הזה (${n})`,
  jumpTo: "מעבר לקטגוריה",
};
