// UI strings for the class tools (#230, #231, #232, #283, #284): the invite panel with its QR code, approve all,
// the class admin extras (admins on the board, ownership transfer, the results export), the class context on home,
// the catalog and the case page, and the one event clock in the top bar.
import { defineStrings } from "./i18n";
import { plural } from "../lib/plural";

const en = {
  // invite panel (#230)
  inviteTitle: "Invite students",
  inviteHint: "Students scan the QR code or open the link, then sign in or create an account to join.",
  inviteCode: "Class code",
  inviteLink: "Join link",
  inviteQr: (name: string) => `QR code of the join link for ${name}`,
  inviteModeCode: "Anyone with the code joins at once.",
  inviteModeApproval: "Students who join wait for your approval under Requests to join.",
  inviteShowLarge: "Show full screen",
  inviteLargeTitle: (name: string) => `Join ${name}`,
  inviteLargeHint: "Scan the code, or go to the link and type the class code.",
  inviteArchived: "This class is archived: it takes no new members.",
  // approve all (#230)
  approveAll: (n: number) => `Approve all (${n})`,
  approveSelected: (n: number) => `Approve selected (${n})`,
  selectRequest: (name: string) => `Select ${name}`,
  selectAllRequests: "Select all requests",
  approving: "Approving…",
  approvedOne: (name: string) => `${name} approved.`,
  approvedSome: (n: number, missed: number) =>
    missed === 0 ? plural("en", n, { one: "# student approved.", other: "# students approved." }) : `${n} approved; ${missed} had already left or been handled.`,
  refresh: "Refresh",
  refreshing: "Refreshing…",
  updatedAt: (time: string) => `Updated ${time}`,
  autoRefresh: "Checks for new students every 20 seconds while this page is open.",
  // the event's case (B-05): one step for "tonight's event is case X"
  eventCase: "Case for this event",
  eventCaseNone: "No case set",
  eventCaseHelp: "Saving makes it the class's case of the day on the event's date and keeps it among the assigned cases, so students are sent to it and the board counts it.",
  eventCaseUnassigned: (title: string) => `${title} is not among the assigned cases yet: saving adds it.`,
  startNowWith: (title: string) => `Start now with ${title} (60 min)`,
  // admins on the board (#232)
  boardAdminsTitle: "Admins on the class board",
  boardAdminsHelp: "Off by default: you and your co-admins can play a case without ranking or taking the class's first bloods.",
  boardAdminsLabel: "Rank class admins on the class board",
  boardAdminsOn: "Class admins now rank on the class board.",
  boardAdminsOff: "Class admins are off the class board.",
  // ownership transfer (#232)
  transferTitle: "Transfer ownership",
  transferHelp: "Hand the class to a co-admin. You stay a co-admin, and you can leave the class afterwards.",
  transferLabel: "New owner",
  transferNone: "Only a co-admin can take over. Make a member a co-admin on the Members tab first.",
  transferPick: "Choose a co-admin",
  transferButton: "Transfer",
  transferConfirmTitle: (user: string, cls: string) => `Make ${user} the owner of ${cls}?`,
  transferConfirmBody: "They can then archive the class and change roles. Only they can give it back.",
  transferConfirm: (user: string) => `Make ${user} the owner`,
  transferring: "Transferring…",
  transferDone: (user: string) => `${user} owns the class now.`,
  transferLimit: "They already own as many classes as they may. They can archive one first.",
  // results export (#232)
  exportTitle: "Export results",
  exportHelp: "A CSV with every member's class score per case, by the class board's rules. Download it before you archive the class.",
  exportButton: "Download results (CSV)",
  // the event freeze, for a class (#232)
  freezeHelpClass: "From this moment the class board and the projector show the standings as of the freeze.",
  announcementHelpClass: "Shown to this class's members on their home page and the class page. Leave empty for none.",
  freezeBodyClass: "The class board and the projector keep showing the standings from this moment. Students keep playing.",
  unfreezeBodyClass: "The class board and the projector show live standings again, including everything since the freeze.",
  // leaving (#232)
  leaveBody: "You leave the class board; your own progress stays. To come back you need the class code again, and if the class asks for approval, an admin has to approve you again.",
  // Manage during an event (#284)
  eventLive: "Class event",
  watchLive: "Watch live",
  editEvent: "Edit event",
  // home, the catalog and the case page (#231)
  forClass: "For",
  classToday: "Today",
  announcement: "Announcement",
  assigned: "Assigned",
  assignedBy: (names: string) => `Assigned in ${names}`,
  // the top bar's event chip (#283)
  chipClass: "Class",
  chipSite: "Site event",
  chipClassFull: (cls: string, name: string, when: string) => [`Class event: ${cls}`, name, when].filter((p) => p !== "").join(" · "),
  chipSiteFull: (name: string, when: string) => ["Site event", name, when].filter((p) => p !== "").join(" · "),
};
export type ClassToolsStrings = typeof en;
export const TCT = defineStrings("class-tools", en);
