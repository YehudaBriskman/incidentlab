import { defineStrings } from "./i18n";

/** The first-run welcome (#332, views/welcome.ts): shown once after sign-up. Its Hebrew is in the "more" group. */
const en = {
  title: "Welcome to IncidentLab",
  lead: "Every case ends the same way: thousands of ordinary lines, and one that doesn't fit. Here is how you find it.",
  caseTitle: "A case",
  caseBody: "A real-world outage, rebuilt as evidence: logs, metrics, chat and a git history. Six questions, one at a time, each opening the next.",
  explorerTitle: "The Explorer",
  explorerBody: "Search and filter the evidence in your browser. Nothing to install, and every command works with stock tools if you'd rather use your own terminal.",
  hintsTitle: "Hints and tips cost points",
  hintsBody: "Stuck? A hint or a command tip costs points, and the price is shown before you pay. Solving without them scores the most.",
  eventTitle: "The class event",
  eventBody: "When your class or the site runs an event, you play a case against the clock and the event board shows where you stand.",
  primerTitle: "Before you start",
  primerBody: "Some cases come with a short primer: background reading on the systems involved. No answers in it.",
  primerLink: (title: string) => `Primer: ${title}`,
  newTab: "(opens in a new tab)",
  skip: "Skip",
  start: "Start investigating",
};
export type WelcomeStrings = typeof en;
export const TW = defineStrings("welcome", en);
