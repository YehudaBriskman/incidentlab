// Hebrew for strings-shell.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { ShellStrings } from "../strings-shell";
import { formatNumber as num } from "../i18n";
import { plural, type PluralForms } from "../../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("he", n, forms, shown);

/** Signed amounts as an LTR isolate (LRI…PDI), so "−5" keeps its sign before the digits in Hebrew. */
const ltr = (text: string): string => `\u2066${text}\u2069`;

// Strings for the app shell: the navbar, the live strip, the ⚙ display settings menu and the per-page
// sidebar (shell/sidebar.ts plus the sidebar content of the case, toolbox and home views).
// Case titles and user names are never concatenated in here: the shell puts them in their own <bdi>.

export const he: ShellStrings = {
  navMain: "ראשי",
  navCases: "תיקים",
  navToday: "היום",
  navAuthor: "כתיבת תיקים",
  navMenu: "תפריט",

  liveStrip: "מצב חי",
  stripToday: "היום:",
  stripNextIn: (time: string): string => `התיק הבא בעוד ${time}`,

  settingsButton: "הגדרות תצוגה",
  settingsTitle: "הגדרות תצוגה",
  theme: "ערכת צבעים",
  themeSystem: "לפי המערכת",
  themeLight: "בהירה",
  themeDark: "כהה",
  textSize: "גודל טקסט",
  motion: "תנועה",
  motionSystem: "לפי המערכת",
  motionReduce: "מופחתת",
  contrast: "ניגודיות",
  contrastStandard: "רגילה",
  contrastHigh: "גבוהה",
  spacing: "ריווח טקסט",
  spacingNormal: "רגיל",
  spacingWide: "רחב",
  shortcuts: "מקשי קיצור",
  shortcutsOn: "פעילים",
  shortcutsOff: "כבויים",
  a11yStatement: "הצהרת נגישות",
  versionLabel: "גרסה",
  navAbout: "אודות",
  navTerms: "תנאי שימוש",
  navPrivacy: "פרטיות",

  sidebarCollapse: "כיווץ סרגל הצד",
  sidebarExpand: "הרחבת סרגל הצד",
  sidebarOpen: (label: string): string => `פתיחת ${label}`,

  caseSide: "ניווט בתיק",
  caseSideTrigger: "שלבים וניקוד",
  sideStages: "שלבים",
  sideScore: "ניקוד",
  sideScoreValue: (score: number, par: number): string => `${num(score)} מתוך ${num(par)} נק׳`,
  sideSolved: (n: number, total: number): string => `${n} מתוך ${total} שלבים הושלמו`,
  sideClock: (time: string): string => `זמן ${time}`,
  sideClockSetup: "השעון מתחיל בשלב 1",
  sideTools: "כלים",
  sideToolbox: "ארגז הכלים: כל הפקודות",
  sideExplorer: "סייר הראיות",
  sideBudget: "תקציב רמזים",
  sideHintsUsed: (used: number, total: number, pts: number): string =>
    `נוצלו ${used} מתוך ${total} רמזים${pts > 0 ? ` · ${ltr(`−${num(pts)}`)} נק׳` : ""}`,
  sideCommandsUsed: (n: number, pts: number): string =>
    `${pl(n, { one: `נחשפה פקודה אחת`, two: `נחשפו שתי פקודות`, other: `נחשפו # פקודות` })}${pts > 0 ? ` · ${ltr(`−${num(pts)}`)} נק׳` : ""}`,
  sideStageHints: (left: number, cost: number): string =>
    `בשלב הזה: ${pl(left, { one: `נותר רמז אחד`, two: `נותרו שני רמזים`, other: `נותרו # רמזים` })}, הבא עולה ${num(cost)} נק׳`,
  sideStageNoHints: "בשלב הזה לא נותרו רמזים",

  tbSide: "תוכן ארגז הכלים",
  tbSideTrigger: "תוכן וסינון",
  tbShellLegend: "הצגת פקודות עבור",

  homeSide: "סינון תיקים",
  filterDifficulty: "רמת קושי",
  filterTags: "נושאים",
  filterStatus: "מצב",
  statusAny: "הכול",
  statusNew: "טרם התחיל",
  statusProgress: "בתהליך",
  statusDone: "הושלם",
  filterClear: "ניקוי הסינון",
  filterShown: (n: number, total: number): string => `מוצגים ${n} מתוך ${total} תיקים`,
  filterNoCases: "אין תיק שמתאים לסינון.",

  adminSide: "תפריט לוח הבקרה",
  adminSideTrigger: "אזורים",
  adminSideTriggerOn: (section: string): string => `אזורים: ${section}`,
  adminQuick: "פעולות מהירות",
  adminGroupPeople: "אנשים",
  adminGroupLive: "בזמן אמת",
  adminGroupEvent: "אירוע",
  adminGroupAudit: "ביקורת",
  adminProjector: "לוח למקרן",

  navHome: "בית",
  logoHome: "IncidentLab, דף הבית",
  brandDescriptor: "מעבדת תקלות",
  brandTagline: "מצאו את השורה.",
  navTodayCase: "התיק של היום",
  navCollapse: "כיווץ הניווט",
  navExpand: "הרחבת הניווט",
  navOpen: "פתיחת הניווט",
  navDrawer: "ניווט",
  crumbs: "פירורי לחם",
  crumbSignIn: "כניסה",
  caseInvestigation: "החקירה",
  adminSections: "אזורי לוח הבקרה",
  statusToday: "היום",
  statusTodayTitle: (title: string, next: string): string => `התיק של היום: \u2068${title}\u2069. התיק הבא מתחיל בעוד ${next}.`,
  statusOffline: "אין חיבור",
  accountButton: (name: string): string => `חשבון: \u2068${name}\u2069`,
  accountPanel: "חשבון",
  roleAdmin: "בעלי הפלטפורמה",
  roleAuthor: "כותב תיקים",
  rolePlayer: "שחקן",

  prefsButton: "שפה ותצוגה",
  menuDisplayOptions: "אפשרויות תצוגה…",
  classOwnerOf: (n: number): string => pl(n, { one: `בעלות על כיתה אחת`, two: `בעלות על שתי כיתות`, other: `בעלות על # כיתות` }),
  classAdminOf: (n: number): string => pl(n, { one: `ניהול משותף של כיתה אחת`, two: `ניהול משותף של שתי כיתות`, other: `ניהול משותף של # כיתות` }),
  classMemberOf: (n: number): string => pl(n, { one: `חברות בכיתה אחת`, two: `חברות בשתי כיתות`, other: `חברות ב־# כיתות` }),

  navConsole: "קונסולת הפלטפורמה",
  crumbReviews: "סקירות",

  crumbSignUp: "פתיחת חשבון",

  filterButton: "סינון",
  filterButtonCount: (n: number): string => `סינון, ${n} פעילים`,
  filterClearAll: "ניקוי הכול",
  filterPanel: "מסננים",
};
