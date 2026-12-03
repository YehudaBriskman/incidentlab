import { defineStrings, formatNumber as num } from "./i18n";
import type { IconName } from "../shell/icons";
import { plural, type PluralForms } from "../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("en", n, forms, shown);

// Round 2 player UI: paid commands, scoring v2, events, leaderboard, achievements, password changes.
const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");

const en = {
  // header + event
  leaderboard: "Leaderboard",
  adminLink: "Platform console",
  eventStartsIn: (t: string): string => `starts in ${t}`,
  eventEndsIn: (t: string): string => `ends in ${t}`,
  eventLive: "live now",
  eventOver: "event over",
  eventLabel: "Event",
  announcement: "Announcement",
  unknownCommand: "That command isn't part of this case.",

  // admin session on player pages
  adminTitle: "You're signed in as the instructor",
  adminBody: "The admin account can't play cases. Sign out and sign in with a player account to investigate.",
  openAdmin: "Open the admin panel",

  // command cards
  syntaxLabel: "Syntax",
  labTab: "Lab",
  labOpenTitle: "Open the lab",
  labOpenDocker: "With Docker (the shell starts in /case):",
  labOpenCodespaces: "No Docker? Use the Codespaces template: create your own copy, then open a Codespace in it (it uses your free GitHub quota).",
  labOpenTemplate: "Codespaces template",
  labNote: "Lab: for the lab image, a Linux shell with tcpdump, dig, jq and gawk and this case's evidence at /case. Run it from /case.",
  syntaxHelp: "Fill in the <placeholders> yourself, or reveal the exact command.",
  cmdForStage: (n: number): string => `For stage ${n}: you can reveal it while that stage is active.`,
  revealCommand: (cost: number): string => `Reveal full command (−${cost} pts)`,
  revealing: "Revealing…",
  revealedTag: (stage: string): string => `revealed · ${stage}`,
  unlockedTag: "unlocked",
  startToReveal: "Start the case to reveal full commands.",
  signInToReveal: "Sign in to reveal full commands.",
  commandRevealedAnnounce: (title: string): string => `Full command revealed: ${title}`,
  toolboxSignedOutTitle: "You're seeing command syntax only",
  toolboxSignedOutBody: "Sign in and start the case to reveal exact commands (5 pts each, free once you finish the case).",
  toolboxAdmin: "Instructor session: command syntax only.",
  toolboxCompleted: "Case completed: every command is unlocked for free.",
  costTagSr: (cost: number): string => `, ${cost} pts to reveal`,
  shellFallback: (shell: string): string => `No ${shell} version: showing Bash.`,
  toolboxCostNote: (cost: number, stage: number): string => `Each full command costs ${cost} pts, charged to stage ${stage} (the one you're on).`,
  toolboxNotStarted: "Start the case to reveal exact commands. Until then you can read every command's syntax.",
  toolboxRetry: "Retry",
  stageShort: (n: number): string => `stage ${n}`,

  // scoring
  breakdownCaption: "Score breakdown",
  bdBase: "Base points",
  bdHints: "Hints",
  bdCommands: "Commands",
  bdWrong: "Wrong answers",
  bdTime: "Time bonus",
  bdTimeDetail: (solve: string, target: string): string => `solved in ${solve} / target ${target}`,
  bdClean: "Clean solve",
  bdFirstBlood: "First blood",
  bdTotal: "Stage total",
  pts: (n: number): string => signed(n),
  // score vs par: par (maxScore) is a target, not a maximum; first blood and bonuses can beat it
  ptsUnit: "pts",
  scorePts: (score: number): string => `${num(score)} pts`,
  parOf: (par: number): string => `par ${num(par)}`,
  scorePar: (score: number, par: number): string => `${num(score)} pts · par ${num(par)}`,
  abovePar: "above par",
  meterLabel: "This stage so far",
  meterTimeFull: (left: string): string => `full for ${left}`,
  meterTimeFading: "fading",
  meterTimeGone: "expired",
  wrongSoFarCost: (n: number, penalty: number): string => `${pl(n, { one: `# wrong attempt`, other: `# wrong attempts` })} so far (−${penalty} pts).`,
  perStage: "Per stage",
  completionBonus: "Completion bonus",
  completionNone: "Completion bonus (needs every stage solved without revealing an answer)",
  revealedShort: "answer revealed",
  totalLabel: "Total",
  parLabel: (n: number): string => `par ${n}`,

  // auth
  inviteLabel: "Class code (optional)",
  inviteHelp: "Joining with a class? Enter its code. Otherwise leave this empty.",
  reservedName: "That username is reserved. Pick another one.",
  badInvite: "No class has that code. Check it with your teacher, or leave the field empty.",
  classFullSignUp: "That class is full. Ask its admin to make room, or leave the field empty.",

  // password
  pwTitleForced: "Set a new password",
  pwHelpForced: "Your password was reset. Enter the temporary password you signed in with, then choose your own.",
  pwTitle: "Change password",
  currentPw: "Current password",
  currentPwForced: "Temporary password",
  newPw: "New password",
  confirmPw: "Confirm new password",
  pwHelp: "At least 8 characters.",
  pwMismatch: "The two new passwords don't match.",
  pwSame: "Pick a password that's different from the current one.",
  pwSave: "Save new password",
  pwSaving: "Saving…",
  pwSaved: "Password changed.",
  pwWrongCurrent: "The current password is wrong.",

  // stats page
  achievementsTitle: "Achievements",
  earnedOn: (date: string): string => `Earned ${date}`,
  lockedBadge: "Locked",
  achievementsCount: (n: number, total: number): string => `${n} of ${total} earned`,
  statStreak: "Daily streak",
  streakValue: (current: number, best: number): string => `${current} / ${best}`,
  streakSub: "current / best · days in a row with a solved stage",
  statCommands: "Commands revealed",
  statFirstBloods: "First bloods",
  colCommands: "Commands",

  // leaderboard
  lbTitle: "Leaderboard",
  lbSub: "Live standings. Refreshes every 10 seconds.",
  lbOverall: "Overall (all cases)",
  lbShow: "Show",
  lbRank: "Rank",
  lbPlayer: "Player",
  lbScore: "Score",
  lbStages: "Stages",
  lbCases: "Cases",
  lbFirstBloods: "First bloods",
  lbEmpty: "No scores yet. Be the first!",
  lbFrozen: "Frozen",
  lbFrozenAt: (time: string): string => `Standings frozen at ${time}. Final results after the event.`,
  lbUpdated: (time: string): string => `Updated ${time}`,
  lbProjector: "Projector mode",
  lbExitProjector: "Exit projector mode",
  lbYou: "you",
  lbFailed: "Couldn't load the leaderboard. Retrying…",
  lbTop: (n: number): string => `Top ${n}`,

  // home
  homeLeaderboard: "See the leaderboard →",
  eventKicker: "Live event",
  eventKickerBefore: "Upcoming event",
  eventKickerOver: "Event ended",
  eventFinal: "Final results are on the leaderboard.",
};
export type GameStrings = typeof en;
export const TG = defineStrings("game", en);

