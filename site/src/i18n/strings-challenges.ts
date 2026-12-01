import { defineStrings, formatNumber as num } from "./i18n";

// Strings for personal and class challenges (#183): home's streak, classes and guest cards, and the Classes section
// and rank note on My stats. Class names, case titles and usernames are never concatenated in here: the views put
// them in their own <bdi>.

const en = {
  // home: classes card
  classesTitle: "Your classes",
  allClasses: "All classes",
  classesFailed: "Couldn't load your classes.",
  moreClasses: (n: number): string => `${num(n)} more`,
  classPending: "Waiting for approval",
  noEvent: "No event scheduled",
  eventLive: "Live",
  eventUpcoming: "Upcoming",
  eventEnded: "Event ended",
  frozen: "Board frozen",
  caseToday: "Today",
  noCaseToday: "No case set for today",
  classDetailFailed: "Couldn't load this class.",
  // home: no classes
  ctaTitle: "Classes",
  ctaBody: "Play together with your group:",
  ctaAction: "Create or join a class",
  ctaPoint1: "A class board for your group",
  ctaPoint2: "Event nights with a shared countdown",
  ctaPoint3: "A case of the day your class picks",
  // home: streak card
  streakTitle: "Your streak",
  streakBest: (best: string): string => `Best: ${best}`,
  streakSafe: "You solved a stage today: your streak is safe.",
  streakKeep: "Solve a stage of any case today to keep it going.",
  streakStart: "Solve a stage of any case to start a streak.",
  nextTitle: "Next achievement",
  nextDays: (have: number, need: number): string => `${num(have)} of ${num(need)} days`,
  nextCases: (have: number, need: number): string => `${num(have)} of ${num(need)} cases`,
  allEarned: "You've earned every achievement.",
  achievementsLink: "All achievements",
  streakFailed: "Couldn't load your streak.",
  // home: guest card
  guestTitle: "Keep your progress",
  guestBody: "You're playing as a guest. Create an account to keep your progress, join classes and appear on the board:",
  guestPoint1: "Your progress moves to the account",
  guestPoint2: "Join your group's classes",
  guestPoint3: "Appear on the global board, if you want",
  // home: signed out
  play: "Play",
  // My stats
  statsClassesTitle: "Classes",
  statsClassesEmpty: "You're not in a class yet.",
  statsClassesGuest: "Guests can't join classes. Create an account to join one.",
  colClass: "Class",
  colRole: "Your role",
  colClassRank: "Class rank",
  colClassScore: "Class points",
  roleOwner: "Owner",
  roleAdmin: "Co-admin",
  roleMember: "Member",
  rolePending: "Waiting for approval",
  noClassPoints: "No points yet",
  rankNote: "Global board, opt-in",
  openLeaderboard: "Open the global leaderboard",
  upgradeNote: "Create an account to keep this progress, join classes and appear on the board.",
  classesRegion: "Your classes",
};
export type ChallengesStrings = typeof en;
export const TC = defineStrings("challenges", en);
