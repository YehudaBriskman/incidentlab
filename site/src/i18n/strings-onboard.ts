import { defineStrings, formatNumber, locale } from "./i18n";

// Strings for onboarding and the public pages (wave 3): auth form errors, the pending / rejected / forced
// password screens, 404, the home landing, the stats KPIs and the leaderboard states.
// Values that come from users or content (names, case titles) are never concatenated in here: views put
// them in their own <bdi> next to these fragments.

/** "+835" / "−12" / "0" with the locale's separators and a true minus sign. */
const signed = (n: number): string =>
  new Intl.NumberFormat(locale(), { signDisplay: "exceptZero", maximumFractionDigits: 0 })
    .formatToParts(n)
    .map((p) => (p.type === "minusSign" ? "−" : p.value))
    .join("");

/** "0:47" style clock for short countdowns. */
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

const en = {
  // auth form: validation and errors
  errorSummaryTitle: "There is a problem",
  errorTitlePrefix: "Error: ",
  enterUsername: "Enter your username.",
  enterPassword: "Enter your password.",
  enterCurrentPassword: "Enter your current password.",
  enterTempPassword: "Enter the temporary password you signed in with.",
  showField: (label: string): string => `Show ${lowerFirst(label)}`,
  hideField: (label: string): string => `Hide ${lowerFirst(label)}`,
  rateLimited: (seconds: number): string => `Too many attempts for this username. Try again in ${clock(seconds)}.`,
  rateLimitOver: "You can try again now.",
  offline: "Can't reach the server. Check your connection and try again.",
  signInForStats: "Sign in to see your stats",
  skipToContent: "Skip to content",
  footerTagline: "IncidentLab · fictional companies, real failure modes · built for engineers who like a good outage",
  countdownLong: (days: number, hours: number, minutes: number): string => `${formatNumber(days)}d ${formatNumber(hours)}h ${formatNumber(minutes)}m`,

  // pending / rejected
  pendingHi: "Hi ",
  pendingBody: "This account is waiting for approval. This page updates by itself, so you can leave it open.",
  pendingLastChecked: (time: string): string => `Last checked ${time}`,
  pendingApproved: "You're approved. Opening your cases…",
  pendingRejected: "This account wasn't approved.",
  rejectedLead: "The account ",
  rejectedTail: " wasn't approved, so it can't be used. You can create a new account.",
  createNewAccount: "Create a new account",
  backToSignIn: "Back to sign in",

  // forced password change
  pwHelpForcedCarried: "Your password was reset. Choose a new one that only you know.",
  pwChangedContinue: "Password changed. Opening your cases…",

  // 404
  notOnRunbook: "That page is not on the runbook.",
  notFoundHint: "The link may be old, or the page was renamed.",
  toLeaderboard: "Leaderboard",

  // home: signed out
  heroTitle: "Debug realistic production outages, from evidence to root cause.",
  heroSub: "Hands-on incident puzzles for engineers and student cohorts: logs, metrics, chat and a git repo, one question at a time.",
  ctaCreate: "Create account",
  ctaSignIn: "Sign in",
  // #223: guest play is the one primary action on the landing; it lands in the start-here case
  playNow: "Play now, no sign-up",
  signInLink: "Sign in",
  // #225: the risk reversers under the call to action, and checkable proof from the public board and catalog
  ctaNote: "Free · No email · Nothing to install",
  proofLabel: "IncidentLab in numbers",
  proofCases: (cases: number): string => `${formatNumber(cases)} ${cases === 1 ? "case" : "cases"}`,
  proofLine: (players: number, stages: number): string =>
    `${formatNumber(players)} ${players === 1 ? "investigator" : "investigators"} on the leaderboard · ${formatNumber(stages)} ${stages === 1 ? "stage" : "stages"} solved`,
  // #224: the "Start here" card for first-timers
  startHereTitle: "Start here",
  startHereTutorial: "A short tutorial case that shows you how a case works.",
  startHereNote: "A good first case. The evidence opens in your browser, so there's nothing to install.",
  startHereBtn: "Start this case",
  learnTitle: "What you'll practise",
  learn1Title: "Read the evidence like on call",
  learn1Body: "Search and slice real-looking logs, pcaps and configs with grep, awk and sort.",
  learn2Title: "Build the timeline",
  learn2Body: "Line up metrics, chat and git history until the story holds together.",
  learn3Title: "Name the root cause",
  learn3Body: "Answer six short questions, then read the debrief of what really happened.",

  // home: signed in
  welcome: "Welcome back, ",
  resumeKicker: "Continue where you left off",
  resume: "Resume",
  stageOf: (n: number, total: number): string => `Stage ${n} of ${total}`,
  allSolved: (total: number): string => `All ${total} stages done`,
  reviewDebrief: "Review debrief",
  openCase: "Open case",
  todayTag: "Today",

  // case cards
  difficulty: (d: "easy" | "medium" | "hard"): string => (d === "easy" ? "Easy" : d === "medium" ? "Medium" : "Hard"),
  minutes: (n: number): string => `~${n} min`,
  stages: (n: number): string => (n === 1 ? "1 stage" : `${n} stages`),

  // stats
  statsSub: "How you're doing across every released case.",
  kpiScore: "Total score",
  kpiRank: "Class rank",
  kpiCases: "Cases completed",
  kpiStreak: "Daily streak",
  rankOfN: (rank: number, total: number): string => `#${formatNumber(rank)} of ${formatNumber(total)}`,
  rankAlone: (rank: number): string => `#${formatNumber(rank)}`,
  unranked: "Unranked",
  unrankedSub: "Solve a stage to get a rank.",
  vsMedian: (diff: number, median: number): string => `${signed(diff)} vs the global board median (${formatNumber(median)})`,
  ofPar: (pct: number): string => `${formatNumber(pct)}% of par on finished cases`,
  pts: (n: number): string => `${formatNumber(n)} pts`,
  ptsUnit: "pts",
  casesOf: (done: number, total: number): string => `${formatNumber(done)} of ${formatNumber(total)}`,
  inProgress: (n: number): string => `${formatNumber(n)} in progress`,
  streakDays: (n: number): string => (n === 1 ? "1 day" : `${formatNumber(n)} days`),
  streakBest: (n: number): string => `best ${formatNumber(n)} · today's incident, finished on the day`,
  detailTitle: "Details",
  stagesSolved: "Stages solved",
  accuracy: "Accuracy",
  accuracyOf: (pct: string, solved: number, tries: number): string => `${pct} (${formatNumber(solved)} of ${formatNumber(tries)} tries)`,
  noData: "No data",
  perCaseRegion: "Per case results (scrolls sideways)",

  // leaderboard
  lbFrozenTitle: (time: string): string => `Standings frozen at ${time}`,
  lbFrozenTitleNoTime: "Standings are frozen",
  lbFrozenBody: "Points scored after the freeze stay hidden until the instructor unfreezes the board.",
  lbSubLive: "Live standings. Refreshes every 10 seconds.",
  lbSubFrozen: "Frozen standings. The board refreshes, but new points stay hidden.",
  lbSubPaused: "Paused while this tab is hidden.",
  lbEmptyLive: "No scores yet. Solve a stage to appear here.",
  lbEmptyFrozen: "No scores were recorded before the freeze.",
  lbUnrankedRow: "Not ranked yet: solve a stage to get on the board.",
  lbCaptionOverall: "Overall standings",
  lbCaptionCase: (title: string): string => `Standings for ${title}`,
  lbCaptionFrozen: (time: string): string => `, frozen at ${time}`,
  lbExitProjector: "Exit projector (Esc)",
};
export type OnboardStrings = typeof en;
export const TO = defineStrings("onboard", en);
