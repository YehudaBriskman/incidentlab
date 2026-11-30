// Client-side view of "who is signed in". The real session is the HttpOnly cookie; this module only
// caches the account the server reported, and tells listeners (the header menu, views) when it changes.
import type { AccountView, TodayResponse } from "../../shared/contract";
import { fetchSession, fetchToday, logout } from "./api";

type Listener = (account: AccountView | null) => void;

let current: AccountView | null = null;
/** False until the server has said who is signed in (a null `current` before that means "unknown"). */
let known = false;
let loaded: Promise<AccountView | null> | null = null;
/** From the last /api/session answer (#184): the account may have private cases (content/load.ts then asks for them). */
let privateCasesHint = false;
const listeners = new Set<Listener>();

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
  current = account;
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

/** Asks the server once per page load (or after `refresh`). */
export function loadAccount(refresh = false): Promise<AccountView | null> {
  if (!loaded || refresh) {
    loaded = fetchSession().then(
      ({ account, privateCases }) => {
        privateCasesHint = account !== null && privateCases;
        if (!sameAccount(account, current)) setAccount(account);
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
