// My classes (#/classes) and the shareable join link (#/join/<code>), #182, rebuilt for first-time visitors in #226.
// - Signed out: sign-in and sign-up links (the join link leads with sign-up on the spot, then joins).
// - Guests: classes need an account, so they get the guest upgrade dialog (views/guest.ts).
// - Accounts: the classes table (role and status chips, a pending state), "Create class" in a dialog (lib/overlay)
//   and "Join with a code". Pending, rejected and forced-password accounts go through the account gate first.
// Class names are admin-authored: they are rendered as text only. Nothing here polls.
import "../classes.css";
import { ClassNameSchema, normalizeClassCode, type AccountView, type ClassInvite, type ClassSummary } from "../../shared/contract";
import { dataTable, type Column } from "../components/dataTable";
import { formActions, formField, type FormField } from "../components/formLayout";
import { pageHeader } from "../components/pagePanel";
import { TC } from "../i18n/strings-classes";
import { ApiError } from "../lib/api";
import { cachedMyClasses, createClass, formatClassCode, joinClass, lookupClass } from "../lib/class-api";
import { h, setChildren, type Child } from "../lib/dom";
import { showDialog, toast } from "../lib/overlay";
import { clearPendingJoin, readPendingJoin, savePendingJoin } from "../lib/pendingJoin";
import { playNow, startHereHref } from "../lib/playNow";
import { isAdmin, isGuest, loadAccount, onAccountChange } from "../lib/session";
import { openGuestUpgrade, openKeepProgress } from "../shell/frame";
import { routeParts } from "../shell/nav";
import type { ViewResult } from "../shell/types";
import { withApprovedAccount } from "./auth";
import { delayed, routeSkeleton, tableSkeleton } from "../shell/skeleton";
import { brandLoader } from "../components/brand";
import { classEventPhase } from "../lib/challenges";
import { serverNow } from "../lib/event";
import { caseSummary, catalogReady } from "../content/load";
import { fmtInt, relativeIn } from "./manage/format";

