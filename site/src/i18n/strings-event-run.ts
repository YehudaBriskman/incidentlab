import { defineStrings } from "./i18n";

// Event runs (#253): the case page's choice between a class event run and the player's own run, and the status
// line's "Event run · <class>". Class names are never concatenated in here: the view puts them in their own <bdi>.

const en = {
  choiceLabel: "Class event run",
  choiceTitle: "A class event is live on this case",
  choiceBody: "An event run starts this case fresh. Its points count on the class board only, not on the global board or in My stats. Your own run stays as it is.",
  choiceDone: "You finished this case before tonight, so that solve doesn't count on the class board tonight. Play the event run to score for your class.",
  choiceMore: "What is an event run?",
  choiceClass: "Class:",
  playEvent: "Play the event run for",
  playEventNote: "(counts on the class board only)",
  continueOwn: "Continue your own run",
  runChip: "Event run",
  runSr: "You're playing the event run of",
  switchOwn: "Switch",
  switchOwnLong: "Switch to your own run",
  switchEvent: "Play the event run",
  runClosed: "That event run isn't open now (the event ended, or you're no longer in the class). You're back on your own run.",
  runRefused: "The event run isn't open now: the event has ended or you're no longer in the class. Switch to your own run to keep playing.",
};
export type EventRunStrings = typeof en;
export const TR = defineStrings("event-run", en);
