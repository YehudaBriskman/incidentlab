// The first-run welcome (#332): shown once, after a sign-up made with the form (lib/welcome-flag.ts says when).
// A dialog from lib/overlay.ts (focus, Escape, ×, the focus trap and return all come from there): what a case is,
// the Explorer, hints that cost points, the class event, and the "Before you start" primers where a case has one.
// Skippable at any point; nothing in it is about a specific answer.
import { caseSummary } from "../content/load";
import { getLang, loadHebrew } from "../i18n/i18n";
import { TW } from "../i18n/strings-welcome";
import { h } from "../lib/dom";
import { showDialog } from "../lib/overlay";
import { PRIMERS, primerUrl } from "../lib/welcome-flag";

function item(title: string, body: string, extra: HTMLElement | null = null): HTMLElement {
  return h("li", { class: "welcome-item" }, h("h3", { class: "welcome-item-title" }, title), h("p", { class: "muted" }, body), extra);
}

/** Links to the primers of the cases this site lists (a primer for a case the catalog doesn't have is left out). */
function primerLinks(): HTMLElement | null {
  const lang = getLang();
  const links = Object.keys(PRIMERS).flatMap((id) => {
    const summary = caseSummary(id);
    const url = primerUrl(id, lang);
    if (summary === undefined || url === null) return [];
    return [
      h(
        "li",
        {},
        h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, TW().primerLink(summary.title), h("span", { class: "visually-hidden" }, ` ${TW().newTab}`)),
      ),
    ];
  });
  return links.length === 0 ? null : h("ul", { class: "welcome-primers" }, ...links);
}

/** Opens the welcome. Resolves when it closes (Start, Skip, Escape or ×). */
export async function openWelcome(): Promise<void> {
  if (getLang() === "he") await loadHebrew("more").catch(() => undefined); // its Hebrew is in the lazy group
  const t = TW();
  const body = h(
    "div",
    { class: "welcome" },
    h("p", { class: "welcome-lead" }, t.lead),
    h(
      "ol",
      { class: "welcome-list" },
      item(t.caseTitle, t.caseBody),
      item(t.explorerTitle, t.explorerBody),
      item(t.hintsTitle, t.hintsBody),
      item(t.eventTitle, t.eventBody),
      item(t.primerTitle, t.primerBody, primerLinks()),
    ),
  );
  await showDialog<"start" | "skip">({
    size: "lg",
    title: t.title,
    className: "welcome-dialog",
    body,
    closeButton: true,
    actions: [
      { value: "skip", label: t.skip, tone: "ghost" },
      { value: "start", label: t.start, tone: "primary", autofocus: true },
    ],
  }).result;
}
