// The class members panel (#182): KPI tiles, the requests to join (approve or decline), the password reset
// requests a class admin may vouch for (#254), and the members table with a per-row actions menu (promote, demote,
// remove). It is the class counterpart of manage/members.ts: class
// members carry a username and a membership only (never an account's stats), so it has its own columns, and its
// `api` has no password reset and no account delete: class admins never get either (docs/API.md, the
// permission matrix). Which actions a row offers comes from lib/class-permissions.ts; the server checks again.
// Built on the same host (views/manage/host.ts): confirms, row menus, the banner and the foldable tiles.
import { TC } from "../../i18n/strings-classes";
import { TCT } from "../../i18n/strings-class-tools";
import { getLang } from "../../i18n/i18n";
import type { ClassMember, ClassResetRequest, ClassRole } from "../../../shared/contract";
import { dataTable, type Column } from "../../components/dataTable";
import { statGrid } from "../../components/statGrid";
import { h, setChildren } from "../../lib/dom";
import { toast, type MenuItem } from "../../lib/overlay";
import { memberActions, type ClassCaller } from "../../lib/class-permissions";
import { fmtInt, formatDateTime, ms, relativeAgo } from "./format";
import { NARROW_QUERY, setTilesSummary, type ManageHost, type Slot } from "./host";
import { headWithHint, tile, tipped } from "./ui";
import { formatTimeOfDay } from "../../lib/time";

export type ClassMembersApi = {
  approve(accountId: string): Promise<ClassMember>;
  /** #230: every pending request (no ids), or only these, in one call. */
  approveMany(accountIds?: readonly string[]): Promise<{ approved: readonly ClassMember[]; skipped: readonly string[] }>;
  /** Removes a member, or declines a request. */
  remove(accountId: string): Promise<void>;
  setRole(accountId: string, role: ClassRole): Promise<ClassMember>;
  /** "I know this student" for a password reset request (#254). Never sets or shows a password. */
  vouch(accountId: string): Promise<ClassResetRequest>;
};

export type ClassMembersOptions = {
  host: ManageHost;
  /** The members, pending requests included (null before the first load). */
  members: Slot<readonly ClassMember[] | null>;
  api: ClassMembersApi;
  /** Who is managing (decides which actions each row offers). */
  caller(): ClassCaller;
  /** The class's member limit (the tile's context line). */
  memberLimit(): number | null;
  /** How people join (a tile): with the code at once, or with approval. */
  joinMode(): "code" | "approval" | null;
  /** Whether co-admins are ranked on the class board (the class setting, #232); false when unknown. */
  boardIncludesAdmins?(): boolean;
  /** Open password reset requests of active members (#254); null before the first load or when it failed. */
  resetRequests: Slot<readonly ClassResetRequest[] | null>;
  /** #230: the invite panel (link, code, QR), shown first on the tab. */
  invite?: HTMLElement;
  /** #230: reload the members now (the Refresh button). */
  onRefresh?(): void;
  /** When the members were last loaded (ms), whether a load runs, and whether the tab refreshes them on its own. */
  refreshState?(): { readonly at: number | null; readonly loading: boolean; readonly auto: boolean };
};

export type ClassMembersPanel = {
  /** The tiles, the requests and the members table, in page order. */
  sections(): HTMLElement[];
  render(): void;
};

export function roleChip(m: Pick<ClassMember, "role" | "isOwner"> & { readonly banned?: boolean }): HTMLElement {
  const role = m.isOwner ? h("span", { class: "chip pill-info" }, TC().roleOwner) : m.role === "admin" ? h("span", { class: "chip pill-info" }, TC().roleAdmin) : h("span", { class: "chip" }, TC().roleMember);
  if (m.banned !== true) return role;
  // B-17: why the student cannot sign in (the site owner's ban; the reason stays with the owner)
  return h("span", { class: "class-role-cell" }, role, " ", h("span", { class: "chip pill-danger", title: TC().bannedHelp }, TC().banned));
}

