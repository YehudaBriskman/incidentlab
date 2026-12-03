// A case's item in the global nav, under Cases (#281): just the case, so the nav names where the player is. The
// stages, the Evidence and the Commands are the case workspace's own stepper and tabs, and the breadcrumb is the
// one way back. The instructor also gets "Present" (views/present.ts).
import type { Case } from "../../shared/case";
import { h } from "../lib/dom";
import { cachedAccount, isAdmin } from "../lib/session";
import { TR } from "../i18n/strings-present";
import { navSubLink } from "../shell/nav";
import type { NavSection } from "../shell/types";

export type CasePage = "case" | "present";

/** `c` needs only the id and title: the router draws it from the catalog while the case loads (#237). */
export function createCaseNav(c: Pick<Case, "id" | "title">, page: CasePage): NavSection {
  const base = `#/case/${encodeURIComponent(c.id)}`;
  const content = h(
    "ul",
    { class: "nav-sub-list" },
    h("li", {}, navSubLink(base, { label: c.title, bdi: true, icon: "investigation", current: page === "case" ? "page" : null })),
    // the instructor presents the case to the class (views/present.ts)
    isAdmin(cachedAccount()) ? h("li", {}, navSubLink(`${base}/present`, { label: TR().present, icon: "present", current: page === "present" ? "page" : null })) : null,
  );
  // The list is named by the case title it holds; no separate heading repeats it.
  content.setAttribute("aria-label", c.title);
  return { under: "cases", label: c.title, content, titled: false };
}
