// The invite panel (#230) on Manage › Members: the class code, the join link with Copy, the link's QR code, and a
// full-screen view of both for the projector. Shown first right after a class is created, and whenever the
// Members tab is open. The class name and code are text only; the QR code is drawn in the page
// (components/qrCode.ts), with the link itself always written beside it.
import { qrCode } from "../../components/qrCode";
import { getLang } from "../../i18n/i18n";
import { TC } from "../../i18n/strings-classes";
import { TCT } from "../../i18n/strings-class-tools";
import { isolateText } from "../../lib/bidi";
import { joinLink } from "../../lib/class-api";
import { copyButton, h, setChildren } from "../../lib/dom";
import { openDialog } from "../../lib/overlay";

export type InviteInfo = { readonly className: string; readonly joinCode: string; readonly joinMode: "code" | "approval"; readonly archived: boolean };

export type InvitePanel = { readonly el: HTMLElement; update(info: InviteInfo | null): void };

/** The large view for a projector: the QR code, the code and the link, nothing else. */
function openLarge(info: InviteInfo, link: string): void {
  void openDialog({
    size: "full",
    title: TCT().inviteLargeTitle(isolateText(info.className)),
    className: "invite-large",
    body: h(
      "div",
      { class: "invite-large-body" },
      qrCode(link, TCT().inviteQr(isolateText(info.className)), "qr-code invite-large-qr"),
      h("p", { class: "invite-large-code", dir: "ltr" }, info.joinCode),
      h("p", { class: "invite-large-link", dir: "ltr" }, link),
      h("p", { class: "muted" }, TCT().inviteLargeHint),
    ),
  });
}

export function createInvitePanel(): InvitePanel {
  const el = h("section", { class: "panel admin-panel class-invite", "aria-labelledby": "class-invite-title", hidden: true });
  let sig = "";
  function update(info: InviteInfo | null): void {
    el.hidden = info === null;
    if (info === null) return;
    const next = JSON.stringify([getLang(), info]);
    if (next === sig) return; // a poll redraws nothing here: focus stays on Copy
    sig = next;
    const link = joinLink(info.joinCode);
    const large = h("button", { type: "button", class: "btn btn-sm btn-ghost", "data-testid": "invite-large" }, TCT().inviteShowLarge);
    large.addEventListener("click", () => openLarge(info, link));
    setChildren(
      el,
      h("h2", { class: "admin-h2", id: "class-invite-title" }, TCT().inviteTitle),
      info.archived
        ? h("p", { class: "muted small" }, TCT().inviteArchived)
        : h(
            "div",
            { class: "invite-body" },
            h("figure", { class: "invite-qr" }, qrCode(link, TCT().inviteQr(isolateText(info.className)))),
            h(
              "div",
              { class: "invite-text" },
              h("p", { class: "muted small invite-hint" }, TCT().inviteHint),
              h(
                "div",
                { class: "invite-field" },
                h("span", { class: "admin-label", id: "invite-code-label" }, TCT().inviteCode),
                h(
                  "div",
                  { class: "class-share" },
                  h("code", { class: "invite-code", dir: "ltr", "aria-labelledby": "invite-code-label", "data-testid": "invite-code" }, info.joinCode),
                  copyButton(() => info.joinCode, TC().copyCode),
                ),
              ),
              h(
                "div",
                { class: "invite-field" },
                h("span", { class: "admin-label", id: "invite-link-label" }, TCT().inviteLink),
                h(
                  "div",
                  { class: "class-share" },
                  h("code", { class: "admin-share-url invite-link", dir: "ltr", "aria-labelledby": "invite-link-label", "data-testid": "invite-link" }, link),
                  copyButton(() => link, TC().copyLink),
                ),
              ),
              h("p", { class: "muted small" }, info.joinMode === "approval" ? TCT().inviteModeApproval : TCT().inviteModeCode),
              h("div", { class: "invite-actions" }, large),
            ),
          ),
    );
  }
  return { el, update };
}
