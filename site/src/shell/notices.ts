// In-app notices (#233): the Notifications list the account menu opens, with "Mark all read". The inbox comes with
// the session call (lib/session.ts), so opening this list makes no request; only "Mark all read" does (one POST).
// Every name in a notice (a class, a case title, a reviewer's note) was typed by someone: textContent and dir=auto.
import type { Notice } from "../../shared/contract";
import { getLang, locale } from "../i18n/i18n";
import { TN } from "../i18n/strings-notices";
import { h, setChildren } from "../lib/dom";
import { showDialog } from "../lib/overlay";
import { cachedNotices, markAllNoticesRead, onSessionExtrasChange } from "../lib/session";
import { settingsHref } from "../lib/settings-route";

/** What a notice says, and where it leads (null: nowhere to go). */
export function noticeText(n: Notice): { text: string; href: string | null; linkLabel: string | null } {
  const cls = n.className ?? TN().aClass;
  const title = n.caseTitle ?? n.caseId ?? TN().aCase;
  switch (n.kind) {
    case "class-join-approved":
      return { text: TN().joinApproved(cls), href: n.classId === null ? null : `#/class/${encodeURIComponent(n.classId)}`, linkLabel: TN().openClass };
    case "class-join-declined":
      return { text: TN().joinDeclined(cls), href: null, linkLabel: null };
    case "case-review-approved":
      return { text: TN().reviewApproved(title), href: "#/author", linkLabel: TN().openCases };
    case "case-review-rejected":
      return { text: TN().reviewRejected(title), href: "#/author", linkLabel: TN().openCases };
    case "author-access-granted":
      return { text: TN().authorGranted, href: "#/author", linkLabel: TN().openCases };
    case "author-access-declined":
      return { text: TN().authorDeclined, href: null, linkLabel: null };
    case "password-reset-approved":
      return { text: TN().resetApproved(n.className), href: settingsHref("security"), linkLabel: TN().openSettings };
    default:
      return { text: TN().unknownNotice, href: null, linkLabel: null };
  }
}

function when(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Intl.DateTimeFormat(locale(getLang()), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t);
}

function noticeItem(n: Notice): HTMLLIElement {
  const { text, href, linkLabel } = noticeText(n);
  return h(
    "li",
    { class: `notice-item${n.read ? "" : " is-unread"}`, "data-kind": n.kind },
    h(
      "div",
      { class: "notice-head" },
      n.read ? null : h("span", { class: "chip notice-new" }, TN().unread),
      h("time", { class: "notice-time", datetime: n.createdAt }, when(n.createdAt)),
    ),
    h("p", { class: "notice-text", dir: "auto" }, text),
    n.note === null || n.note === ""
      ? null
      : h("p", { class: "notice-note" }, h("span", { class: "notice-note-label" }, `${TN().noteLabel}: `), h("span", { dir: "auto" }, n.note)),
    href === null || linkLabel === null ? null : h("a", { class: "notice-link", href }, linkLabel),
  );
}

/** Opens the Notifications list (a modal dialog from lib/overlay.ts; links inside close it). */
export function openNotices(): void {
  const list = h("ul", { class: "notice-list" });
  const empty = h("p", { class: "muted notice-empty" }, TN().noticesEmpty);
  const status = h("p", { class: "small muted notice-status", role: "status" });
  const markBtn = h("button", { type: "button", class: "btn btn-sm notice-mark" }, TN().markAllRead);
  let busy = false;
  const draw = (): void => {
    const inbox = cachedNotices();
    setChildren(list, inbox.items.map(noticeItem));
    list.hidden = inbox.items.length === 0;
    empty.hidden = inbox.items.length > 0;
    markBtn.hidden = inbox.items.length === 0;
    markBtn.disabled = busy || inbox.unread === 0;
    markBtn.textContent = busy ? TN().marking : TN().markAllRead;
  };
  markBtn.addEventListener("click", () => {
    if (busy) return; // ignore repeats while the request is out
    busy = true;
    status.textContent = "";
    draw();
    markAllNoticesRead()
      .then(() => {
        status.textContent = TN().markedRead;
      })
      .catch(() => {
        status.textContent = TN().markFailed;
      })
      .finally(() => {
        busy = false;
        draw();
        if (markBtn.disabled) handle.el.querySelector<HTMLElement>(".ov-close")?.focus();
      });
  });
  const body = h("div", { class: "notice-body" }, h("div", { class: "notice-tools" }, markBtn, status), empty, list);
  const handle = showDialog({ size: "md", title: TN().notices, body, className: "notice-dialog", closeButton: true });
  draw();
  const stop = onSessionExtrasChange(draw);
  handle.result.then(stop, stop);
  handle.el.addEventListener("click", (ev) => {
    if (ev.target instanceof Element && ev.target.closest("a[href]") !== null) handle.close(null);
  });
}