/** Class pages re-render when the account changes under them (a guest upgrades, a sign-out elsewhere). */
let watching = false;
function watchAccount(): void {
  if (watching) return;
  watching = true;
  let last: string | null | undefined;
  onAccountChange((account) => {
    const key = account === null ? null : `${account.id}:${account.kind}:${account.status}`;
    if (key === last) return;
    last = key;
    const section = routeParts()[0];
    if (section === "classes" || section === "join") window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

/** The status chips of one class in a list: pending request, archived, or the role. */
export function classChips(c: ClassSummary): HTMLElement[] {
  const m = c.membership;
  const out: HTMLElement[] = [];
  if (m === null) out.push(h("span", { class: "chip pill-info" }, TC().roleSiteAdmin));
  else if (m.status === "pending") out.push(h("span", { class: "chip pill-warning" }, TC().statusPending));
  else out.push(h("span", { class: m.role === "admin" ? "chip pill-info" : "chip" }, m.isOwner ? TC().roleOwner : m.role === "admin" ? TC().roleAdmin : TC().roleMember));
  if (c.status === "archived") out.push(h("span", { class: "chip chip-muted" }, TC().statusArchived));
  return out;
}

const canManage = (c: ClassSummary): boolean => c.membership === null || (c.membership.role === "admin" && c.membership.status === "active");
const classHref = (id: string, sub = ""): string => `#/class/${encodeURIComponent(id)}${sub}`;
const titleOf = (caseId: string): string => caseSummary(caseId)?.title ?? caseId;

// ---- the list's cells (#241) ----

/** Owner, co-admin, member (or the site admin, who manages every class without a membership). */
function roleChip(c: ClassSummary): HTMLElement {
  const m = c.membership;
  if (m === null) return h("span", { class: "chip pill-info" }, TC().roleSiteAdmin);
  return h("span", { class: m.role === "admin" ? "chip pill-info" : "chip" }, m.isOwner ? TC().roleOwner : m.role === "admin" ? TC().roleAdmin : TC().roleMember);
}
const roleRank = (c: ClassSummary): number => (c.membership === null ? 0 : c.membership.isOwner ? 1 : c.membership.role === "admin" ? 2 : 3);

/** Waiting for approval, archived or active: text on a tinted pill, never colour alone. */
function statusChip(c: ClassSummary): HTMLElement {
  if (c.membership?.status === "pending") return h("span", { class: "chip pill-warning" }, TC().statusPending);
  if (c.status === "archived") return h("span", { class: "chip chip-muted" }, TC().statusArchived);
  return h("span", { class: "chip" }, TC().statusActive);
}
const statusRank = (c: ClassSummary): number => (c.membership?.status === "pending" ? 1 : c.status === "archived" ? 2 : 0);

/** The class event: live (info, with when it ends), upcoming (with when it starts), over, or none. */
function eventCell(c: ClassSummary, now: number): Child {
  const ev = c.glance?.event;
  const phase = classEventPhase(ev, now);
  if (ev === undefined || phase.kind === "none") return "—";
  const name = ev.name.trim() === "" ? null : h("bdi", { class: "class-event-name" }, ev.name);
  const pill =
    phase.kind === "live"
      ? h("span", { class: "status-pill is-event-live" }, TC().eventLive)
      : phase.kind === "before"
        ? h("span", { class: "status-pill is-event-upcoming" }, TC().eventUpcoming)
        : h("span", { class: "status-pill is-event-ended" }, TC().eventOver);
  const when =
    phase.kind === "live" && ev.endsAt !== null
      ? TC().eventEndsIn(relativeIn(ev.endsAt, now))
      : phase.kind === "before" && ev.startsAt !== null
        ? TC().eventStartsIn(relativeIn(ev.startsAt, now))
        : null;
  return h("span", { class: "class-event-cell" }, pill, name === null ? null : [" ", name], when === null ? null : h("span", { class: "muted small class-event-when" }, when));
}
/** Live first, then upcoming (soonest first), then over, then none. */
function eventRank(c: ClassSummary, now: number): number | null {
  const phase = classEventPhase(c.glance?.event, now);
  if (phase.kind === "live") return 0;
  if (phase.kind === "before") return 1 + phase.msLeft / 1e13;
  if (phase.kind === "over") return 2;
  return null;
}

/** A centred message card: signed out, guest, a join result. */
function noteCard(opts: { title: Child; body: Child; actions?: Child; tone?: "warning" | "danger"; titleId?: string }): HTMLElement {
  const id = opts.titleId ?? "class-note-title";
  return h(
    "section",
    { class: `class-note${opts.tone ? ` is-${opts.tone}` : ""}`, "aria-labelledby": id },
    h("h2", { id, class: "class-note-title", tabindex: "-1" }, opts.title),
    h("div", { class: "class-note-body" }, opts.body),
    opts.actions ? h("div", { class: "class-note-actions" }, opts.actions) : null,
  );
}

function signedOutCard(): HTMLElement {
  return noteCard({
    title: TC().signedOutTitle,
    body: h("p", {}, TC().signedOutBody),
    actions: [h("a", { class: "btn btn-primary", href: "#/login" }, TC().signIn), h("a", { class: "btn", href: "#/signup" }, TC().signUp)],
  });
}

function guestCard(): HTMLElement {
  const btn = h("button", { type: "button", class: "btn btn-primary" }, TC().signUp);
  btn.addEventListener("click", openGuestUpgrade);
  return noteCard({ title: TC().guestTitle, body: h("p", {}, TC().guestBody), actions: btn });
}

// ---- #/classes -------------------------------------------------------------------------------------------

export function classesView(): ViewResult {
  const main = h("div", { class: "view classes-page" });
  // A dashboard: the page fills the content area and the class list scrolls inside its card.
  return { main, layout: "fit", start: () => renderClasses(main) };
}

/** "How classes work": three short steps beside the join form. */
function aboutCard(): HTMLElement {
  return h(
    "section",
    { class: "class-card classes-about", "aria-labelledby": "classes-about-title" },
    h("header", { class: "class-card-head" }, h("h2", { id: "classes-about-title", class: "class-card-title" }, TC().aboutTitle)),
    h("ol", { class: "class-steps" }, [TC().aboutStep1, TC().aboutStep2, TC().aboutStep3].map((step) => h("li", {}, step))),
  );
}

function renderClasses(root: HTMLElement): void {
  watchAccount();
  document.title = `${TC().classesTitle} · IncidentLab`;
  const createBtn = h("button", { type: "button", class: "btn btn-primary", hidden: true }, TC().createClass);
  const header = pageHeader({ title: TC().classesTitle, meta: TC().classesIntro, actions: createBtn, id: "classes-title" });
  const body = h("div", { class: "classes-body" }, routeSkeleton("classes", { headless: true })); // #237
  setChildren(root, header, body);

  void loadAccount().then(
    (account) => {
      // Visitors (#221): what classes are, next to how to sign in or sign up for one.
      if (account === null) return setChildren(body, h("div", { class: "classes-grid" }, signedOutCard(), h("div", { class: "classes-side" }, aboutCard())));
      if (isGuest(account)) return setChildren(body, guestCard());
      // Pending, rejected and forced-password accounts see the gate's screens; the site admin may manage classes.
      withApprovedAccount(body, TC().classesTitle, (a) => showList(a), { onAdmin: () => showList(account) });
    },
    () => setChildren(body, h("p", { class: "muted", role: "alert" }, TC().loadFailed)),
  );

  function showList(account: AccountView): void {
    createBtn.hidden = false;
    createBtn.onclick = () => openCreateDialog();
    const listBody = h("div", { class: "classes-list-body", "aria-live": "polite" });
    const countEl = h("span", { class: "muted small" });
    const listPanel = h(
      "section",
      { class: "class-card classes-list", "aria-labelledby": "classes-list-title" },
      h("header", { class: "class-card-head" }, h("h2", { id: "classes-list-title", class: "class-card-title" }, TC().myClasses, " ", countEl)),
      isAdmin(account) ? h("p", { class: "muted small class-card-note" }, TC().adminNote) : null,
      listBody,
    );
    setChildren(body, h("div", { class: "classes-grid" }, listPanel, h("div", { class: "classes-side" }, joinCard(isAdmin(account), () => void load()), aboutCard())));
    void load();

    async function load(): Promise<void> {
      setChildren(listBody, delayed(h("div", { class: "sk" }, brandLoader(TC().loading, { cls: "sk-loader" }), tableSkeleton(3, 3))));
      try {
        // A copy under a minute old answers at once; an older one shows while the server is asked (#245). The
        // catalog names today's case (#241); a catalog failure only leaves the id on screen.
        const show = (classes: readonly ClassSummary[]): void => {
          countEl.textContent = `(${classes.length})`;
          drawList(classes);
        };
        const [classes] = await Promise.all([cachedMyClasses(account.id, undefined, show), catalogReady.catch(() => undefined)]);
        show(classes);
      } catch (err: unknown) {
        const retry = h("button", { type: "button", class: "btn btn-sm" }, TC().retry);
        retry.addEventListener("click", () => void load());
        setChildren(listBody, h("div", { class: "class-card-note", role: "alert" }, h("p", {}, TC().loadFailed, " ", errText(err)), retry));
      }
    }

    function drawList(classes: readonly ClassSummary[]): void {
      if (classes.length === 0) {
        setChildren(listBody, h("p", { class: "muted class-card-note class-empty" }, TC().noClasses));
        return;
      }
      // #241: the list answers what the home card does, and more: who is in, what is on today, the event, the owner.
      const now = serverNow();
      const columns: Column<ClassSummary>[] = [
        {
          id: "name",
          header: TC().colClass,
          rowHeader: true,
          className: "col-class",
          cell: (c) => h("a", { href: classHref(c.id), class: "class-link", dir: "auto", title: c.name }, c.name),
          sortValue: (c) => c.name.toLowerCase(),
        },
        { id: "role", header: TC().colRole, cell: (c) => roleChip(c), sortValue: (c) => roleRank(c) },
        {
          id: "members",
          header: TC().colMembers,
          numeric: true,
          cell: (c) => (c.memberCount === undefined ? "—" : h("span", { title: TC().membersTip }, fmtInt(c.memberCount))),
          sortValue: (c) => c.memberCount ?? null,
          sortFirst: "desc",
        },
        {
          id: "today",
          header: TC().colToday,
          cell: (c) => {
            const id = c.glance?.today.caseId ?? null;
            return id === null ? "—" : h("a", { href: `#/case/${encodeURIComponent(id)}`, class: "class-case-link hit-link" }, h("bdi", {}, titleOf(id)));
          },
          sortValue: (c) => (c.glance?.today.caseId ? titleOf(c.glance.today.caseId).toLowerCase() : null),
        },
        { id: "event", header: TC().colEvent, cell: (c) => eventCell(c, now), sortValue: (c) => eventRank(c, now) },
        {
          id: "owner",
          header: TC().colOwner,
          cell: (c) => (c.membership === null || c.ownerName === undefined ? "—" : c.ownerName === null ? TC().roleSiteAdmin : h("bdi", {}, c.ownerName)),
          sortValue: (c) => (c.ownerName === undefined ? null : (c.ownerName ?? "").toLowerCase()),
        },
        { id: "status", header: TC().colStatus, cell: (c) => statusChip(c), sortValue: (c) => statusRank(c) },
        {
          id: "actions",
          header: TC().manage,
          headerHidden: true,
          className: "col-actions",
          cell: (c) => (canManage(c) ? h("a", { class: "btn btn-sm btn-ghost", href: classHref(c.id, "/manage"), "aria-label": TC().manageClass(c.name) }, TC().manage) : null),
        },
      ];
      setChildren(listBody, dataTable({ urlKey: "classes", columns, rows: classes, labelledBy: "classes-list-title", className: "classes-table", stackOnPhone: true, initialSort: { id: "name", dir: "asc" } }).element);
    }

    function openCreateDialog(): void {
      const name: FormField = formField({
        label: TC().nameLabel,
        help: TC().nameHelp,
        input: h("input", { id: "class-name", name: "class-name", class: "input", type: "text", maxlength: "60", required: true, autocomplete: "off", dir: "auto" }),
      });
      const formError = h("p", { class: "form-error", role: "alert" });
      const submit = h("button", { type: "submit", class: "btn btn-primary" }, TC().createClass);
      const cancel = h("button", { type: "button", class: "btn btn-ghost" }, TC().cancel);
      const form = h("form", { class: "class-form", novalidate: true }, h("p", { class: "muted" }, TC().createBody), name.nodes, formError, formActions(submit, cancel));
      const handle = showDialog({ title: TC().createTitle, body: form, size: "sm", closeButton: true, initialFocus: () => name.input, returnFocus: () => createBtn });
      cancel.addEventListener("click", () => handle.close(null));
      let busy = false;
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        if (busy) return;
        formError.textContent = "";
        const parsed = ClassNameSchema.safeParse(name.input.value);
        if (!parsed.success) {
          name.setError(name.input.value.trim() === "" ? TC().nameRequired : TC().nameTooLong);
          name.input.focus();
          return;
        }
        name.setError(null);
        busy = true;
        submit.setAttribute("aria-disabled", "true");
        submit.textContent = TC().creating;
        createClass(parsed.data)
          .then((created) => {
            handle.close(null);
            toast({ tone: "success", text: TC().created(created.name) });
            window.location.hash = classHref(created.id, "/manage");
          })
          .catch((err: unknown) => {
            busy = false;
            submit.removeAttribute("aria-disabled");
            submit.textContent = TC().createClass;
            // The limit is the one error people will meet: say it at the field, with the number.
            if (err instanceof ApiError && err.code === "class-limit") {
              name.setError(TC().classLimit);
              name.input.focus();
              return;
            }
            formError.textContent = err instanceof ApiError && err.isRateLimited ? TC().createRateLimited : errText(err);
            submit.focus();
          });
      });
    }
  }
}

/** "Join with a code": the code field and the result of the last try. */
/** `joined`: after a join attempt, so the list shows the new class (the write dropped the shared copy, #245). */
function joinCard(siteAdmin: boolean, joined: () => void): HTMLElement {
  const code: FormField = formField({
    label: TC().codeLabel,
    help: TC().joinBody,
    input: h("input", {
      id: "class-code",
      name: "class-code",
      class: "input mono class-code-input",
      type: "text",
      maxlength: "64",
      required: true,
      autocomplete: "off",
      autocapitalize: "characters",
      spellcheck: "false",
      dir: "ltr",
      placeholder: "ABCDE-FGHJK",
    }),
  });
  const submit = h("button", { type: "submit", class: "btn" }, TC().joinSubmit);
  const result = h("div", { class: "class-join-result" });
  const form = h("form", { class: "class-form", novalidate: true }, code.nodes, formActions(submit));
  let busy = false;
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (busy) return;
    const value = normalizeClassCode(code.input.value);
    if (value === "") {
      code.setError(TC().codeRequired);
      code.input.focus();
      return;
    }
    code.setError(null);
    busy = true;
    submit.setAttribute("aria-disabled", "true");
    submit.textContent = TC().joining;
    void attemptJoin(value).then((card) => {
      busy = false;
      submit.removeAttribute("aria-disabled");
      submit.textContent = TC().joinSubmit;
      setChildren(result, card);
      card.querySelector<HTMLElement>(".class-note-title")?.focus();
      joined();
    });
  });
  return h(
    "section",
    { class: "class-card classes-join", "aria-labelledby": "classes-join-title" },
    h("header", { class: "class-card-head" }, h("h2", { id: "classes-join-title", class: "class-card-title" }, TC().joinTitle)),
    h("div", { class: "class-card-pad" }, siteAdmin ? h("p", { class: "muted small" }, TC().adminJoin) : form, result),
  );
}

