// Asking a guest to save at the right moments (#227): one inline card right after a solved stage and on the
// debrief, where the run has just shown its value. Elsewhere the guest banner (shell/frame.ts) is the only, quiet
// prompt. "Not now" hides the after-a-stage card for the rest of the browser session; the debrief always asks.
import { TGu } from "../i18n/strings-guest";
import { h } from "../lib/dom";
import { cachedAccount, isGuest } from "../lib/session";
import { openGuestUpgrade, openKeepProgress } from "../shell/frame";

const SNOOZE_KEY = "il.guestSave.snoozed";

function snoozed(): boolean {
  try {
    return window.sessionStorage.getItem(SNOOZE_KEY) === "1";
  } catch {
    return false;
  }
}

function snooze(): void {
  try {
    window.sessionStorage.setItem(SNOOZE_KEY, "1");
  } catch {
    /* storage blocked: the card just hides on this page */
  }
}

/** The save card for a guest, or null for everyone else (and after "Not now" on a stage). */
export function guestSaveCard(moment: "stage" | "debrief"): HTMLElement | null {
  if (!isGuest(cachedAccount())) return null;
  if (moment === "stage" && snoozed()) return null;
  const id = `guest-save-${moment}`;
  const create = h("button", { type: "button", class: "btn btn-sm" }, TGu().createAccount);
  create.addEventListener("click", openGuestUpgrade);
  const keep = h("button", { type: "button", class: "btn btn-sm btn-ghost" }, TGu().keepTitle);
  keep.addEventListener("click", openKeepProgress);
  const card = h(
    "section",
    { class: "guest-save", "aria-labelledby": id },
    h("h3", { id, class: "guest-save-title" }, moment === "stage" ? TGu().saveStageTitle : TGu().saveDebriefTitle),
    h("p", { class: "guest-save-body" }, TGu().saveBody),
    h("div", { class: "guest-save-actions" }, create, keep),
  );
  if (moment === "stage") {
    const later = h("button", { type: "button", class: "link-btn small guest-save-later" }, TGu().notNow);
    later.addEventListener("click", () => {
      snooze();
      // Focus would fall to <body>: hand it to the stage's next step (the result's Continue), or the stage itself.
      const next = card.closest(".stage")?.querySelector<HTMLElement>(".btn-primary") ?? null;
      card.remove();
      next?.focus();
    });
    card.append(later);
  }
  return card;
}