export function createClassMembersPanel(opts: ClassMembersOptions): ClassMembersPanel {
  const { host } = opts;
  /** In-flight row actions by account id (their rows show as busy). */
  const busy = new Set<string>();
  let now = Date.now();

  const tilesEl = statGrid([], "admin-tiles");
  tilesEl.id = "class-member-tiles";
  const tiles = host.foldableTiles(tilesEl);
  const requestsEl = h("div", { class: "admin-table-wrap" });
  const tableEl = h("div", { class: "admin-table-wrap" });
  const countEl = h("span", { class: "muted small" });
  const requestCountEl = h("span", { class: "muted small" });
  const resetEl = h("div", { class: "admin-table-wrap" });
  const resetCountEl = h("span", { class: "muted small" });
  // Shown only while there is a request: most classes never have one.
  const resetPanel = h(
    "section",
    { class: "panel admin-panel class-requests-panel class-reset-panel", "aria-labelledby": "class-reset-title", hidden: true },
    h("h2", { class: "admin-h2", id: "class-reset-title", tabindex: "-1" }, TC().resetTitle, " ", resetCountEl),
    h("p", { class: "muted small" }, TC().resetHint),
    resetEl,
  );
  const vouching = new Set<string>();
  /** Requests ticked for "Approve selected" (#230). */
  const selected = new Set<string>();
  let bulkBusy = false;
  const bulkStatusEl = h("p", { class: "small class-bulk-status", role: "status" });
  const approveAllBtn = h("button", { type: "button", class: "btn btn-primary btn-sm", "data-testid": "approve-all" });
  const approveSelBtn = h("button", { type: "button", class: "btn btn-sm", "data-testid": "approve-selected" });
  const selectAll = h("input", { type: "checkbox", id: "class-req-all" });
  const selectAllLabel = h("label", { class: "check class-req-all", for: "class-req-all" }, selectAll, h("span", {}, TCT().selectAllRequests));
  const bulkBar = h("div", { class: "class-bulk", hidden: true }, selectAllLabel, approveSelBtn, approveAllBtn);
  const refreshBtn = h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-testid": "members-refresh" }, TCT().refresh);
  const refreshedEl = h("span", { class: "muted small" });
  const autoEl = h("span", { class: "muted small" }, TCT().autoRefresh);
  const refreshBar = h("div", { class: "class-refresh" }, refreshBtn, refreshedEl, autoEl);
  refreshBtn.addEventListener("click", () => {
    if (refreshBtn.getAttribute("aria-disabled") !== "true") opts.onRefresh?.();
  });

  /** Approve all (no ids) or the ticked ones; the board purge and the audit happen once, on the server. */
  async function approveBulk(ids: readonly string[] | undefined): Promise<void> {
    if (bulkBusy) return;
    bulkBusy = true;
    const pendingIds = (opts.members.get() ?? []).filter((m) => m.status === "pending").map((m) => m.accountId);
    const affected = ids ?? pendingIds;
    for (const id of affected) busy.add(id);
    render();
    try {
      const res = await opts.api.approveMany(ids);
      for (const m of res.approved) {
        patch(m.accountId, m);
        selected.delete(m.accountId);
      }
      // Skipped ids were decided elsewhere meanwhile: reload to show where they are now.
      if (res.skipped.length > 0) opts.onRefresh?.();
      bulkStatusEl.textContent = TCT().approvedSome(res.approved.length, res.skipped.length);
      host.setBanner(null);
    } catch (err: unknown) {
      host.showActionError(err);
      host.refresh();
    } finally {
      bulkBusy = false;
      for (const id of affected) busy.delete(id);
      render();
    }
  }
  approveAllBtn.addEventListener("click", () => void approveBulk(undefined));
  approveSelBtn.addEventListener("click", () => {
    if (selected.size > 0) void approveBulk([...selected]);
  });
  selectAll.addEventListener("change", () => {
    const pending = (opts.members.get() ?? []).filter((m) => m.status === "pending");
    selected.clear();
    if (selectAll.checked) for (const m of pending) selected.add(m.accountId);
    render();
  });

  const nameCell = (m: ClassMember): HTMLElement => {
    const self = m.accountId === opts.caller().accountId;
    return h("span", { class: "player-name", dir: "auto" }, m.username, self ? h("span", { class: "muted small" }, ` (${TC().you})`) : null);
  };
  const joinedCell = (m: ClassMember): HTMLElement => tipped(h("span", {}, relativeAgo(m.joinedAt, now)), formatDateTime(m.joinedAt));

  /** Replaces one member in the list (after approve or a role change), or drops it (after remove). */
  function patch(accountId: string, next: ClassMember | null): void {
    const list = opts.members.get();
    if (!list) return;
    opts.members.set(next === null ? list.filter((m) => m.accountId !== accountId) : list.map((m) => (m.accountId === accountId ? next : m)));
  }

  async function run(m: ClassMember, action: () => Promise<ClassMember | null>): Promise<void> {
    busy.add(m.accountId);
    render();
    try {
      patch(m.accountId, await action());
      host.setBanner(null);
    } catch (err: unknown) {
      host.showActionError(err);
      host.refresh();
    } finally {
      busy.delete(m.accountId);
      render();
    }
  }

  /**
   * B-18: one approve says so in the requests' status line (Approve all already did) and moves focus to the next
   * request's Approve button, or to the requests heading when none is left (the clicked row is gone).
   */
  async function approve(m: ClassMember): Promise<void> {
    const order = (opts.members.get() ?? []).filter((x) => x.status === "pending").map((x) => x.accountId);
    await run(m, () => opts.api.approve(m.accountId));
    if (roleStatus(m.accountId) !== "active") return;
    bulkStatusEl.textContent = TCT().approvedOne(m.username);
    const at = order.indexOf(m.accountId);
    const nextId = [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].find((id) => roleStatus(id) === "pending");
    const next = nextId === undefined ? null : requestsEl.querySelector<HTMLElement>(`.class-request[data-id="${nextId}"] .class-req-approve`);
    const heading = host.container.querySelector<HTMLElement>("#class-requests-title");
    (next ?? (heading?.isConnected === true && heading.offsetParent !== null ? heading : host.container.querySelector<HTMLElement>("#class-members-title")))?.focus();
  }
  const roleStatus = (accountId: string): ClassMember["status"] | null => opts.members.get()?.find((x) => x.accountId === accountId)?.status ?? null;
  const setRole = (m: ClassMember, role: ClassRole): Promise<void> => run(m, () => opts.api.setRole(m.accountId, role));

  /**
   * B-03: a role change says what it does to the class board. Promoting asks first (the student leaves the
   * board unless the class ranks its admins), and either change ends with a toast; promoting offers Undo.
   */
  function askPromote(m: ClassMember, returnKey: string): void {
    const ranked = opts.boardIncludesAdmins?.() === true;
    void host
      .askConfirm({
        title: TC().makeAdminTitle(m.username),
        body: ranked ? TC().makeAdminBodyRanked : TC().makeAdminBody,
        confirmLabel: TC().makeAdminConfirm(m.username),
        cancelLabel: TC().cancel,
        tone: "primary",
        returnFocus: () => host.menuTriggerEl(returnKey) ?? host.container.querySelector<HTMLElement>("#class-members-title"),
      })
      .then(async (ok) => {
        if (!ok) return;
        await setRole(m, "admin");
        if (roleOf(m.accountId) !== "admin") return;
        toast({
          tone: "success",
          text: ranked ? TC().madeAdminRanked(m.username) : TC().madeAdmin(m.username),
          action: { label: TC().undo, run: () => void demote(m) },
        });
      });
  }

  async function demote(m: ClassMember): Promise<void> {
    await setRole(m, "member");
    if (roleOf(m.accountId) === "member") toast({ tone: "success", text: TC().madeMember(m.username) });
  }

  const roleOf = (accountId: string): ClassRole | null => opts.members.get()?.find((x) => x.accountId === accountId)?.role ?? null;

  /** Remove (or decline) asks first; the confirm stays busy until the call settles. */
  function askRemove(m: ClassMember, returnKey: string): void {
    const pending = m.status === "pending";
    void host
      .askConfirm({
        title: pending ? TC().declineTitle(m.username) : TC().removeTitle(m.username),
        body: pending ? TC().declineBody : TC().removeBody,
        confirmLabel: pending ? TC().declineConfirm(m.username) : TC().removeConfirm(m.username),
        cancelLabel: TC().cancel,
        busyLabel: TC().removing,
        tone: "danger",
        run: async () => {
          await opts.api.remove(m.accountId);
          patch(m.accountId, null);
        },
        returnFocus: () => host.menuTriggerEl(returnKey) ?? host.container.querySelector<HTMLElement>("#class-members-title"),
      })
      .then(() => render());
  }

  function menuItems(m: ClassMember): MenuItem[] {
    const key = `cm:${m.accountId}`;
    const items: MenuItem[] = [];
    for (const action of memberActions(opts.caller(), m)) {
      if (action === "promote") items.push({ label: TC().makeAdmin, run: () => askPromote(m, key) });
      if (action === "demote") items.push({ label: TC().makeMember, run: () => void demote(m) });
      if (action === "remove") items.push({ label: TC().remove, tone: "danger", run: () => askRemove(m, key) });
    }
    return items;
  }

  function actionsCell(m: ClassMember): HTMLElement | null {
    if (menuItems(m).length === 0) return null;
    const btn = host.menuButton(TC().actionsFor(m.username), `cm:${m.accountId}`, () => menuItems(m));
    if (busy.has(m.accountId)) btn.setAttribute("aria-disabled", "true");
    return btn;
  }

  const columns: Column<ClassMember>[] = [
    { id: "name", header: TC().colMember, rowHeader: true, className: "col-name", cell: nameCell, sortValue: (m) => m.username.toLowerCase() },
    { id: "role", header: TC().colRole, cell: roleChip, sortValue: (m) => (m.isOwner ? 0 : m.role === "admin" ? 1 : 2) },
    { id: "joined", header: TC().colJoined, className: "col-seen muted", cell: joinedCell, sortValue: (m) => ms(m.joinedAt), sortFirst: "desc" },
    { id: "actions", header: TC().colActions, headerHidden: true, className: "col-actions", cell: actionsCell },
  ];
  const sig = (m: ClassMember): string => JSON.stringify([getLang(), m, busy.has(m.accountId), relativeAgo(m.joinedAt, now), memberActions(opts.caller(), m)]);
  const card = (m: ClassMember): HTMLLIElement =>
    h(
      "li",
      { class: "acct-card class-member-card", "data-id": m.accountId },
      h("div", { class: "pc-head" }, nameCell(m), actionsCell(m)),
      h("p", { class: "ac-facts" }, roleChip(m), " ", h("span", { class: "muted small" }, relativeAgo(m.joinedAt, now))),
    );
  const table = dataTable<ClassMember>({
    urlKey: "members",
    columns,
    rows: [],
    rowKey: (m) => m.accountId,
    rowSig: sig,
    labelledBy: "class-members-title",
    className: "admin-table class-members-table",
    wrapClass: "admin-dt",
    initialSort: { id: "role", dir: "asc" },
    cards: { query: NARROW_QUERY, build: card, className: "acct-cards", labelledBy: "class-members-title" },
  });

  function requestRow(m: ClassMember): HTMLLIElement {
    const isBusy = busy.has(m.accountId);
    const can = memberActions(opts.caller(), m);
    const approveBtn = h("button", { type: "button", class: "btn btn-sm class-req-approve", "aria-disabled": isBusy ? "true" : null }, TC().approve);
    approveBtn.addEventListener("click", () => {
      if (!busy.has(m.accountId)) void approve(m);
    });
    const declineBtn = h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-menu": `cm:${m.accountId}`, "aria-disabled": isBusy ? "true" : null }, TC().decline);
    declineBtn.addEventListener("click", () => {
      if (!busy.has(m.accountId)) askRemove(m, `cm:${m.accountId}`);
    });
    const tick = h("input", { type: "checkbox", class: "class-req-tick", checked: selected.has(m.accountId), "aria-label": TCT().selectRequest(m.username), disabled: isBusy });
    tick.addEventListener("change", () => {
      if (tick.checked) selected.add(m.accountId);
      else selected.delete(m.accountId);
      renderBulk();
    });
    return h(
      "li",
      { class: "class-request", "data-id": m.accountId },
      can.includes("approve") ? h("label", { class: "class-req-check" }, tick) : null,
      h("span", { class: "player-name", dir: "auto" }, m.username),
      joinedCell(m),
      can.includes("approve") ? h("span", { class: "class-request-actions" }, approveBtn, declineBtn) : null,
    );
  }

  /** Vouch asks first, saying to vouch only for a student known in person; the confirm stays busy until it settles. */
  function askVouch(r: ClassResetRequest): void {
    void host
      .askConfirm({
        title: TC().vouchTitle(r.username),
        body: TC().vouchBody,
        confirmLabel: TC().vouchConfirm(r.username),
        cancelLabel: TC().cancel,
        busyLabel: TC().vouching,
        tone: "primary",
        run: async () => {
          vouching.add(r.accountId);
          try {
            const updated = await opts.api.vouch(r.accountId);
            const list = opts.resetRequests.get();
            if (list) opts.resetRequests.set(list.map((x) => (x.accountId === updated.accountId ? updated : x)));
          } finally {
            vouching.delete(r.accountId);
          }
        },
        returnFocus: () => host.container.querySelector<HTMLElement>("#class-reset-title"),
      })
      .then((ok) => {
        render();
        if (ok) toast({ tone: "success", text: TC().vouchDone(r.username) });
      });
  }

  function resetRow(r: ClassResetRequest): HTMLLIElement {
    let action: HTMLElement;
    const notYet = r.vouchableAt !== null && Date.parse(r.vouchableAt) > Date.now();
    if (r.vouchedByMe) action = h("span", { class: "chip pill-info" }, TC().vouched);
    // A week of membership first (#254): the server refuses an earlier vouch.
    else if (notYet && r.vouchableAt !== null) action = h("span", { class: "chip", "data-testid": "vouch-later" }, TC().vouchFrom(formatDateTime(r.vouchableAt)));
    else {
      const btn = h("button", { type: "button", class: "btn btn-sm", "data-testid": "vouch", "aria-disabled": vouching.has(r.accountId) ? "true" : null }, TC().vouch);
      btn.addEventListener("click", () => {
        if (!vouching.has(r.accountId)) askVouch(r);
      });
      action = btn;
    }
    return h(
      "li",
      { class: "class-request", "data-id": r.accountId },
      h("span", { class: "player-name", dir: "auto" }, r.username),
      tipped(h("span", {}, TC().resetRequested(relativeAgo(r.createdAt, now))), formatDateTime(r.createdAt)),
      h("span", { class: "class-request-actions" }, action),
      // #285: what happens after a vouch, on the row itself (the owner approves; the teacher never sets a password).
      r.vouchedByMe ? null : h("span", { class: "muted small class-request-next", "data-testid": "vouch-next" }, TC().vouchNext),
    );
  }

  function renderResets(): void {
    const list = opts.resetRequests.get() ?? [];
    resetPanel.hidden = list.length === 0;
    resetCountEl.textContent = `(${fmtInt(list.length)})`;
    setChildren(resetEl, list.length === 0 ? null : h("ul", { class: "class-requests", "aria-labelledby": "class-reset-title" }, list.map(resetRow)));
  }

  /** The bulk bar (Approve all, Approve selected with its count, select all) and the refresh line. */
  function renderBulk(): void {
    const pending = (opts.members.get() ?? []).filter((m) => m.status === "pending");
    const canApprove = pending.some((m) => memberActions(opts.caller(), m).includes("approve"));
    for (const id of [...selected]) if (!pending.some((m) => m.accountId === id)) selected.delete(id);
    bulkBar.hidden = !canApprove;
    approveAllBtn.textContent = bulkBusy ? TCT().approving : TCT().approveAll(pending.length);
    approveSelBtn.textContent = TCT().approveSelected(selected.size);
    approveSelBtn.hidden = selected.size === 0;
    for (const b of [approveAllBtn, approveSelBtn]) {
      if (bulkBusy) b.setAttribute("aria-disabled", "true");
      else b.removeAttribute("aria-disabled");
    }
    selectAll.checked = pending.length > 0 && selected.size === pending.length;
    selectAll.indeterminate = selected.size > 0 && selected.size < pending.length;
    selectAllLabel.hidden = pending.length < 2;
    const state = opts.refreshState?.() ?? null;
    refreshBar.hidden = state === null;
    if (state !== null) {
      refreshBtn.textContent = state.loading ? TCT().refreshing : TCT().refresh;
      if (state.loading) refreshBtn.setAttribute("aria-disabled", "true");
      else refreshBtn.removeAttribute("aria-disabled");
      refreshedEl.textContent = state.at === null ? "" : TCT().updatedAt(formatTimeOfDay(+state.at, getLang()));
      autoEl.hidden = !state.auto;
    }
  }

  function render(): void {
    now = Date.now();
    renderResets();
    const all = opts.members.get();
    if (all === null) {
      setChildren(tableEl, h("p", { class: "muted admin-empty-small" }, TC().loading));
      return;
    }
    const active = all.filter((m) => m.status === "active");
    const pending = all.filter((m) => m.status === "pending");
    const admins = active.filter((m) => m.role === "admin").length;
    const limit = opts.memberLimit();
    // Members are the players (#284): the count Live's "of n members" uses; admins have their own tile.
    setChildren(
      tilesEl,
      // B-06: the tile says "Students" (admins are not counted), and its context line the places the cap counts.
      tile(TC().tileMembers, fmtInt(active.length - admins), limit === null ? undefined : TC().tileMembersSub(active.length + pending.length, limit)),
      tile(TC().tileAdmins, fmtInt(admins)),
      tile(TC().tileRequests, fmtInt(pending.length)),
      tile(TC().tileJoin, opts.joinMode() === "approval" ? TC().joinByApproval : TC().joinByCode),
    );
    setTilesSummary(tiles, TC().membersSummary(active.length - admins, pending.length));
    requestCountEl.textContent = `(${fmtInt(pending.length)})`;
    setChildren(
      requestsEl,
      pending.length === 0 ? h("p", { class: "muted admin-empty-small" }, TC().noRequests) : h("ul", { class: "class-requests", "aria-labelledby": "class-requests-title" }, pending.map(requestRow)),
    );
    countEl.textContent = `(${fmtInt(active.length)})`;
    table.update(active);
    if (table.element.parentNode !== tableEl) setChildren(tableEl, table.element);
    renderBulk();
  }

  function sections(): HTMLElement[] {
    return [
      ...(opts.invite === undefined ? [] : [opts.invite]),
      tiles,
      h(
        "section",
        { class: "panel admin-panel class-requests-panel", "aria-labelledby": "class-requests-title" },
        headWithHint(h("h2", { class: "admin-h2", id: "class-requests-title", tabindex: "-1" }, TC().requestsTitle, " ", requestCountEl), TC().requestsHint),
        h("p", { class: "muted small admin-hint is-touch-only" }, TC().requestsHint),
        refreshBar,
        bulkBar,
        bulkStatusEl,
        requestsEl,
      ),
      resetPanel,
      h(
        "section",
        { class: "panel admin-panel acct-panel", "aria-labelledby": "class-members-title" },
        headWithHint(h("h2", { class: "admin-h2", id: "class-members-title", tabindex: "-1" }, TC().membersTitle, " ", countEl), TC().membersHint),
        h("p", { class: "muted small admin-hint is-touch-only" }, TC().membersHint),
        tableEl,
      ),
    ];
  }

  return { sections, render };
}