/** Joins (or asks to join) and returns the card that says what happened. */
async function attemptJoin(code: string): Promise<HTMLElement> {
  try {
    const joined = await joinClass(code);
    // Never a dead end (#226): playing is the next step, joined or waiting.
    if (joined.membership?.status === "pending") {
      const all = h("a", { class: "btn btn-ghost", href: "#/classes" }, TC().allClasses);
      return noteCard({ title: TC().waitingTitle, body: h("p", {}, withName(TC().waitingBody, joined.name)), actions: [startLink(TC().startMeanwhile, true), all], tone: "warning" });
    }
    const open = h("a", { class: "btn", href: classHref(joined.id) }, TC().openClass);
    return noteCard({ title: withName(TC().joinedTitle, joined.name), body: h("p", {}, TC().joinedBody), actions: [startLink(TC().startPlaying, true), open] });
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      if (err.status === 404) return noteCard({ title: TC().unknownTitle, body: h("p", {}, TC().unknownBody), tone: "danger" });
      if (err.code === "class-full") return noteCard({ title: TC().fullTitle, body: h("p", {}, TC().fullBody), tone: "danger" });
      if (err.code === "guest") return guestCard();
      if (err.code === "admin") return noteCard({ title: TC().joinPageTitle, body: h("p", {}, TC().adminJoin) });
      if (err.isRateLimited) return noteCard({ title: TC().joinPageTitle, body: h("p", {}, TC().joinRateLimited(Math.max(1, Math.ceil((err.retryAfterSeconds ?? 60) / 60)))), tone: "warning" });
    }
    return noteCard({ title: TC().joinPageTitle, body: h("p", {}, TC().joinFailed(errText(err))), tone: "danger" });
  }
}

