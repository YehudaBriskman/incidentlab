import { defineStrings } from "./i18n";
import { plural, type PluralForms } from "../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("en", n, forms, shown);

// Strings for the opt-in global leaderboard (#175): the switch on #/me, the rank tile, the account menu line
// and the note on the leaderboard page. Usernames are never concatenated in here.

const en = {
  sectionTitle: "Global leaderboard",
  switchLabel: "Show me on the global leaderboard",
  privacyNote: "Off by default. While it's on, your username and score are public on the leaderboard. You can turn it off at any time.",
  shownToast: "You're on the global leaderboard.",
  hiddenToast: "You're hidden from the global leaderboard.",
  saveFailed: "Couldn't change the setting. Try again.",
  guestNote: "Guests aren't listed on the leaderboard. Create an account to appear on it.",
  kpiRank: "Global rank",
  notOnBoard: "Not on the board",
  notOnBoardSub: "Turn on the leaderboard switch to get a rank.",
  menuHidden: "Hidden from the board",
  menuShown: "Shown on the global board",
  lbOptInNote: "Only players who chose to appear are listed.",
  lbYouHidden: "You're hidden from this board.",
  lbOptInLink: "Show me on the board",
  lbSubQuiet: "Standings. Refreshes every minute, and every 10 seconds during a live event.",
  lbIdlePaused: "Updates paused after 15 minutes without activity.",
  lbResume: "Resume",
  // #239: periods, search and the near-me window
  lbPeriodLabel: "Period",
  lbPeriodWeek: "This week",
  lbPeriodMonth: "This month",
  lbPeriodAll: "All time",
  lbPeriodSince: (when: string): string => `Points scored since ${when}.`,
  lbSearchLabel: "Find a player",
  lbSearchCount: (n: number, total: number): string => pl(n, { one: `# of ${total} players matches.`, other: `# of ${total} players match.` }),
  lbSearchNone: "No player on this board matches that name.",
  lbSearchCapped: (shown: number): string => `Showing the first ${shown}. Type more of the name to narrow it down.`,
  lbJumpToMe: "Jump to me",
  lbBackToTop: "Back to the top",
  lbNearCaption: "around you",
  lbNearStatus: (rank: number, total: number): string => `Showing the players around you: you're ranked ${rank} of ${total}.`,
  lbEmptyWeek: "No scores this week yet. Solve a stage to appear here.",
  lbEmptyMonth: "No scores this month yet. Solve a stage to appear here.",
  lbUnrankedWeek: "No points this week yet: solve a stage to get on this board.",
  lbUnrankedMonth: "No points this month yet: solve a stage to get on this board.",
  lbUnrankedClassAdmin: "Class admins are left off this board. To rank them, turn on “Rank class admins on the class board” in the class settings.",
  // #245: the player's own row shows points the cached board hasn't counted yet
  lbUpdating: "updating…",
};
export type BoardStrings = typeof en;
export const TB = defineStrings("board", en);
