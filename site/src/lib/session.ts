// Client-side view of "who is signed in". The real session is the HttpOnly cookie; this module only
// caches the account the server reported, and tells listeners (the header menu, views) when it changes.
import { EMPTY_NOTICES, SessionResponseSchema } from "../../shared/contract";
import type { AccountView, Announcement, Notices, TodayResponse } from "../../shared/contract";
import { fetchSession, fetchToday, logout, markNoticesRead } from "./api";
import { forgetMyClasses } from "./class-api";
import { bringsClassNews } from "./notice-refresh";
import { FRESH_MS, clearAllSnapshots, createSnapshotCache, dropSnapshots } from "./snapshot-cache";
import { forgetOwnGains } from "./own-score";

type Listener = (account: AccountView | null) => void;

let current: AccountView | null = null;
/** False until the server has said who is signed in (a null `current` before that means "unknown"). */
let known = false;
let loaded: Promise<AccountView | null> | null = null;
/** From the last /api/session answer (#184): the account may have private cases (content/load.ts then asks for them). */
let privateCasesHint = false;
/** From the last /api/session answer (#228): the site announcement meant for this account (never on /api/event). */
let targetedAnnouncement: Announcement | null = null;
/** From the last /api/session answer (#233): the account's inbox. */
let notices: Notices = EMPTY_NOTICES;
const listeners = new Set<Listener>();
const extraListeners = new Set<() => void>();

/**
 * The last signed-in /api/session answer (#245), kept a minute in this tab's sessionStorage: a reload within the
 * minute asks no function call for it. Signed-out answers are never kept (a sign-in in another tab must show at
 * once), and signing in or out anywhere drops it (lib/snapshot-cache.ts, the epoch).
 */
const sessionSnapshot = createSnapshotCache({ name: "session", schema: SessionResponseSchema });
const SESSION_SLOT = "session";

export function onAccountChange(fn: Listener): void {
  listeners.add(fn);
}

/* The session cookie is HttpOnly, so until /api/me answers the page cannot know who is signed in. A one-character
   hint from the last answer ("1" signed in, "0" signed out; nothing personal) lets views lay out for the likely
   case at first paint instead of shifting when the answer arrives. No hint means a first visit: signed out. */
const HINT_KEY = "il.signedIn";
/**
 * What the signed-in frame showed last time (#237), so the nav and the case route lay out for it before /api/session
 * answers: "p" plays cases (an approved, settled player or guest: My stats, progress), "a" authors, "x" the
 * instructor. Roles only, nothing personal.
 */
const FRAME_KEY = "il.frame";
export type FrameHint = { readonly plays: boolean; readonly author: boolean; readonly admin: boolean };
const NO_FRAME: FrameHint = { plays: false, author: false, admin: false };

/** An approved, settled account that is not the instructor: it plays cases and has My stats. */
export function playsCases(account: AccountView | null): boolean {
  return account !== null && account.role !== "admin" && account.status === "approved" && !account.mustChangePassword;
}

function frameOf(account: AccountView | null): string {
  if (account === null) return "";
  return `${playsCases(account) ? "p" : ""}${account.role === "author" || account.role === "admin" ? "a" : ""}${account.role === "admin" ? "x" : ""}`;
}

function writeHint(account: AccountView | null): void {
  // The same signal settings-boot.js sets at first paint: CSS lays out the visitor's landing without the app rail (#295).
  document.documentElement.toggleAttribute("data-signed", account !== null);
  try {
    localStorage.setItem(HINT_KEY, account === null ? "0" : "1");
    localStorage.setItem(FRAME_KEY, frameOf(account));
  } catch {
    /* storage blocked: views fall back to the signed-out guess */
  }
}

/** The frame to lay out before the server has answered: the real account's once it has (see isAccountKnown). */
export function likelyFrame(): FrameHint {
  if (known) {
    const f = frameOf(current);
    return { plays: f.includes("p"), author: f.includes("a"), admin: f.includes("x") };
  }
  if (!likelySignedIn()) return NO_FRAME;
  try {
    const f = localStorage.getItem(FRAME_KEY) ?? "";
    return { plays: f.includes("p"), author: f.includes("a"), admin: f.includes("x") };
  } catch {
    return NO_FRAME;
  }
}