const errText = (err: unknown): string => (err instanceof Error ? err.message : TC().unknownError);
/** A sentence with a class name in it, the name isolated in a <bdi> (it may run the other direction). */
const withName = (template: (name: string) => string, name: string): Child[] => {
  const [before = "", after = ""] = template("\u0000").split("\u0000");
  return [before, h("bdi", {}, name), after];
};

// ---- #/join/<code> ---------------------------------------------------------------------------------------
// The join link's landing (#226). Most people who open it have never visited, so it leads with what they were
// invited to (the class and its owner, from the public lookup) and with creating an account, which joins at once.
// A visitor may play as a guest first: the code waits in this browser and the join runs when the guest gets an
// account (lib/pendingJoin.ts). A signed-in player joins in one click. An approval-mode class ends on "Waiting for
// approval" with "Start playing meanwhile", never on a dead end.

type Lookup = { readonly kind: "found"; readonly invite: ClassInvite } | { readonly kind: "unknown" } | { readonly kind: "unavailable" };

/** One lookup per code per page load: a language switch or an account change re-renders without a new call. */
const lookups = new Map<string, Promise<Lookup>>();
function lookup(code: string): Promise<Lookup> {
  let found = lookups.get(code);
  if (found === undefined) {
    found = lookupClass(code).then(
      (invite): Lookup => ({ kind: "found", invite }),
      (err: unknown): Lookup => {
        lookups.delete(code); // a failed lookup (offline, rate limited) is tried again next time
        return err instanceof ApiError && err.status === 404 ? { kind: "unknown" } : { kind: "unavailable" };
      },
    );
    lookups.set(code, found);
  }
  return found;
}

