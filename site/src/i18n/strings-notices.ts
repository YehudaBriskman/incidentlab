// UI strings for targeted announcements (#228: the banners, the guest note in the account chip, the audience and
// case fields of the announcement form) and in-app notices (#233: the account-menu badge and the Notifications list).
// Names the players or admins typed (a class, a case title) are wrapped in FSI…PDI, so they never reorder a sentence.
import { defineStrings } from "./i18n";
import { plural, type PluralForms } from "../lib/plural";

const pl = (n: number, forms: PluralForms, shown?: string): string => plural("en", n, forms, shown);

/** First-strong isolate: an admin-typed name keeps its own direction inside a sentence of the other script. */
const iso = (s: string): string => `⁨${s}⁩`;

const en = {
  // banners
  more: "More",
  less: "Less",
  moreLabel: "Show the whole announcement",
  lessLabel: "Show the announcement on one line",
  classAnnouncement: (cls: string) => `Announcement from ${iso(cls)}`,
  // the guest note, folded into the account chip after the first view
  guestChip: "Guest: your progress is saved only in this browser",
  guestNoteTitle: "Playing as a guest",
  // notices
  notices: "Notifications",
  noticesCount: (n: number) => pl(n, { one: `Notifications, # unread`, other: `Notifications, # unread` }),
  badgeLabel: (n: number) => pl(n, { one: `# unread notification`, other: `# unread notifications` }),
  noticesEmpty: "Nothing new. When a teacher, a reviewer or the site owner decides something for you, it shows up here.",
  markAllRead: "Mark all read",
  marking: "Marking…",
  markedRead: "All notifications are marked read.",
  markFailed: "Couldn't mark them read. Try again.",
  unread: "New",
  noteLabel: "Reviewer's note",
  openClass: "Open the class",
  openCases: "Open your cases",
  openSettings: "Change your password",
  joinApproved: (cls: string) => `Your request to join ${iso(cls)} was approved. Its cases and events are on your home page.`,
  joinDeclined: (cls: string) => `Your request to join ${iso(cls)} was declined.`,
  reviewApproved: (title: string) => `${iso(title)} passed review and is now public.`,
  reviewRejected: (title: string) => `${iso(title)} needs changes before it can go public.`,
  authorGranted: "Your author access was granted: you can now upload and publish cases.",
  authorDeclined: "Your request for author access was declined.",
  resetApproved: (cls: string | null) =>
    cls === null
      ? "Your password reset was approved. Your teacher holds a temporary password for you; choose your own when you sign in with it."
      : `Your password reset was approved. Your teacher in ${iso(cls)} holds a temporary password for you; choose your own when you sign in with it.`,
  unknownNotice: "You have a new notification.",
  aClass: "your class",
  aCase: "Your case",
  // the announcement form (site and class)
  annTextEn: "English text",
  annTextHe: "Hebrew text",
  annTextsHelp: "Each language shows the other one's text when its own is empty.",
  annNeedsText: "Write the announcement in at least one language.",
  annAudience: "Who sees it",
  audEveryone: "Everyone, signed in or not",
  audSignedIn: "Signed-in players with an account",
  audGuests: "Guests only",
  audClass: "The members of one class",
  audienceHelp: "Announcements for signed-in players or a class are never sent to visitors.",
  annClass: "Class",
  annClassPick: "Choose a class",
  annClassNeeded: "Choose the class the announcement is for.",
  annClassesFailed: "Couldn't load the classes.",
  annCase: "Show on",
  annCaseEvery: "Every page",
  annCaseOnly: (title: string) => `Only on ${iso(title)}`,
  annCaseHelp: "Pick a case to show the announcement only on that case's pages.",
};
export type NoticesStrings = typeof en;
export const TN = defineStrings("notices", en);
