// The setup step of a case (F9, #281): a 2-3 line briefing lead, one action row (Open evidence, I'm ready), then
// step 1 the choice of path (the Evidence tab in the browser, or the zip and the Commands tab in a terminal), step 2
// the checklist, and the scoring rules. Sized to the reading column.
import type { ProgressView } from "../../shared/contract";
import { setupDone } from "../lib/api";
import { recoverFromWrite } from "../lib/errors";
import { handleAuthLoss } from "../lib/auth-loss";
import { h, html } from "../lib/dom";
import { bidiProse } from "../lib/bidi";
import { mdInline } from "../lib/markdown";
import { T } from "../i18n/strings-player";
import { TW } from "../i18n/strings-case";
import { T as TT } from "../i18n/strings-tools";
import { evidenceDoc } from "../components/evidenceDoc";
import { markCopyNote } from "../lib/copy-note";
import { errorMessage, inlineMd, prose, readPref, scoringRules, writePref, type CaseCtx } from "./caseParts";

export function renderSetup(ctx: CaseCtx, p: ProgressView): HTMLElement {
  const { c, ws, update } = ctx;
  const done = p.setupDoneAt !== null;
  // A 2-3 line lead (the briefing's opening, clamped by CSS) before the action row; the whole briefing one tap
  // away. The lead copies the first two paragraphs of the trusted, already rendered briefing.
  const full = markCopyNote(prose("prose", c.briefing)); // #336: copies of the briefing carry the note for AI assistants
  const opening = [...full.querySelectorAll(":scope > p")].slice(0, 2);
  const lead = markCopyNote(h("div", { class: "prose setup-lead" }, opening.map((para) => para.cloneNode(true))));
  const first = opening[0] ?? null;
  const briefing = h("details", { class: "briefing setup-briefing" }, h("summary", {}, TW().setupFullBriefing), full);
  briefing.addEventListener("toggle", () => {
    if (!briefing.open) writePref("briefingRead", "1");
  });

  const checklist = c.setupChecklist ?? [];
  const checks = checklist.map((item, i) => {
    const key = `check.${c.id}.${i}`;
    const box = h("input", { type: "checkbox", id: `chk-${i}`, checked: readPref(key) === "1" });
    box.addEventListener("change", () => writePref(key, box.checked ? "1" : "0"));
    return h("li", {}, h("label", { class: "check", for: `chk-${i}` }, box, inlineMd("span", item)));
  });

  const errorEl = h("p", { class: "form-error", role: "alert" });
  const ready = h("button", { type: "button", class: "btn btn-primary btn-lg" }, T().readyStart);
  ready.addEventListener("click", () => {
    ready.disabled = true;
    errorEl.textContent = "";
    setupDone(c.id)
      .then((next) => {
        writePref("briefingRead", "1");
        update(next);
      })
      .catch((err: unknown) => {
        if (handleAuthLoss(err)) return;
        const server = recoverFromWrite(err);
        if (server !== null) return update(server);
        errorEl.textContent = errorMessage(err);
        ready.disabled = false;
      });
  });
  const openEvidence = h("button", { type: "button", class: "btn btn-lg setup-open-evidence", onclick: () => ws.show("evidence", { focusTab: true }) }, TW().setupOpenEvidence);

  // One action row (open the evidence, then start), then step 1 is the choice of path: the browser path is the
  // Evidence tab, the terminal path the zip and the Commands tab. Nothing repeats.
  return h(
    "div",
    { class: "stage setup" },
    h("p", { class: "stage-kicker" }, T().setupKicker),
    h("h2", { class: "stage-goal", tabindex: "-1" }, T().setupGoal),
    first !== null ? lead : null,
    h("div", { class: "setup-actions" }, openEvidence, done ? h("p", { class: "done-note" }, T().setupComplete) : h("div", { class: "primary-action" }, ready)),
    done ? null : errorEl,
    briefing,
    h(
      "section",
      { class: "block setup-paths", "aria-labelledby": "setup-step-1" },
      h("h3", { id: "setup-step-1" }, TW().setupStep1),
      h(
        "div",
        { class: "paths" },
        h(
          "div",
          { class: "path-card" },
          h("h4", {}, TW().setupPathBrowser),
          h("p", { class: "muted" }, TW().setupPathBrowserBody),
          h(
            "details",
            { class: "quiet-details" },
            h("summary", {}, T().whatsInside(c.evidence.length)),
            h(
              "ul",
              { class: "file-list" },
              c.evidence.map((f) =>
                h(
                  "li",
                  {},
                  h("a", { class: "ev-link", href: `#/case/${encodeURIComponent(c.id)}?${new URLSearchParams({ tab: "evidence", f: f.path }).toString()}`, "aria-label": TW().evidenceOpen(f.path) }, h("code", { dir: "ltr" }, f.path)),
                  " ",
                  h("span", { class: "muted" }, `· ${f.format}`),
                  bidiProse(html("div", { class: "muted small" }, mdInline(f.description))),
                  f.doc !== undefined ? h("details", { class: "quiet-details ev-doc-details" }, h("summary", {}, TT().docSetupMore), evidenceDoc(f.doc)) : null,
                ),
              ),
            ),
          ),
        ),
        h(
          "div",
          { class: "path-card" },
          h("h4", {}, TW().setupPathTerminal),
          h("p", { class: "muted" }, TW().setupPathTerminalBody),
          h(
            "div",
            { class: "row-actions" },
            h("a", { class: "btn btn-sm", href: c.evidenceZip, download: true }, T().downloadBtn),
            h("button", { type: "button", class: "btn btn-sm", onclick: () => ws.show("commands", { focusTab: true }) }, TW().setupOpenCommands),
          ),
        ),
      ),
    ),
    checks.length > 0 ? h("section", { class: "block", "aria-labelledby": "setup-step-2" }, h("h3", { id: "setup-step-2" }, T().checklistHead), h("ul", { class: "checklist" }, checks)) : null,
    scoringRules(p),
  );
}