/**
 * A join that should run as soon as the account is ready: the visitor signed up or in on this page, or a guest
 * upgraded from it. The page renders twice around a sign-in (the gate's own continue and the account-change
 * re-render), so both share one join call.
 */
let autoJoin: { code: string; result: Promise<HTMLElement> | null } | null = null;

function joinOnce(code: string): Promise<HTMLElement> {
  const pending = autoJoin;
  if (pending === null || pending.code !== code) return attemptJoin(code);
  pending.result ??= attemptJoin(code).finally(() => {
    window.setTimeout(() => {
      if (autoJoin === pending) autoJoin = null;
    }, 3000);
  });
  return pending.result;
}

export function joinView(rawCode: string): ViewResult {
  const main = h("div", { class: "view classes-page" });
  return { main, start: () => renderJoin(main, normalizeClassCode(rawCode).slice(0, 64)) };
}

/** "Start playing": the start-here case (lib/playNow.ts), or the catalog until that is known. */
function startLink(label: string, primary: boolean): HTMLAnchorElement {
  const link = h("a", { class: primary ? "btn btn-primary" : "btn", href: "#/cases" }, label);
  void startHereHref().then(
    (href) => link.setAttribute("href", href),
    () => undefined,
  );
  return link;
}

/** What the link invites to: the class, who runs it and the code, as the page's h1 (shown once). */
function inviteHeader(code: string, invite: ClassInvite | null): HTMLElement {
  const codeText = h("span", { class: "mono join-code", dir: "ltr" }, formatClassCode(code));
  if (invite === null) {
    return h("header", { class: "join-invite" }, h("h1", { id: "join-title", class: "join-invite-title" }, TC().joinPageTitle), h("p", { class: "join-invite-meta" }, TC().inviteCode, " ", codeText));
  }
  const by: Child = invite.ownerName === null ? TC().invitedBySite : [TC().invitedBy, " ", h("bdi", { class: "join-owner" }, invite.ownerName)];
  return h(
    "header",
    { class: "join-invite" },
    h("p", { class: "eyebrow" }, TC().inviteKicker),
    h("h1", { id: "join-title", class: "join-invite-title" }, h("bdi", {}, invite.name)),
    h("p", { class: "join-invite-meta" }, by, h("span", { class: "join-sep", "aria-hidden": "true" }, " · "), h("span", { class: "join-code-line" }, TC().inviteCode, " ", codeText)),
  );
}

