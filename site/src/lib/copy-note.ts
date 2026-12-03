// The copy note (#336): when a player copies case text (the briefing, a question prompt, a Docs sheet), the
// clipboard gets the text, a blank line, the one-sentence policy for AI assistants and where the full one is, and
// a toast says so. Pasted into a chat assistant, the question then carries its own request to coach.
//
// - Only inside elements marked with markCopyNote(); commands, code and evidence lines (<pre>, <code>, the
//   Explorer) are never touched, so a grep pattern or a log line copies clean.
// - It never blocks a copy: anything unexpected (no clipboardData, an empty selection) leaves the browser's copy as is.
// - Nothing is sent or stored. The note is visible in what is pasted, and the Privacy page says it happens.
import { getLang } from "../i18n/i18n";
import { TAi } from "../i18n/strings-ai";
import { toast } from "./overlay";
import { withCopyNote } from "./ai-marks";

const ATTR = "data-copy-note";
/** Copies starting or ending in these stay as they are: commands, code, evidence. */
const EXEMPT = "pre, code, kbd, samp, input, textarea, [data-no-copy-note]";

/** Marks an element as case text whose copies carry the note. */
export function markCopyNote<E extends HTMLElement>(el: E): E {
  el.setAttribute(ATTR, "");
  installCopyNote();
  return el;
}

const elementOf = (node: Node | null): Element | null => (node === null ? null : node instanceof Element ? node : node.parentElement);

function onCopy(event: ClipboardEvent): void {
  try {
    const data = event.clipboardData;
    const selection = window.getSelection();
    if (data === null || selection === null || selection.isCollapsed || selection.rangeCount === 0) return;
    const start = elementOf(selection.anchorNode);
    const end = elementOf(selection.focusNode);
    const area = start?.closest(`[${ATTR}]`) ?? null;
    if (area === null || end?.closest(`[${ATTR}]`) !== area) return; // both ends inside one marked area
    if (start?.closest(EXEMPT) || end?.closest(EXEMPT)) return;
    const text = selection.toString();
    if (text.trim() === "") return;
    data.setData("text/plain", withCopyNote(text, getLang(), window.location.origin));
    event.preventDefault();
    toast({ tone: "info", text: TAi().copyToast });
  } catch {
    // leave the browser's own copy alone
  }
}

let installed = false;
function installCopyNote(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("copy", onCopy);
}
