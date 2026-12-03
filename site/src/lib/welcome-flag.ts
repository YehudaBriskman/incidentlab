// The first-run welcome's state (#332), DOM-free so node:test can check it. Accounts have no stored preference
// that fits, so it lives in this browser's localStorage, per account id: "pending" from a sign-up made with the
// form until the welcome opens, then "seen". Another browser never shows it (it never saw the sign-up).

/** The storage this needs (localStorage, or a stub in tests); null when storage is blocked. */
export type FlagStore = Pick<Storage, "getItem" | "setItem">;

const key = (accountId: string): string => `il.welcome.${accountId}`;

export function markWelcomePending(store: FlagStore | null, accountId: string): void {
  try {
    store?.setItem(key(accountId), "pending");
  } catch {
    /* storage full or blocked: no welcome */
  }
}

/** True once, for an account that signed up here and hasn't seen the welcome: marks it seen at the same time. */
export function takeWelcome(store: FlagStore | null, accountId: string): boolean {
  try {
    if (store?.getItem(key(accountId)) !== "pending") return false;
    store.setItem(key(accountId), "seen");
    return true;
  } catch {
    return false;
  }
}

/** Is the welcome waiting for this account (without taking it)? */
export function welcomePending(store: FlagStore | null, accountId: string): boolean {
  try {
    return store?.getItem(key(accountId)) === "pending";
  } catch {
    return false;
  }
}

/**
 * Cases with a "Before you start" primer in docs/primers/ (spoiler-free, safe to publish). Linked to the file on
 * GitHub until the site renders primers itself. `he`: the case has a Hebrew primer too.
 */
export const PRIMERS: Readonly<Record<string, { he: boolean }>> = {
  "who-deleted-prod": { he: true },
};

const PRIMER_BASE = "https://github.com/YehudaBriskman/incidentlab/blob/main/docs/primers/";

/** The primer's GitHub address in the reader's language (English when there is no Hebrew one); null when none. */
export function primerUrl(caseId: string, lang: "en" | "he"): string | null {
  const primer = PRIMERS[caseId];
  if (primer === undefined) return null;
  return `${PRIMER_BASE}${encodeURIComponent(caseId)}${lang === "he" && primer.he ? ".he" : ""}.md`;
}
