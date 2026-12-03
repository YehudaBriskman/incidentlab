// Hebrew for strings-settings.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { SettingsStrings } from "../strings-settings";
// UI strings for the settings page (#219, views/settings.ts): its sections Account, Security, Privacy and Display,
// the section list, and the "Settings" links on My stats and in the account menu. Usernames are never
// concatenated in here; the view puts them in <bdi>.


export const he: SettingsStrings = {
  title: "הגדרות",
  sectionsLabel: "חלקי ההגדרות",
  sectionsTrigger: "חלקים",
  account: "חשבון",
  security: "אבטחה",
  privacy: "פרטיות",
  display: "תצוגה ושפה",
  displayShort: "תצוגה",
  pageTitle: (section: string): string => `${section} · הגדרות · IncidentLab`,
  loading: "טוענים את החשבון שלכם…",
  signInTitle: "התחברו כדי לנהל את החשבון",
  // Account
  accountIntro: "מי אתם ב-IncidentLab.",
  username: "שם משתמש",
  usernameNote: "עדיין אי אפשר לשנות שם משתמש.",
  role: "תפקיד",
  kind: "סוג חשבון",
  kindUser: "חשבון",
  kindGuest: "אורח",
  memberSince: "תאריך פתיחת החשבון",
  classesTitle: "הכיתות שלכם",
  classesLoading: "טוענים את הכיתות שלכם…",
  sessionTitle: "התחברות",
  signOutNote: "מנתק אתכם במכשיר הזה.",
  guestSignOutNote: "אורח לא יכול להתחבר שוב. פתחו חשבון קודם כדי לשמור את ההתקדמות.",
  adminNote: "החיבור של בעלי הפלטפורמה נעשה עם מפתח הניהול, ולכן אין לו כאן סיסמה, קוד שחזור או הגדרת טבלה.",
  // Security
  securityIntro: "הסיסמה שלכם וקוד השחזור שמאפס אותה.",
  guestSecurity: "לאורחים אין סיסמה. פתחו חשבון כדי לקבוע סיסמה וקוד שחזור.",
  // Privacy
  privacyIntro: "בחרו מה שחקנים אחרים יכולים לראות.",
  classBoardsTitle: "טבלאות כיתה",
  classBoardsNote: "הכיתות שלכם תמיד רואות את הניקוד שלכם בטבלת הכיתה, בלי קשר לבחירה כאן.",
  openClasses: "לכיתות שלכם",
  // Display
  displayIntro: "נשמר במכשיר הזה בלבד: במכשירים אחרים נשמרות הגדרות תצוגה משלהם.",
  installTitle: "התקנת האפליקציה",
  installHelp: "פותח את IncidentLab בחלון משלו, ממסך הבית או מסרגל היישומים.",
  installBtn: "התקנה",
  language: "שפה",
  // links elsewhere
  statsSettingsLink: "סיסמה, קוד שחזור וטבלת המובילים: בהגדרות",
  menuSettings: "הגדרות",
};