/** Best guess before the server answers; the real answer once it has (see isAccountKnown). */
export function likelySignedIn(): boolean {
  if (known) return current !== null;
  try {
    return localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAccount(account: AccountView | null): void {
  const previous = current;
  // Someone else (or no one) is signed in now: no copy of the last account's data may be shown (#245).
  if (known && current?.id !== account?.id) {
    clearAllSnapshots();
    forgetOwnGains();
  }
  // The same account, as the server now sees it (board opt-in, upgraded, approved, a new password): when its state
  // changed its other copies go; the session copy takes the new view.
  else if (known && account !== null && current !== null) {
    if (!sameAccount(account, current)) dropSnapshots();
    sessionSnapshot.write(SESSION_SLOT, { account, privateCases: privateCasesHint, announcement: targetedAnnouncement, notices });
  }
  current = account;
  if (account === null || account.id !== previous?.id) {
    // Another account (or none): its announcement and inbox are not this one's. A sign-in fetches them once.
    setExtras(null, EMPTY_NOTICES);
    if (account !== null && !applyingSession) void refreshExtras();
  }
  known = true;
  writeHint(account);
  loaded = Promise.resolve(account);
  for (const fn of listeners) fn(account);
}

export function cachedAccount(): AccountView | null {
  return current;
}

/** True once the signed-in account is known (so `cachedAccount() === null` really means signed out). */
export function isAccountKnown(): boolean {
  return known;
}

/** True for the instructor's session (username "admin" signed in with the ADMIN_KEY). */
export function isAdmin(account: AccountView | null = current): boolean {
  return account?.role === "admin";
}

/** True for a guest playing without an account (#176): it can play, and upgrade to keep its progress. */
export function isGuest(account: AccountView | null = current): boolean {
  return account?.kind === "guest";
}

function sameAccount(a: AccountView | null, b: AccountView | null): boolean {
  if (a === null || b === null) return a === b;
  return a.id === b.id && a.status === b.status && a.role === b.role && a.mustChangePassword === b.mustChangePassword && a.kind === b.kind;
}

/** Asks the server once per page load (or after `refresh`), unless a signed-in copy under a minute old answers (#245). */
export function loadAccount(refresh = false): Promise<AccountView | null> {
  if (!loaded || refresh) {
    const copy = refresh ? null : sessionSnapshot.peek(SESSION_SLOT);
    if (copy !== null && copy.ageMs < FRESH_MS && copy.value.account !== null) {
      const account = copy.value.account;
      privateCasesHint = copy.value.privateCases;
      if (!sameAccount(account, current)) {
        applyingSession = true; // the copy carries the announcement and inbox (#228, #233) too
        try {
          setAccount(account);
        } finally {
          applyingSession = false;
        }
      }
      setExtras(copy.value.announcement, copy.value.notices);
      known = true;
      writeHint(account);
      loaded = Promise.resolve(account);
      return loaded;
    }
    loaded = fetchSession().then(
      ({ account, privateCases, announcement, notices: inbox }) => {
        privateCasesHint = account !== null && privateCases;
        if (!sameAccount(account, current)) {
          applyingSession = true; // this answer carries the extras: setAccount must not ask again
          try {
            setAccount(account);
          } finally {
            applyingSession = false;
          }
        }
        // A join decided since the last copy of the inbox: my classes' copy is from before it (#233, #245).
        if (account !== null && bringsClassNews(sessionSnapshot.peek(SESSION_SLOT)?.value.notices ?? null, inbox)) forgetMyClasses();
        setExtras(account === null ? null : announcement, account === null ? EMPTY_NOTICES : inbox);
        // After setAccount, which drops every copy when the account is someone else's.
        if (account === null) sessionSnapshot.clear();
        else sessionSnapshot.write(SESSION_SLOT, { account, privateCases, announcement, notices: inbox });
        known = true;
        writeHint(account);
        return account;
      },
      (err: unknown) => {
        loaded = null; // network failure: try again next time
        throw err;
      },
    );
  }
  return loaded;
}

/* ---------- what the session call carries besides the account (#228, #233) ---------- */

/** True while a session answer is being applied (it brings its own extras). */
let applyingSession = false;

function setExtras(announcement: Announcement | null, inbox: Notices): void {
  if (announcement === targetedAnnouncement && inbox === notices) return;
  targetedAnnouncement = announcement;
  notices = inbox;
  for (const fn of extraListeners) fn();
}

/** After a sign-in: the new account's announcement and inbox, from one session call (no polling). */
async function refreshExtras(): Promise<void> {
  const forId = current?.id;
  try {
    const { account, privateCases, announcement, notices: inbox } = await fetchSession();
    if (account === null || account.id !== forId || current?.id !== forId) return;
    setExtras(announcement, inbox);
    sessionSnapshot.write(SESSION_SLOT, { account, privateCases, announcement, notices: inbox });
  } catch {
    /* the next page load brings them */
  }
}

/** Runs when the targeted announcement or the inbox changes. */
export function onSessionExtrasChange(fn: () => void): () => void {
  extraListeners.add(fn);
  return () => void extraListeners.delete(fn);
}

/** The site announcement meant for signed-in players or one of this account's classes, or null. */
export function sessionAnnouncement(): Announcement | null {
  return targetedAnnouncement;
}

/** The account's inbox from the last session answer. */
export function cachedNotices(): Notices {
  return notices;
}

/** "Mark all read": one request; the inbox then reads as the server answered. */
export async function markAllNoticesRead(): Promise<void> {
  const forId = current?.id;
  const inbox = await markNoticesRead();
  if (current === null || current.id !== forId) return;
  setExtras(targetedAnnouncement, inbox);
  // the kept session copy (#245) must not bring the old unread count back on the next page load
  sessionSnapshot.write(SESSION_SLOT, { account: current, privateCases: privateCasesHint, announcement: targetedAnnouncement, notices: inbox });
}

/** True when the last session answer said the account may have private cases to play (#184). */
export function mayHavePrivateCases(): boolean {
  return privateCasesHint;
}

export async function signOut(): Promise<void> {
  try {
    await logout();
  } finally {
    setAccount(null);
  }
}

let today: Promise<TodayResponse> | null = null;
let todayAt = 0;
/** A forced refresh within this window reuses the last answer (or the request still in flight). */
const TODAY_REUSE_MS = 10_000;
/** Today's scheduled case (cached for the page load; refreshed on demand). */
export function loadToday(refresh = false): Promise<TodayResponse> {
  // A cold home load asks twice in a row (top bar, then home's refresh): one request serves both.
  const fresh = today !== null && Date.now() - todayAt < TODAY_REUSE_MS;
  if (!today || (refresh && !fresh)) {
    todayAt = Date.now();
    today = fetchToday().catch((err: unknown) => {
      today = null;
      throw err;
    });
  }
  return today;
}
