import { defineStrings, formatNumber as num } from "./i18n";
import { plural, type PluralForms } from "../lib/plural";

const CLASSES_EN: PluralForms = { one: "# class", other: "# classes" };

// Strings for private cases and the owner's review (#184): the visibility column, "Submit for review" and class
// assignment on #/author, and the owner's queue on #/admin/reviews. Case ids and titles are always parameters;
// views wrap them in <bdi>.

type Review = "none" | "submitted" | "approved" | "rejected";

const en = {
  colVisibility: "Visibility",
  visibility: (v: "public" | "private"): string => (v === "public" ? "Public" : "Private"),
  review: (r: Review) => ({ none: "", submitted: "Waiting for review", approved: "Approved", rejected: "Changes requested" })[r],
  pendingVersion: (version: number) => `v${num(version)} waits for review`,
  ownerNote: "Owner's note:",
  classCount: (n: number) => plural("en", n, CLASSES_EN),
  privateLead: "Your cases start private: you and the classes you assign can play them. They become public after the site owner's review.",
  reviewQueueLink: "Review queue",

  menuSubmit: "Submit for review",
  menuClasses: "Classes…",
  submitTitle: (id: string) => `Submit ${id} for review?`,
  submitBody: "The site owner reviews the case. Once approved, it is public: everyone can see and play it.",
  submitted: (id: string) => `${id} is waiting for review.`,
  livePrivately: (id: string, version: number) => `${id} v${num(version)} is live for you and your assigned classes.`,
  pendingReview: (id: string, version: number) => `${id} v${num(version)} waits for review. The public version stays live until it is approved.`,

  classesTitle: (id: string) => `Classes that may play ${id}`,
  classesHelp: "Active members of these classes can play the case while it is private.",
  classesAddLabel: "Also add it to each class's case list (its class page and board)",
  classesAddHelp: "Only for a published version. Without this, a class admin adds it under Manage › Cases.",
  classesListed: (n: number) => (n === 0 ? "" : ` Added to the case list of ${plural("en", n, CLASSES_EN)}.`),
  classesEmpty: "You aren't an admin of any active class yet. Create a class first.",
  classesLoading: "Loading your classes…",
  classesLegend: "Your classes",
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
  classesSaved: (id: string, n: number) => `${id}: ${plural("en", n, CLASSES_EN)} assigned.`,

  reviewsTitle: "Review queue",
  reviewsLead: "Authors' cases waiting for your review. Approving makes the version public; rejecting sends your note to the author.",
  reviewsEmpty: "Nothing is waiting for review.",
  reviewsLoading: "Loading the queue…",
  reviewsFailed: "Couldn't load the queue.",
  retry: "Try again",
  notAdmin: "Only the site owner reviews cases.",
  backToAuthoring: "Back to the console",
  colCase: "Case",
  colAuthor: "Author",
  colVersion: "Version",
  colSubmitted: "Submitted",
  colActions: "Actions",
  replacesPublic: (version: number) => `replaces public v${num(version)}`,
  privateNow: "private now",
  answersChanged: "answer key changed",
  unknownAuthor: "deleted account",
  openCase: "Open the case",
  approve: "Approve…",
  reject: "Reject…",
  actionsFor: (id: string) => `Review actions for ${id}`,
  approveTitle: (id: string, version: number) => `Make ${id} v${num(version)} public?`,
  approveBody: "Everyone can see and play this version once you approve it.",
  approveConfirm: "Approve and publish",
  rejectTitle: (id: string) => `Reject ${id}?`,
  rejectBody: "The case stays as it is. The author sees your note and can submit again.",
  rejectConfirm: "Reject",
  noteLabel: "Note to the author",
  noteOptional: "Optional. The author sees it next to the case.",
  noteRequired: "Required: tell the author what to change.",
  approved: (id: string) => `${id} is public now.`,
  rejected: (id: string) => `${id} was sent back to its author.`,
  driftTitle: "The answers changed",
  driftBody: "Players already have progress on this case. Approving scores them against the new answer key.",
  driftConfirm: "Approve anyway",
};
export type ReviewStrings = typeof en;
export const TRv = defineStrings("review", en);
