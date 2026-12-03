import { defineStrings, formatNumber as num } from "./i18n";

// The landing page at #/ (#279, #331, views/landing.ts): a brand story in seven scenes, from "Find the line." to the
// footer. site/index.html paints a static copy of the hero (heroTitle, heroLead and the calls to action), so keep
// those in step with it. The shared call-to-action labels (Play now, Sign in, the trust line) stay in
// strings-onboard.ts, where the other screens use them.
// Every example on the page is made up: a fictional service, not from any case (no answers, hints or commands here).

// Points use U+2212 (−) inside an LTR isolate, so the sign stays before the digits in Hebrew.
const ltr = (text: string): string => `⁦${text}⁩`;

const en = {
  pageTitle: "IncidentLab: real incidents, real evidence, your RCA",
  dashboardTitle: "Home · IncidentLab",
  crumb: "IncidentLab",
  goDashboard: "Go to your dashboard",

  // 1. the hero (static copy in site/index.html)
  heroTitle: "Find the line.",
  heroLead: "Work a realistic outage from the evidence: the logs, metrics, chat and git history of one bad night, six questions, and one line that explains it.",
  heroClass: "Set up a class",

  // 2. the line
  lineTitle: "Thousands of ordinary lines. One that isn't.",
  lineLead: "Every case ends the same way. Somewhere in a night of logs is the line that explains everything. The case is finding it.",
  lineCaption: (n: number, of: number): string => `Line ${num(n)} of ${num(of)}. That's the line.`,
  lineFigure: "A log scrolling past until one line is marked: the line that explains the outage.",

  // 3. how a case works
  howTitle: "How a case works",
  howLead: "A fictional company, one bad night and a debrief at the end. A first case takes about half an hour.",
  packTitle: "The evidence pack",
  packBody: "Logs, metrics, chat and a git history. It opens in your browser, and a zip is there for your own terminal.",
  packFigure: "An example evidence pack: log files, a metrics export, a chat transcript and a git repository.",
  stagesTitle: "Six questions, in order",
  stagesBody: "Each stage asks one thing and checks your answer on the server. Solve it and the next one opens.",
  stagesFigure: "Stage 2 of 6, answered correctly; stages 3 to 6 are still closed.",
  figureStage: "Stage 2 of 6",
  figureQuestion: "Which service ran out of seat locks first?",
  figureAnswerLabel: "Your answer",
  figureResult: "Correct. Stage 3 is open.",
  helpTitle: "Help costs points",
  helpBody: "Stuck? Hints, ready-made commands and the Explorer walkthrough are there when you need them, each for a few points.",
  helpFigure: "What help costs: hints, a ready-made command, the Explorer walkthrough and a wrong answer cost points; a fast solve earns a bonus.",
  ledgerTitle: "Stage 2 · points",
  ledgerHint: "First hint",
  ledgerCommand: "Ready-made command",
  ledgerTip: "Explorer walkthrough",
  ledgerWrong: "Wrong answer",
  ledgerFast: "Fast solve",
  ledgerNet: "This stage",
  ledgerTry: "Tap a row to add it",
  figureCheck: "Check",
  figureWrong: "Not that one. Try again.",
  tryIt: "Try it",
  pointsLost: (n: number): string => ltr(`−${num(n)}`),
  pointsWon: (n: number): string => ltr(`+${num(n)}`),

  // 4. the Explorer and the Toolbox
  toolsTitle: "Read the evidence your way",
  toolsLead: "In the browser with the Explorer, or in your own terminal with the Toolbox. Stock tools only: grep, awk and sort, nothing to install.",
  explorerTitle: "The Explorer",
  explorerBody: "Every file of the case in one place. Filter by level, search with a regex and see when the errors began.",
  explorerFigure: "The Evidence Explorer: a file list, a search for lock with 14 matches, a histogram with a spike at 20:00 and the matching lines.",
  toolboxTitle: "The Toolbox",
  toolboxBody: (cost: number): string => `Each stage lists the commands that help. The syntax is free; a ready-made command costs ${cost} points.`,
  toolboxFigure: "A Toolbox command: its title, its free syntax with placeholders, and the ready-made version for a few points.",
  toolboxCmdTitle: "Count the errors per minute",
  toolboxReveal: (cost: number): string => `Ready-made command · ${ltr(`−${num(cost)}`)}`,

  // 5. for instructors
  teachTitle: "For instructors",
  teachLead: "Run a case with your class. Everyone works the same outage, at their own pace or against the clock, and nobody needs an email address to join.",
  teachClasses: "Classes",
  teachClassesBody: "Invite students with a link or a code, and pick the case of the day.",
  teachEvents: "Live events",
  teachEventsBody: "Schedule a timed event. The board freezes when time runs out.",
  teachBoard: "The projector board",
  teachBoardBody: "A leaderboard for your class alone, sized to be read across the room.",
  teachCta: "Set up a class",
  boardFigure: "An example class board during a live event: five players ranked by points, with their stages solved and the time left.",
  boardTitle: "Class board",
  boardClass: "Night shift 2B",
  boardLeft: (clock: string): string => `${clock} left`,
  boardStages: (n: number): string => `${num(n)} of 6`,
  boardSolve: "Simulate a solve",
  explorerMatches: (n: number): string => `${num(n)} matches`,

  // 6. the cases
  casesTitle: "The cases",
  casesLead: "Each case is a fictional outage built on a real-world failure mode. New here? Begin with the one marked Start here: it's short and shows you how a case works.",
  casesFailed: "The case list didn't load.",
  casesRetry: "Try again",
  casesAll: "Browse all cases",
  casesEmpty: "No cases are published yet.",

  // 7. the close
  closingTitle: "Find the line.",
  closingLead: "Try one case, no account needed.",
  closingTitleIn: "Pick up where you left off.",
  closingCreate: "Create account",
  footerLabel: "Site",
};
export type LandingStrings = typeof en;
export const TL = defineStrings("landing", en);
