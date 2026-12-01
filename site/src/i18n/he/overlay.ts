// Hebrew for strings-overlay.ts (#244): loaded only when the interface is in Hebrew (i18n.ts loadHebrew).
import type { OverlayStrings } from "../strings-overlay";


// Strings for the shared overlay primitives in lib/overlay.ts: dialogs, sheets, menus, toasts and banners.
// Names typed into a confirm are never concatenated in here: the dialog puts them in their own element.

export const he: OverlayStrings = {
  close: "סגירה",
  cancel: "ביטול",
  confirm: "אישור",
  dismiss: "סגירה",
  toastCount: (n: number): string => `×${n}`,
  typeToConfirmBefore: "הקלידו ",
  typeToConfirmAfter: " לאישור.",
  typedNameHint: "הכפתור יופעל כשהטקסט יתאים בדיוק.",
  toneSuccess: "הצלחה:",
  toneInfo: "מידע:",
  toneWarning: "אזהרה:",
  toneError: "שגיאה:",
};
