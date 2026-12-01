// UI strings for guest play (#176): the "Play as guest" choice on the sign-in gate, the guest banner, the
// account menu for a guest and the upgrade form (views/guest.ts).
import { defineStrings } from "./i18n";

const en = {
  choiceTitle: "Just want to play?",
  choiceBody: "Play as a guest: no account needed. Create one later to keep your progress.",
  playAsGuest: "Play as guest",
  // #223: the case gate leads with play; sign-in is the second choice
  gateTitle: "Play this case now",
  gateBody: "No account or email needed. You can create an account later and keep your progress.",
  playNow: "Play now, no sign-up",
  haveAccount: "Already have an account? Sign in",
  starting: "Starting…",
  startFailed: "Couldn't start a guest session. Try again.",
  rateLimited: "Too many guest sessions from this network right now. Sign up instead, or try again later.",
  guestName: "Guest",
  guestRole: "Guest, progress not saved to an account",
  bannerLabel: "Guest mode",
  bannerText: "You're playing as a guest. Your progress lives only in this browser, and guests idle for 30 days are deleted.",
  signIn: "Sign in",
  // asking at the right moments (#227): after a solved stage and on the debrief
  saveStageTitle: "Nice. Save this run?",
  saveDebriefTitle: "Keep this result",
  saveBody: "Guest progress lives only in this browser, and guests idle for 30 days are deleted. An account needs a username and a password, no email.",
  notNow: "Not now",
  // sign in and keep the guest's progress (#227)
  keepTitle: "Sign in and keep this progress",
  keepBody: "Your guest progress moves to your account. Where both played the same case, the further-along run stays, and no score goes down.",
  keepSubmit: "Sign in and keep progress",
  keeping: "Signing in…",
  kept: "Signed in. Your guest progress is on your account now.",
  joinedAfter: (name: string) => `You joined ${name}.`,
  requestedAfter: (name: string) => `You asked to join ${name}. You'll see it on your home page once it's approved.`,
  joinAfterFailed: "Couldn't join the class. Open its join link again.",
  createAccount: "Create account",
  upgradeTitle: "Create your account",
  upgradeBody: "Your guest progress moves to the new account. Guests are deleted after 30 days without play.",
  upgradeSubmit: "Create account",
  upgrading: "Creating…",
  cancel: "Cancel",
  upgraded: "Account created. Your progress is saved.",
  notGuest: "This session already has an account.",
  signOutTitle: "Sign out of guest mode?",
  signOutBody: "A guest can't sign back in: your progress in this session will be lost. Create an account to keep it.",
  signOutConfirm: "Sign out and lose progress",
  createFirst: "Create an account first",
};
export type GuestStrings = typeof en;
export const TGu = defineStrings("guest", en);
