import { defineStrings, formatNumber as num } from "./i18n";
import { plural, type PluralForms } from "../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("en", n, forms, shown);

/** Signed amounts as an LTR isolate (LRI…PDI), so "−5" keeps its sign before the digits in Hebrew. */
const ltr = (text: string): string => `\u2066${text}\u2069`;

// Strings for the app shell: the navbar, the live strip, the ⚙ display settings menu and the per-page
// sidebar (shell/sidebar.ts plus the sidebar content of the case, toolbox and home views).
// Case titles and user names are never concatenated in here: the shell puts them in their own <bdi>.

const en = {
  // navbar
  navMain: "Main",
  navCases: "Cases",
  navToday: "Today",
  navAuthor: "Authoring",
  navMenu: "Menu",

  // live strip
  liveStrip: "Live status",
  stripToday: "Today:",
  stripNextIn: (time: string): string => `next case in ${time}`,

  // ⚙ settings
  settingsButton: "Display settings",
  settingsTitle: "Display settings",
  theme: "Theme",
  themeSystem: "System",
  themeLight: "Light",
  themeDark: "Dark",
  textSize: "Text size",
  motion: "Motion",
  motionSystem: "System",
  motionReduce: "Reduce",
  contrast: "Contrast",
  contrastStandard: "Standard",
  contrastHigh: "High",
  spacing: "Text spacing",
  spacingNormal: "Normal",
  spacingWide: "Wide",
  shortcuts: "Shortcut keys",
  shortcutsOn: "On",
  shortcutsOff: "Off",
  a11yStatement: "Accessibility statement",
  /** the running build (#314), before the stamp `v1.2.3 (sha)` */
  versionLabel: "Version",
  // #225: the About and Privacy pages (nav foot links and crumbs)
  navAbout: "About",
  navTerms: "Terms",
  navPrivacy: "Privacy",

  // sidebar chrome (shell/sidebar.ts)
  sidebarCollapse: "Collapse the sidebar",
  sidebarExpand: "Expand the sidebar",
  sidebarOpen: (label: string): string => `Open ${label}`,

  // case sidebar
  caseSide: "Case navigation",
  caseSideTrigger: "Stages and score",
  sideStages: "Stages",
  sideScore: "Score",
  sideScoreValue: (score: number, par: number): string => `${num(score)} of ${num(par)} pts`,
  sideSolved: (n: number, total: number): string => `${n} of ${total} stages done`,
  sideClock: (time: string): string => `Time ${time}`,
  sideClockSetup: "The clock starts at Stage 1",
  sideTools: "Tools",
  sideToolbox: "Toolbox: all commands",
  sideExplorer: "Evidence Explorer",
  sideBudget: "Hint budget",
  sideHintsUsed: (used: number, total: number, pts: number): string =>
    `${used} of ${total} hints used${pts > 0 ? ` · ${ltr(`−${num(pts)}`)} pts` : ""}`,
  sideCommandsUsed: (n: number, pts: number): string =>
    `${pl(n, { one: "# command revealed", other: "# commands revealed" })}${pts > 0 ? ` · ${ltr(`−${num(pts)}`)} pts` : ""}`,
  sideStageHints: (left: number, cost: number): string => `This stage: ${pl(left, { one: `# hint left`, other: `# hints left` })}, the next costs ${num(cost)} pts`,
  sideStageNoHints: "This stage: no hints left",

  // toolbox sidebar
  tbSide: "Toolbox contents",
  tbSideTrigger: "Contents and filter",
  tbShellLegend: "Show commands for",

  // home sidebar
  homeSide: "Filter cases",
  filterDifficulty: "Difficulty",
  filterTags: "Topics",
  filterStatus: "Status",
  statusAny: "All",
  statusNew: "Not started",
  statusProgress: "In progress",
  statusDone: "Completed",
  filterClear: "Clear filters",
  filterShown: (n: number, total: number): string => `${n} of ${total} cases shown`,
  filterNoCases: "No case matches these filters.",

  // admin sidebar (views/admin.ts)
  adminSide: "Dashboard menu",
  adminSideTrigger: "Sections",
  adminSideTriggerOn: (section: string): string => `Sections: ${section}`,
  adminQuick: "Quick actions",
  adminGroupPeople: "People",
  adminGroupLive: "Live",
  adminGroupEvent: "Event",
  adminGroupAudit: "Audit",
  adminProjector: "Projector board",

  // app frame (shell/frame.ts, nav.ts, topbar.ts)
  navHome: "Home",
  logoHome: "IncidentLab home",
  // the descriptor beside the Latin wordmark (docs/BRAND.md): none in English, where the name already says it
  brandDescriptor: "",
  // the tagline (docs/BRAND.md, Voice): the sign-in gate's one voice line
  brandTagline: "Find the line.",
  navTodayCase: "Today's case",
  navCollapse: "Collapse navigation",
  navExpand: "Expand navigation",
  navOpen: "Open navigation",
  navDrawer: "Navigation",
  crumbs: "Breadcrumb",
  crumbSignIn: "Sign in",
  caseInvestigation: "Investigation",
  adminSections: "Dashboard sections",
  statusToday: "Today",
  statusTodayTitle: (title: string, next: string): string => `Today's case: \u2068${title}\u2069. The next case starts in ${next}.`,
  statusOffline: "Offline",
  accountButton: (name: string): string => `Account: \u2068${name}\u2069`,
  accountPanel: "Account",
  roleAdmin: "Platform owner",
  roleAuthor: "Author",
  rolePlayer: "Player",

  // the account menu (shell/accountMenu.ts, #220)
  prefsButton: "Language and display",
  menuDisplayOptions: "Display options…",
  classOwnerOf: (n: number): string => pl(n, { one: `Owner of # class`, other: `Owner of # classes` }),
  classAdminOf: (n: number): string => pl(n, { one: `Co-admin of # class`, other: `Co-admin of # classes` }),
  classMemberOf: (n: number): string => pl(n, { one: `Member of # class`, other: `Member of # classes` }),

  // the owner's area has one name (#221)
  navConsole: "Platform console",
  crumbReviews: "Reviews",

  // breadcrumb leaves (#222)
  crumbSignUp: "Create account",

  // filterButton() (components/filterPopover.ts)
  filterButton: "Filter",
  filterButtonCount: (n: number): string => `Filter, ${n} active`,
  filterClearAll: "Clear all",
  filterPanel: "Filters",
};
export type ShellStrings = typeof en;
export const TS = defineStrings("shell", en);
