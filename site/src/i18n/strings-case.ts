import { defineStrings, formatNumber as num } from "./i18n";
import { plural, type PluralForms } from "../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("en", n, forms, shown);

// The case workspace (#213, #216): the question column, the workbench tabs, the "Need help?" row, the one-line
// case status and its "Costs so far" popover. Costs use U+2212 (−) inside an LTR isolate, so the sign stays
// before the digits in Hebrew. Class and event names are never concatenated in here: the view puts them in <bdi>.
const ltr = (text: string): string => `⁦${text}⁩`;

const en = {
  // workbench tabs
  wbLabel: "Workbench",
  paneQuestion: "Question",
  paneCommands: "Commands",
  paneEvidence: "Evidence",
  paneHints: "Hints",
  /** the screen-reader part of a tab's count, after the visible number */
  commandsCount: (n: number): string => `, ${n} for this stage`,
  hintsCount: (used: number, total: number): string => `, ${used} of ${total} bought`,
  paneKeys: "Shortcut keys: G then Q, C, E or H switches the pane. Turn them off under Display settings.",
  paneKeysShort: "Keys: G C · G E · G H",
  // panes
  needHelp: "Need help?",
  hintsNone: "No hints bought for this stage yet. A hint costs points: it's under the answer, in “Need help?”.",
  evidenceHead: "Evidence files",
  evidenceOpen: (path: string): string => `Open ${path} in the Explorer`,
  commandsMore: "All commands for this case",
  // status line
  statusLabel: "Case status",
  statusSetup: "Setup",
  statusDebrief: "Debrief",
  statusStage: (n: number, total: number): string => `Stage ${n} of ${total}`,
  statusStageShort: (n: number, total: number): string => `${n}/${total}`,
  statusScore: (score: string, par: string): string => `${score} pts · par ${par}`,
  statusClock: "Clock starts at Stage 1",
  statusTimeSr: "Time",
  classEventSr: "Class event",
  costs: "Costs so far",
  costsShort: "Costs",
  costsNone: "Nothing spent yet: no hints, commands or wrong answers.",
  costsHints: (used: number, total: number, pts: number): string => `${used} of ${total} hints${pts > 0 ? ` · ${ltr(`−${num(pts)}`)} pts` : ""}`,
  costsCommands: (n: number, pts: number): string => `${pl(n, { one: `# command revealed`, other: `# commands revealed` })}${pts > 0 ? ` · ${ltr(`−${num(pts)}`)} pts` : ""}`,
  costsTips: (n: number, pts: number): string => `${pl(n, { one: `# Explorer walkthrough shown`, other: `# Explorer walkthroughs shown` })}${pts > 0 ? ` · ${ltr(`−${num(pts)}`)} pts` : ""}`,
  costsWrong: (n: number, pts: number): string => `${pl(n, { one: `# wrong answer`, other: `# wrong answers` })}${pts > 0 ? ` · ${ltr(`−${num(pts)}`)} pts` : ""}`,
  costsRevealed: (n: number): string => pl(n, { one: `# answer revealed`, other: `# answers revealed` }),
  costsStageHints: (left: number, cost: number): string => `This stage: ${pl(left, { one: `# hint left`, other: `# hints left` })}, the next costs ${num(cost)} pts`,
  costsStageNoHints: "This stage: no hints left",
  costsTotal: (pts: number): string => `Total ${ltr(`−${num(pts)}`)} pts`,
  // the case workspace (#281): one tab row on every tab, the answer dock, the Hints and Commands tabs
  tabsLabel: "Case",
  paneDebrief: "Debrief",
  debriefLockedSr: ", locked until every stage is done",
  debriefLockedTip: "Finish every stage to open the debrief.",
  tabKeys: "Shortcut keys: G then Q, E, C, H or D opens a tab. Turn them off under Display settings.",
  tabKeysShort: "G then Q · E · C · H",
  dockLabel: "Answer the current stage",
  dockStage: (n: number): string => `Stage ${n}`,
  dockSolved: (n: number, pts: number): string => `Stage ${n} solved ${ltr(`+${num(pts)}`)}`,
  dockDone: "Every stage is done.",
  dockToDebrief: "Read the debrief",
  dockNotStarted: "Answers open once you start the case.",
  dockToSetup: "Go to setup",
  dockPromptMore: "Show the whole question",
  needHelpBody: (used: number, total: number): string => `Hints (${used} of ${total} bought) and the answer reveal are on the Hints tab.`,
  needHelpOpen: "Open Hints",
  hintsHead: (n: number): string => `Hints for stage ${n}`,
  hintsIntro: "Each hint costs points and ends this stage's clean bonus. The ones you buy stay here.",
  hintsNotStarted: "Hints open once the case starts.",
  hintsAllDone: "Every stage is done. The hints you bought are with each stage on the Question tab.",
  hintsNoneBought: "No hints bought for this stage yet.",
  revealHead: "Stuck for good?",
  revealGuest: "Guests can buy hints and the Explorer walkthrough, but not reveal answers. Create an account to reveal one: your progress stays.",
  cmdScope: "Show",
  cmdScopeStage: (n: number): string => `This stage (${n})`,
  cmdScopeAll: "All sections",
  cmdStageNone: "This stage has no suggested commands. Choose All sections to see every command.",
  cmdHead: "Commands",
  evidenceHeadSr: "Evidence",
  setupOpenEvidence: "Open evidence",
  setupFullBriefing: "Read the full briefing",
  setupStep1: "1. Choose how you investigate",
  setupPathBrowser: "In your browser",
  setupPathBrowserBody: "The Evidence tab searches and filters every file right here.",
  setupPathTerminal: "In your terminal",
  setupPathTerminalBody: "Unzip the evidence and use grep, awk, sed and sort. The Commands tab has each stage's commands.",
  setupOpenCommands: "Open Commands",
  // the Question tab's side column on wide screens (#300)
  sideLabel: "This stage",
  sideOpenEvidence: "Open in Evidence",
  sideCmdsHead: "Commands for this stage",
  sideCmdsAll: "All commands",
  sideCmdRevealed: "revealed",
  sideHintsHead: "Your hints",
  debriefNextCase: "Next case →",
  debriefKeepScore: "Create an account to keep this score",
  debriefKeepScoreNote: "Guest progress lives in this browser only.",
  runChipEvent: "Event run",
  runChipOwn: "Your own run",
  runMenuTitle: "Which run counts",
};
export type CaseStrings = typeof en;
export const TW = defineStrings("case", en);
