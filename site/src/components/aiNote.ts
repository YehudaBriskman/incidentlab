// The visible note for AI assistants (#336). Under each question: a collapsed "Using an AI assistant?" with a
// one-line summary for people; open, it shows the short policy and the stage's `aiCoach` pointer (technique only,
// never the answer), and links the full note. Nothing is hidden text: a person reads the same words an AI does.
// Also the sign-up forms' Terms line.
import { h, html } from "../lib/dom";
import { bidiProse } from "../lib/bidi";
import { mdInline } from "../lib/markdown";
import { markCopyNote } from "../lib/copy-note";
import { TAi } from "../i18n/strings-ai";
import { AI_POLICY_PATH } from "../../shared/ai-policy";

export function aiNote(coach: string | undefined): HTMLElement {
  const t = TAi();
  const pointer = coach !== undefined && coach.trim() !== "" ? coach.trim() : null;
  const body = h(
    "div",
    { class: "ai-note-body" },
    h("p", { class: "ai-note-head" }, t.notePolicyHead),
    h("ul", { class: "ai-note-list" }, [t.notePolicy1, t.notePolicy2, t.notePolicy3, t.notePolicy4].map((line) => h("li", {}, line))),
    pointer !== null
      ? h("div", { class: "ai-note-stage" }, h("p", { class: "ai-note-head" }, t.noteStageHead), bidiProse(html("p", { class: "ai-note-coach" }, mdInline(pointer))))
      : null,
    h("p", {}, h("a", { href: AI_POLICY_PATH }, t.noteFull)),
  );
  // Copying from the note itself also carries the note: it is case text like the prompt above it.
  markCopyNote(body);
  return h(
    "details",
    { class: "quiet-details ai-note" },
    h("summary", {}, h("span", { class: "ai-note-title" }, t.noteSummary), " ", h("span", { class: "ai-note-line muted" }, t.noteSummaryLine)),
    body,
  );
}

/** "By creating an account you agree to the Terms of Use." (a new tab keeps what was typed in the form). */
export function termsLine(): HTMLElement {
  const t = TAi();
  return h(
    "p",
    { class: "muted small signup-terms" },
    t.signupTermsBefore,
    h("a", { href: "#/terms", target: "_blank", rel: "noopener" }, t.signupTermsLink),
    t.signupTermsAfter,
  );
}
