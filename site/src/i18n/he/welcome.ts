// Hebrew for strings-welcome.ts (#332): loaded with the "more" group (views/welcome.ts loads it before it opens).
import type { WelcomeStrings } from "../strings-welcome";

export const he: WelcomeStrings = {
  title: "ברוכים הבאים ל-IncidentLab",
  lead: "כל תיק נגמר באותה צורה: אלפי שורות רגילות, ואחת שלא מתאימה. ככה מוצאים אותה.",
  caseTitle: "תיק",
  caseBody: "תקלה אמיתית, משוחזרת כראיות: לוגים, מטריקות, צ'אט והיסטוריית git. שש שאלות, אחת בכל פעם, וכל אחת פותחת את הבאה.",
  explorerTitle: "ה-Explorer",
  explorerBody: "חפשו וסננו את הראיות בדפדפן. אין מה להתקין, וכל פקודה עובדת עם כלים סטנדרטיים אם תעדיפו את הטרמינל שלכם.",
  hintsTitle: "רמזים וטיפים עולים נקודות",
  hintsBody: "נתקעתם? רמז או טיפ לפקודה עולים נקודות, והמחיר מוצג לפני שמשלמים. פתרון בלעדיהם שווה הכי הרבה.",
  eventTitle: "אירוע הכיתה",
  eventBody: "כשהכיתה או האתר מריצים אירוע, משחקים תיק מול השעון, ולוח האירוע מראה איפה אתם עומדים.",
  primerTitle: "לפני שמתחילים",
  primerBody: "לחלק מהתיקים יש מדריך רקע קצר: קריאה על המערכות שבתיק. אין בו תשובות.",
  primerLink: (title: string) => `מדריך רקע: ${title}`,
  newTab: "(נפתח בכרטיסייה חדשה)",
  skip: "דילוג",
  start: "להתחיל לחקור",
};
