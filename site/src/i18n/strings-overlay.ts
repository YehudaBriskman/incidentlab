import { defineStrings } from "./i18n";

// Strings for the shared overlay primitives in lib/overlay.ts: dialogs, sheets, menus, toasts and banners.
// Names typed into a confirm are never concatenated in here: the dialog puts them in their own element.

const en = {
  close: "Close",
  cancel: "Cancel",
  confirm: "Confirm",
  dismiss: "Dismiss",
  toastCount: (n: number): string => `×${n}`,
  typeToConfirmBefore: "Type ",
  typeToConfirmAfter: " to confirm.",
  typedNameHint: "The button turns on once the text matches exactly.",
  toneSuccess: "Success:",
  toneInfo: "Info:",
  toneWarning: "Warning:",
  toneError: "Error:",
};
export type OverlayStrings = typeof en;
export const TV = defineStrings("overlay", en);
