// The About, Privacy, Terms of Use and accessibility statement pages (#225, #336): #/about, #/privacy, #/terms and
// #/accessibility. Static and bilingual: no API calls, so they cost
// nothing on the function budget. The copy lives in i18n/strings-pages.ts; the privacy statements there name the
// code they describe.
import "../pages.css";
import { h, type Child } from "../lib/dom";
import { likelySignedIn } from "../lib/session";
import { playNow } from "../lib/playNow";
import { TO } from "../i18n/strings-onboard";
import { T } from "../i18n/strings-player";
import { TS } from "../i18n/strings-shell";
import { buildLine } from "../components/buildLine";
import { TPg, privacySections } from "../i18n/strings-pages";
import { TAi, termsSections } from "../i18n/strings-ai";
import { AI_POLICY_PATH } from "../../shared/ai-policy";
import type { ViewResult } from "../shell/types";

const CONTENT_LICENCE_URL = "https://github.com/YehudaBriskman/incidentlab/blob/main/LICENSE-CONTENT.md";

const pageTitle = (title: string): string => `${title} · IncidentLab`;

function section(id: string, title: string, body: Child): HTMLElement {
  return h("section", { class: "info-section", "aria-labelledby": id }, h("h2", { id }, title), body);
}

/** The one primary action: a visitor plays now (a guest, into the start-here case); a player browses the cases. */
function callToAction(): HTMLElement {
  if (likelySignedIn()) return h("a", { class: "btn btn-primary btn-lg", href: "#/cases" }, TPg().browseCases);
  const button = h("button", { type: "button", class: "btn btn-primary btn-lg" }, TO().playNow);
  let busy = false;
  button.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    button.setAttribute("aria-disabled", "true");
    void playNow().finally(() => {
      busy = false;
      button.removeAttribute("aria-disabled");
    });
  });
  return h("div", { class: "info-cta" }, button, h("p", { class: "info-trust" }, TO().ctaNote));
}

function footLinks(here: "about" | "privacy" | "terms" | "accessibility"): HTMLElement {
  const sep = (): HTMLElement => h("span", { "aria-hidden": "true" }, " · ");
  const pages = [
    ["about", "#/about", TS().navAbout],
    ["privacy", "#/privacy", TS().navPrivacy],
    ["terms", "#/terms", TS().navTerms],
    ["accessibility", "#/accessibility", TS().a11yStatement],
  ] as const;
  const links = pages.filter(([id]) => id !== here).flatMap(([, href, label]) => [sep(), h("a", { href }, label)]);
  return h("p", { class: "info-links" }, links.slice(1));
}

export function aboutView(): ViewResult {
  document.title = pageTitle(TPg().aboutTitle);
  const learn = [
    [TO().learn1Title, TO().learn1Body],
    [TO().learn2Title, TO().learn2Body],
    [TO().learn3Title, TO().learn3Body],
  ] as const;
  const steps = [
    [T().step1Title, T().step1Body],
    [T().step2Title, T().step2Body],
    [T().step3Title, T().step3Body],
  ] as const;
  const main = h(
    "article",
    { class: "view info-page" },
    h("h1", {}, TPg().aboutTitle),
    h("p", { class: "info-lead" }, TPg().aboutLead),
    callToAction(),
    section("about-learn", TO().learnTitle, h("ul", { class: "info-list" }, learn.map(([title, body]) => h("li", {}, h("strong", {}, title), " ", body)))),
    section("about-how", TPg().howTitle, h("ol", { class: "info-list" }, steps.map(([title, body]) => h("li", {}, h("strong", {}, title), " ", body)))),
    section("about-who", TPg().whoTitle, h("p", {}, TPg().whoBody)),
    section("about-cost", TPg().costTitle, [h("p", {}, TPg().costBody), h("p", {}, h("a", { href: "#/privacy" }, TPg().aboutMore))]),
    section("about-ai", TAi().aboutAiTitle, h("p", {}, TAi().aboutAiBody, " ", h("a", { href: AI_POLICY_PATH }, TAi().termsAiNote))),
    footLinks("about"),
    buildLine("muted small"),
  );
  return { main };
}

export function privacyView(): ViewResult {
  document.title = pageTitle(TPg().privacyTitle);
  const main = h(
    "article",
    { class: "view info-page" },
    h("h1", {}, TPg().privacyTitle),
    h("p", { class: "info-lead" }, TPg().privacyLead),
    privacySections().map((s, i) => section(`privacy-${i}`, s.title, h("ul", { class: "info-list" }, s.items.map((item) => h("li", {}, item))))),
    footLinks("privacy"),
  );
  return { main };
}

/** The Terms of Use (#336): plain-language rules on answers, extraction, AI training and AI assistants. */
export function termsView(): ViewResult {
  document.title = pageTitle(TAi().termsTitle);
  const main = h(
    "article",
    { class: "view info-page" },
    h("h1", {}, TAi().termsTitle),
    h("p", { class: "info-lead" }, TAi().termsLead),
    termsSections().map((s, i) => section(`terms-${i}`, s.title, h("ul", { class: "info-list" }, s.items.map((item) => h("li", {}, item))))),
    h("p", {}, TAi().termsLicence, " ", h("a", { href: CONTENT_LICENCE_URL, rel: "noopener" }, TAi().termsLicenceLink), " · ", h("a", { href: AI_POLICY_PATH }, TAi().termsAiNote)),
    footLinks("terms"),
  );
  return { main };
}

/** The accessibility statement (IS 5568 / WCAG 2.2 AA), in the interface language only. */
export function accessibilityView(): ViewResult {
  const t = TPg();
  document.title = pageTitle(TS().a11yStatement);
  const list = (items: readonly string[]): HTMLElement => h("ul", { class: "info-list" }, items.map((item) => h("li", {}, item)));
  const main = h(
    "article",
    { class: "view info-page" },
    h("h1", {}, TS().a11yStatement),
    h("p", { class: "info-lead" }, t.a11yUpdated),
    section("a11y-scope", t.a11yScopeTitle, h("p", {}, t.a11yScopeBody)),
    section("a11y-standard", t.a11yStandardTitle, [
      h("p", {}, t.a11yStandardTarget),
      h("p", {}, h("strong", {}, t.a11yStatus), " ", t.a11yStatusNote),
    ]),
    section("a11y-done", t.a11yDoneTitle, list([t.a11yDone1, t.a11yDone2, t.a11yDone3, t.a11yDone4, t.a11yDone5, t.a11yDone6, t.a11yDone7])),
    section("a11y-gaps", t.a11yGapsTitle, list([t.a11yGap1, t.a11yGap2])),
    section("a11y-eval", t.a11yEvalTitle, h("p", {}, t.a11yEvalBody)),
    section("a11y-contact", t.a11yContactTitle, [
      h("p", {}, t.a11yContactBody),
      // TODO(owner): replace the placeholder below with a real, monitored accessibility contact address.
      h("p", {}, t.a11yContactEmail, " ", h("code", { lang: "en", dir: "ltr" }, "TODO: accessibility contact email")),
      h("p", {}, t.a11yReply),
      h("p", {}, t.a11yEscalate),
    ]),
    footLinks("accessibility"),
  );
  return { main };
}