function renderJoin(root: HTMLElement, code: string): void {
  watchAccount();
  document.title = `${TC().joinPageTitle} · IncidentLab`;
  const body = h("div", { class: "classes-body is-narrow join-landing" }, h("p", { class: "muted" }, TC().loading));
  setChildren(root, body);
  void Promise.all([loadAccount(), lookup(code)]).then(
    ([account, found]) => {
      if (found.kind === "unknown") {
        const card = noteCard({ title: TC().unknownTitle, body: h("p", {}, TC().unknownBody), tone: "danger", actions: h("a", { class: "btn", href: "#/classes" }, TC().allClasses) });
        setChildren(body, inviteHeader(code, null), card);
        return;
      }
      const invite = found.kind === "found" ? found.invite : null;
      if (invite !== null) document.title = `${invite.name} · ${TC().joinPageTitle} · IncidentLab`;
      const gate = h("div", { class: "join-gate" });
      if (account !== null && isGuest(account)) return setChildren(body, inviteHeader(code, invite), guestJoinCard(code, invite));
      // Signed out: the sign-up form (sign-in one link away), then the account joins as soon as it is ready.
      if (account === null) autoJoin = { code, result: null };
      const guestFirst = account === null ? guestFirstCard(code, invite) : null;
      setChildren(body, inviteHeader(code, invite), gate, guestFirst);
      withApprovedAccount(
        gate,
        TC().joinPageTitle,
        (ready) => {
          guestFirst?.remove();
          // A guest who upgraded from this page chose to join it.
          const saved = readPendingJoin();
          if (saved !== null && saved.code === code) {
            clearPendingJoin();
            if (autoJoin?.code !== code) autoJoin = { code, result: null };
          }
          if (autoJoin?.code === code) return void showJoinResult(gate, joinOnce(code));
          setChildren(gate, joinConfirmCard(code, ready, gate));
        },
        {
          signedOutMode: "sign-up",
          signInTitle: TC().joinSignIn,
          titleTag: "h2",
          // Sign-up carries the code (#204) without asking for it again: the new account joins at once.
          inviteCode: code,
          joinLanding: { signUpTitle: TC().joinSignUpTitle, signUpHelp: TC().joinSignUpHelp },
          onAdmin: () => setChildren(gate, noteCard({ title: TC().joinPageTitle, body: h("p", {}, TC().adminJoin), actions: h("a", { class: "btn", href: "#/classes" }, TC().allClasses) })),
        },
      );
    },
    () => setChildren(body, h("p", { class: "muted", role: "alert" }, TC().loadFailed)),
  );
}

