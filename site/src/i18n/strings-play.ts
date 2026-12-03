import { defineStrings, formatNumber as num } from "./i18n";
import { plural, type PluralForms } from "../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("en", n, forms, shown);

// Case play loop (wave 3): focus and announcements, upfront costs, the answer form, the stepper,
// the toolbox filter and the shared confirm/copy controls. Costs use U+2212 (−), which keeps its
// place before the digits in RTL.

const en = {
  // shared controls (lib/dom.ts)
  copy: "Copy",
  copied: "Copied",
  onThisPage: "On this page",
  /** name of a scrollable table in the debrief when no heading comes before it */
  proseTable: "Table",
  copyFailed: "Copy failed",
  copiedAnnounce: "Copied to the clipboard.",

  // stepper and progress
  viewing: "viewing",
  stepNow: (n: number, total: number, name: string): string => `Stage ${n} of ${total}: ${name}`,
  progressLine: (solved: number, total: number, score: string, par: string, time: string): string =>
    `${solved} of ${total} stages · Score ${score} pts · par ${par} · Time ${time}`,
  progressLineSetup: (total: number, score: string, par: string): string =>
    `0 of ${total} stages · Score ${score} pts · par ${par} · Clock starts at Stage 1`,

  // focus targets and announcements
  // phones: the sticky answer bar (shown while the answer field is off screen) and collapsed command cards
  answerBarLabel: "Answer this stage",
  answerBarInput: (n: number): string => `Your answer for stage ${n}`,
  answerBarCheck: "Check",
  solvedAnnounce: (pts: number): string => `Solved. +${pts} points.`,
  revealedAnnounce: (answer: string): string => `Answer revealed: ${answer}. This stage scores 0.`,
  hintAnnounce: (i: number, cost: number): string => `Hint ${i} revealed, −${cost} points.`,
  // safe writes (#202, #203): the page redraws from the server's progress
  staleWrite: "This page was out of date, so nothing was charged or counted. It now shows your latest progress.",
  unconfirmedWrite: "The server didn't confirm that in time. This page now shows what was saved: check it before you try again.",

  // the answer form
  checkAnswer: "Check answer",
  checking: "Checking…",
  costNote: (wrong: number, cap: number, clean: number, cleanOpen: boolean): string =>
    `A wrong answer costs ${wrong} pts (at most −${cap} per stage)${cleanOpen ? ` and ends the +${clean} clean bonus` : ""}. An answer in the wrong format is free.`,
  formatMismatch: (format: string): string => `That doesn't match the format (${format}). Nothing was charged; fix it and check again.`,
  wrongValue: (n: number, cost: number): string =>
    `Right format, wrong value (−${cost} pts). ${pl(n, { one: "# wrong answer", other: "# wrong answers" })} on this stage.`,
  wrongValueCapped: (n: number, cap: number): string =>
    `Right format, wrong value. ${n} wrong answers; the penalty is capped at −${cap}, so more tries cost nothing extra.`,
  phTime: "HH:MM:SS",
  phOther: "Your answer",
  phInteger: "digits only",
  phIpv4: "N.N.N.N",
  phSha: "7 hex chars",
  phVersion: "X.Y.Z",
  phChange: "CHG-NNNN",
  phOrder: "ORD-XXXXXX",
  phAccessKey: "ASIA…",

  // the live stage meter
  meterUpTo: (n: number): string => `Up to ${n} pts`,
  meterTime: (bonus: number): string => `Time bonus +${bonus}`,
  meterHints: (n: number): string => `Hints ${n > 0 ? `−${n}` : "0"}`,
  meterCommands: (n: number): string => `Commands ${n > 0 ? `−${n}` : "0"}`,
  meterWrong: (n: number, capped: boolean): string => `Wrong ${n > 0 ? `−${n}` : "0"}${capped ? " (cap)" : ""}`,
  hintLabel: (i: number, cost: number): string => `Hint ${i} · −${cost} pts`,
  meterClean: (bonus: number): string => `Clean +${bonus}`,
  meterCleanLost: (bonus: number): string => `Clean +${bonus} lost`,
  meterFirst: (bonus: number): string => `First solver +${bonus}`,
  meterFirstSub: "if nobody solved it yet",

  // hints
  revealHint: (i: number, total: number, cost: number, clean: number, cleanOpen: boolean): string =>
    `Reveal hint ${i} of ${total} (−${cost} pts${cleanOpen ? `, ends the +${clean} clean bonus` : ""})`,

  // full commands
  cmdPrompt: (cost: number, stage: number, clean: number, cleanOpen: boolean): string =>
    `Spend ${cost} pts on stage ${stage}?${cleanOpen ? ` It's your first spend on this stage, so it also ends the +${clean} clean bonus.` : ""}`,
  cmdTitle: "Reveal the full command?",
  cmdConfirm: (cost: number): string => `Yes, spend ${cost} pts`,

  // the stage's Explorer tip (paid)
  tipBuy: (cost: number): string => `Show how to do it (−${cost} pts)`,
  tipTitle: "Show the Explorer walkthrough?",
  tipShownAnnounce: "Explorer walkthrough shown",

  // reveal the answer
  revealAnswer: (completion: number, completionOpen: boolean): string =>
    `Stuck? Reveal the answer (0 pts for this stage${completionOpen ? `, −${completion} completion bonus` : ""})`,
  revealPrompt: (stage: number, completion: number, completionOpen: boolean): string =>
    completionOpen
      ? `Reveal the answer to stage ${stage}? This stage scores 0 and you lose the +${completion} completion bonus.`
      : `Reveal the answer to stage ${stage}? This stage scores 0 (the completion bonus is already gone).`,
  revealTitle: "Reveal the answer?",
  revealConfirm: "Yes, reveal the answer",
  keepTrying: "Keep trying",

  // setup: every gain and cost, stated before the clock starts
  scoringHead: "How scoring works",
  scoringGain: (time: number, clean: number, first: number): string =>
    `Each stage pays its base points, a time bonus of up to +${time} for a quick solve, +${clean} for a clean solve (no hints, Explorer walkthrough, commands or wrong answers) and +${first} if you are the first player to solve it.`,
  scoringCost: (cmd: number, wrong: number, cap: number, clean: number): string =>
    `Hints cost what their button says, and so does the stage's Explorer walkthrough. A full command costs ${cmd} pts. A wrong answer costs ${wrong} pts (at most −${cap} per stage); an answer in the wrong format is free. Your first hint, walkthrough, command or wrong answer on a stage also ends its +${clean} clean bonus.`,
  scoringReveal: (completion: number): string =>
    `If you're stuck you can reveal a stage's answer: that stage scores 0, and you lose the +${completion} completion bonus for solving every stage yourself.`,
  scoringPar: (par: string): string =>
    `Par (${par}) is every stage solved quickly and cleanly, plus the completion bonus. First-solver bonuses can take you above it.`,

  // finished stage
  hintsUsedHead: "Hints you used",
  cleanLost: (hint: boolean, command: boolean, wrong: boolean): string =>
    `lost: ${[hint ? "hint" : null, command ? "command" : null, wrong ? "wrong answer" : null].filter((x) => x !== null).join(", ")}`,
  firstTaken: "another player solved it first",

  // hint confirm
  hintTitle: "Take a hint?",
  hintPrompt: (i: number, cost: number, clean: number, cleanOpen: boolean): string =>
    `Spend ${cost} pts on hint ${i}?${cleanOpen ? ` It's your first spend on this stage, so it also ends the +${clean} clean bonus.` : ""}`,

  // debrief per-stage detail
  stageCosts: (hints: number, commands: number, wrong: number): string => {
    const parts = [
      hints > 0 ? pl(hints, { one: "# hint", other: "# hints" }) : null,
      commands > 0 ? pl(commands, { one: "# command", other: "# commands" }) : null,
      wrong > 0 ? `${wrong} wrong` : null,
    ].filter((x) => x !== null);
    return parts.length === 0 ? "clean" : parts.join(" · ");
  },

  // debrief share line
  shareHints: (n: number): string => (n === 0 ? "no hints" : pl(n, { one: "# hint", other: "# hints" })),
  sharePts: (score: number): string => `${num(score)} pts`,
  sharePar: (par: number): string => `par ${num(par)}`,

  // toolbox
  filterLabel: "Filter commands",
  filterHint: "Matches titles, syntax and explanations.",
  filterCount: (n: number, total: number): string => `${n} of ${total} commands`,
  filterNone: "No command matches that filter.",
  filterShortcut: "Press / to jump here. Turn it off under ⚙ Shortcut keys.",
  stageChip: (n: number): string => `This stage (${n})`,
  jumpTo: "Jump to a section",
};
export type PlayStrings = typeof en;
export const TP = defineStrings("play", en);
