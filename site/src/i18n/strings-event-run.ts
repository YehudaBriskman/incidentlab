import { defineStrings } from "./i18n";

// Event runs (#253): the case page's choice between a class event run and the player's own run, and the status
// line's "Event run · <class>". Class names are never concatenated in here: the view puts them in their own <bdi>.

const en = {
  choiceLabel: "Class event run",
  choiceTitle: "A class event is live on this case",
  choiceBody:
    "An event run starts this case fresh. Its points count on the class board only, not on the global board or in My stats. Once you open it, it takes your own run's place on this class board for tonight's event, including stages you already solved tonight. Hints, walkthroughs, commands and answers you reveal in it also count in your own run.",
  choiceDone:
    "You finished this case in your own run. On the class board only solves made during tonight's event count. Once you open the event run, it takes your own run's place on this class board for tonight; your own run itself stays as it is.",
  choiceMore: "How the event run counts",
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