function showJoinResult(host: HTMLElement, result: Promise<HTMLElement>): void {
  setChildren(host, h("p", { class: "muted", role: "status" }, TC().joining));
  void result.then((card) => {
    // The same card may be shown by both renders around a sign-in: the newest page takes it.
    setChildren(host, card);
    card.querySelector<HTMLElement>(".class-note-title")?.focus();
  });
}

/** A signed-in player: who they join as, and the one button. */
function joinConfirmCard(code: string, account: AccountView, host: HTMLElement): HTMLElement {
  const button = h("button", { type: "button", class: "btn btn-primary btn-lg" }, TC().joinThisClass);
  button.addEventListener("click", () => {
    button.setAttribute("aria-disabled", "true");
    showJoinResult(host, attemptJoin(code));
  });
  return h(
    "section",
    { class: "class-note join-confirm", "aria-label": TC().joinThisClass },
    h("p", { class: "join-as" }, TC().joinAs, " ", h("bdi", { class: "join-as-name" }, account.username)),
    h("div", { class: "class-note-actions" }, button),
  );
}

/** Below the sign-up form: play now, join when the account exists. */
function guestFirstCard(code: string, invite: ClassInvite | null): HTMLElement {
  const button = h("button", { type: "button", class: "btn btn-lg" }, TC().guestFirst);
  let busy = false;
  button.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    button.setAttribute("aria-disabled", "true");
    savePendingJoin({ code, name: invite?.name ?? null });
    void playNow().then((ok) => {
      busy = false;
      button.removeAttribute("aria-disabled");
      if (!ok) clearPendingJoin();
    });
  });
  return h(
    "section",
    { class: "class-note join-guest-first", "aria-labelledby": "join-guest-first-title" },
    h("h2", { id: "join-guest-first-title", class: "class-note-title" }, TC().guestFirstTitle),
    h("div", { class: "class-note-body" }, h("p", {}, TC().guestFirstBody)),
    h("div", { class: "class-note-actions" }, button),
  );
}

/** A guest on the join link: an account joins the class, and the guest's progress comes along either way. */
function guestJoinCard(code: string, invite: ClassInvite | null): HTMLElement {
  const remember = (): void => savePendingJoin({ code, name: invite?.name ?? null });
  const create = h("button", { type: "button", class: "btn btn-primary" }, TC().signUp);
  create.addEventListener("click", () => {
    remember();
    openGuestUpgrade();
  });
  const keep = h("button", { type: "button", class: "btn btn-ghost" }, TC().keepProgress);
  keep.addEventListener("click", () => {
    remember();
    openKeepProgress();
  });
  return noteCard({ title: TC().guestJoinTitle, body: h("p", {}, TC().guestJoinBody), actions: [create, keep], titleId: "join-guest-title" });
}