/** `icon` names an icon in shell/icons.ts (decorative; the label beside it names the achievement). */
export type AchievementInfo = { icon: IconName; label: string; description: string };

const ACHIEVEMENTS = {
  en: {
    "first-blood": { icon: "drop", label: "First blood", description: "Be the first player to solve a stage." },
    "clean-case": { icon: "sparkle", label: "Clean case", description: "Solve every stage of a case without hints, commands or reveals." },
    speedrun: { icon: "bolt", label: "Speedrun", description: "Finish a case within its estimated time." },
    "no-hints-5": { icon: "bulb", label: "No hints needed", description: "Solve 5 stages without a single hint." },
    "all-cases": { icon: "trophy", label: "Case closed", description: "Complete every released case." },
    "streak-3": { icon: "flame", label: "On a roll", description: "Solve a stage 3 days in a row." },
    "streak-7": { icon: "calendar", label: "On call all week", description: "Solve a stage 7 days in a row." },
  },
  he: {
    "first-blood": { icon: "drop", label: "ראשונים לפתור", description: "היו הראשונים לפתור שלב." },
    "clean-case": { icon: "sparkle", label: "תיק נקי", description: "פתרו את כל השלבים בתיק בלי רמזים, פקודות או חשיפות." },
    speedrun: { icon: "bolt", label: "ספידראן", description: "סיימו תיק בתוך הזמן המשוער שלו." },
    "no-hints-5": { icon: "bulb", label: "בלי רמזים", description: "פתרו 5 שלבים בלי אף רמז." },
    "all-cases": { icon: "trophy", label: "כל התיקים סגורים", description: "השלימו את כל התיקים שפורסמו." },
    "streak-3": { icon: "flame", label: "ברצף", description: "פתרו שלב 3 ימים ברצף." },
    "streak-7": { icon: "calendar", label: "כוננות שבועית", description: "פתרו שלב 7 ימים ברצף." },
  },
} as const satisfies Record<"en" | "he", Record<string, AchievementInfo>>;

export function achievementInfo(lang: "en" | "he", id: string): AchievementInfo {
  const table: Readonly<Record<string, AchievementInfo>> = ACHIEVEMENTS[lang];
  return table[id] ?? { icon: "medal", label: id, description: "" };
}
