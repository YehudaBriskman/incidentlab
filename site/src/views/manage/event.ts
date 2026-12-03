// The event form: the window (start, end, freeze), the announcement, a live status line
// with the countdown, and quick actions (start now for an hour, end now, freeze / unfreeze) that save only the
// timing. Controls are built once and synced from the draft, so polling never steals focus; a sticky save bar
// shows while there is something unsaved. Scoped by its options: the event loads and saves through `api`.
import { T } from "../../i18n/strings-tools";
import { TCT } from "../../i18n/strings-class-tools";
import { h, setChildren } from "../../lib/dom";
import { toast } from "../../lib/overlay";
import { formField } from "../../components/formLayout";
import { ANNOUNCEMENT_AUDIENCES } from "../../../shared/contract";
import type { AnnouncementAudience, LiveEvent } from "../../../shared/contract";
import { fetchAdminClasses } from "../../lib/admin-api";
import type { AdminEventResult } from "../../lib/admin-api";
import { caseSummaries } from "../../content/load";
import { TN } from "../../i18n/strings-notices";
import { errMessage, dateTimeZoneEl, formatDateTime, formatDuration, ms } from "./format";
import type { ManageHost } from "./host";
import { blankAnnouncement, browserTimeZone, cloneEvent, eventSig, isoToLocalInput, localInputToIso, normalizeEvent } from "./eventModel";
import { headWithHint } from "./ui";
import { formatCountdown, formatTimeOfDay } from "../../lib/time";
import { getLang } from "../../i18n/i18n";

/** "Start now" opens the window for this long. */
const EVENT_QUICK_MINUTES = 60;

export type EventApi = {
  /** The saved event and the server clock. */
  load(): Promise<AdminEventResult>;
  /**
   * Resolves to the event as saved, with the server clock. `caseId` (a class event with `eventCase`, B-05): the
   * event's case, saved in the same update (the case of the day on the event's date, and assigned).
   */
  save(event: LiveEvent, caseId?: string): Promise<AdminEventResult>;
};

export type EventOptions = {
  host: ManageHost;
  /** The section element the form renders into. */
  panel: HTMLElement;
  api: EventApi;
  /** True while the form is the section on screen (late responses re-render only then). */
  isActive(): boolean;
  /** An unsaved draft carried over from the previous render (a language switch): it wins over the first load. */
  carried?: LiveEvent | null;
  /** A save went through: the dashboard hides the "saved" note after a moment. */
  onSaved?: () => void;
  /**
   * Who sees the announcement: "site" (the admin dashboard, every player, as a banner) or "class" (a class
   * dashboard: only the class's members, on the class page). Defaults to "site".
   */
  audience?: "site" | "class";
  /**
   * B-05: the form also names the event's case ("tonight's event is case X"), saved with the event and used by
   * Start now. Only for a class event.
   */
  eventCase?: {
    /** The cases to choose from. */
    cases(): readonly { id: string; title: string }[];
    /** The saved event's case (the class's case of the day on the event's date), or null. */
    saved(event: LiveEvent): string | null;
    /** The case is not among the class's assigned cases (saving adds it). */
    unassigned(caseId: string): boolean;
  };
};

export type EventPanel = {
  load(): Promise<void>;
  render(): void;
  /** The save bar, buttons, field errors and status (no form rebuild). */
  renderControls(): void;
  /** The status line and countdown (ticks every second). */
  renderStatus(): void;
  /** A polled copy of the saved event: the draft follows it unless it has unsaved edits. */
  applyPoll(res: AdminEventResult): void;
  /** Bumped by every save: a poll that started earlier must not overwrite the saved value. */
  rev(): number;
  saving(): boolean;
  /** The saved event, or null before the first load. */
  server(): LiveEvent | null;
  /** The server clock (from the last response). */
  serverNow(): number;
  dirty(): boolean;
  draft(): LiveEvent | null;
  discard(): void;
  barVisible(): boolean;
  /** Hides the "saved" note. */
  clearNote(): void;
};

export function createEventPanel(opts: EventOptions): EventPanel {
  const { host } = opts;
  let carried = opts.carried ?? null;
  const ev = {
    server: null as LiveEvent | null,
    draft: null as LiveEvent | null,
    /** serverTime - Date.now() at the last response */
    offsetMs: 0,
    rev: 0,
    loading: false,
    saving: false,
    error: null as string | null,
    msg: null as string | null,
    /** B-05: the saved event's case and the form's choice (null = none) */
    caseBase: null as string | null,
    caseDraft: null as string | null,
  };
  const eventCase = opts.eventCase;

  const serverNow = (): number => Date.now() + ev.offsetMs;
  const isoAt = (t: number): string => new Date(Math.floor(t / 1000) * 1000).toISOString();

  function dirty(): boolean {
    const { server, draft } = ev;
    return server !== null && draft !== null && (eventSig(server) !== eventSig(draft) || ev.caseDraft !== ev.caseBase);
  }

  function barVisible(): boolean {
    return ev.draft !== null && (dirty() || ev.error !== null || ev.msg !== null || ev.saving);
  }

  function discard(): void {
    if (!ev.server) return;
    ev.draft = cloneEvent(ev.server);
    ev.caseDraft = ev.caseBase;
    ev.msg = null;
    ev.error = null;
    if (eventBuilt) syncEventForm();
  }

  /** Field-level problems the server would reject, shown next to the field (not only in the save bar). */
  function eventFieldErrors(d: LiveEvent): { end: string | null; freeze: string | null } {
    const start = ms(d.startsAt);
    const end = ms(d.endsAt);
    const freeze = ms(d.freezeAt);
    return {
      end: start !== null && end !== null && end <= start ? T().admErrEndBeforeStart : null,
      freeze: freeze !== null && end !== null && freeze > end ? T().admErrFreezeAfterEnd : null,
    };
  }

  const evStatusEl = h("p", { class: "adm-ev-status", "aria-live": "off" });
  const evClockEl = h("p", { class: "muted small adm-ev-clock" });
  const evBodyEl = h("div", { class: "admin-tabpanel adm-ev-body" });

  const evName = h("input", { type: "text", id: "ev-name", class: "admin-input", maxlength: 80, placeholder: T().admEventNamePh, autocomplete: "off", dir: "auto" });
  const timeInput = (id: string): HTMLInputElement =>
    h("input", { type: "datetime-local", id, class: "admin-input ev-time", step: 60, dir: "ltr", "aria-describedby": `${id}-preview ev-tz` });
  /** The picker shows the browser's own format (often US): this line repeats the value in the app locale, with the zone. */
  const timePreview = (id: string): HTMLParagraphElement => h("p", { class: "muted small ev-time-preview", id: `${id}-preview` });
  const evStart = timeInput("ev-start");
  const evEnd = timeInput("ev-end");
  const evFreeze = timeInput("ev-freeze");
  const evStartPreview = timePreview("ev-start");
  const evEndPreview = timePreview("ev-end");
  const evFreezePreview = timePreview("ev-freeze");
  // #228: the text in each language (either may be empty), who sees it (site only) and the case it is shown on.
  const evAnnText = h("textarea", { id: "ev-ann", class: "admin-input ev-ann", maxlength: 280, rows: 3, dir: "auto", lang: "en", "aria-describedby": "ev-ann-help ev-ann-langs ev-ann-count" });
  const evAnnCount = h("span", { class: "muted small", id: "ev-ann-count" });
  const evAnnTextHe = h("textarea", { id: "ev-ann-he", class: "admin-input ev-ann", maxlength: 280, rows: 3, dir: "rtl", lang: "he", "aria-describedby": "ev-ann-langs ev-ann-he-count" });
  const evAnnHeCount = h("span", { class: "muted small", id: "ev-ann-he-count" });
  const evAnnAudience = h(
    "select",
    { id: "ev-ann-aud", class: "admin-input", "aria-describedby": "ev-ann-aud-help" },
    h("option", { value: "everyone" }, TN().audEveryone),
    h("option", { value: "signed-in" }, TN().audSignedIn),
    h("option", { value: "guests" }, TN().audGuests),
    h("option", { value: "class" }, TN().audClass),
  );
  const evAnnClass = h("select", { id: "ev-ann-class", class: "admin-input", "aria-describedby": "ev-ann-class-error" });
  const evAnnClassError = h("p", { class: "field-error", id: "ev-ann-class-error", hidden: true });
  const evAnnClassRow = h("div", { class: "adm-ev-ann-field", hidden: true }, h("label", { class: "admin-label", for: "ev-ann-class" }, TN().annClass), evAnnClass, evAnnClassError);
  const evAnnCase = h("select", { id: "ev-ann-case", class: "admin-input", "aria-describedby": "ev-ann-case-help" });
  /** The site's classes for the "one class" audience, loaded once when that audience is first picked. */
  let classOptions: { state: "idle" | "loading" | "ready" | "failed"; list: { id: string; name: string }[] } = { state: "idle", list: [] };
  const evAnnLevel = h(
    "select",
    { id: "ev-ann-level", class: "admin-input" },
    h("option", { value: "info" }, T().admLevel("info")),
    h("option", { value: "warning" }, T().admLevel("warning")),
  );
  const evAnnClear = h("button", { type: "button", class: "btn btn-ghost btn-sm" }, T().admAnnClear);
  const evStartNow = h("button", { type: "button", class: "btn btn-sm" }, T().admStartNow);
  const evEndNow = h("button", { type: "button", class: "btn btn-ghost btn-sm" }, T().admEndNow);
  const evFreezeBtn = h("button", { type: "button", class: "btn btn-ghost btn-sm" }, T().admFreezeNow);
  const evSave = h("button", { type: "button", class: "btn btn-primary", id: "ev-save" }, T().admSaveEvent);
  const evDiscard = h("button", { type: "button", class: "btn btn-ghost", id: "ev-discard" }, T().admDiscard);
  const evStateEl = h("span", { class: "small", role: "status" });
  const evErrorEl = h("p", { class: "admin-error", role: "alert" });
  const evBar = h("div", { class: "sched-actions panel admin-panel" }, evSave, evDiscard, evStateEl, evErrorEl);

  function clearTimeBtn(input: HTMLInputElement, label: string, apply: (d: LiveEvent) => void): HTMLButtonElement {
    return h(
      "button",
      {
        type: "button",
        class: "btn btn-ghost btn-sm",
        "aria-label": T().admClearTimeLabel(label),
        onclick: () => {
          input.value = "";
          editEvent(apply);
        },
      },
      T().admClearTime,
    );
  }

  // The form's fields (components/formLayout.ts): label, inline error, control; the time fields add the locale
  // preview and a Clear button, and stay described by the preview and the time-zone note.
  const evNameField = formField({ input: evName, label: T().admEventName });
  // B-05: the event's case, saved with the window in one step.
  const evCase = h("select", { id: "ev-case", class: "admin-input", "aria-describedby": "ev-case-note" });
  const evCaseNote = h("p", { class: "muted small field-help", id: "ev-case-note" });
  const evCaseField = eventCase ? formField({ input: evCase, label: TCT().eventCase, help: TCT().eventCaseHelp, describedBy: ["ev-case-note"], extra: evCaseNote }) : null;
  const caseTitle = (id: string): string => eventCase?.cases().find((c) => c.id === id)?.title ?? id;
  function syncEventCaseSelect(): void {
    if (!eventCase) return;
    const list = [...eventCase.cases()];
    const pick = ev.caseDraft;
    if (pick !== null && !list.some((c) => c.id === pick)) list.unshift({ id: pick, title: pick });
    setChildren(evCase, h("option", { value: "" }, TCT().eventCaseNone), list.map((c) => h("option", { value: c.id }, c.title)));
    evCase.value = pick ?? "";
  }
  evCase.addEventListener("change", () =>
    editEvent(() => {
      ev.caseDraft = evCase.value === "" ? null : evCase.value;
    }),
  );
  // A note (the freeze explanation) goes under the control, so the three time inputs line up across columns.
  const timeField = (input: HTMLInputElement, label: string, preview: HTMLElement, apply: (d: LiveEvent) => void, note?: string) => {
    const noteId = `${input.id}-note`;
    return formField({
      input,
      label,
      describedBy: [preview.id, ...(note ? [noteId] : []), "ev-tz"],
      extra: h(
        "div",
        { class: "ev-time-extra" },
        preview,
        clearTimeBtn(input, label, apply),
        note ? h("p", { class: "muted small ev-time-note", id: noteId }, note) : null,
      ),
    });
  };
  const evStartField = timeField(evStart, T().admStartsAt, evStartPreview, (d) => (d.startsAt = null));
  const evEndField = timeField(evEnd, T().admEndsAt, evEndPreview, (d) => (d.endsAt = null));
  // A class's freeze stops its class board, not the public leaderboard (#232).
  const isClass = opts.audience === "class";
  const evFreezeField = timeField(evFreeze, T().admFreezeAt, evFreezePreview, (d) => (d.freezeAt = null), isClass ? TCT().freezeHelpClass : T().admFreezeHelp);

  /** Mutates the draft from a control and refreshes the derived bits (no form rebuild). */
  function editEvent(mutate: (d: LiveEvent) => void): void {
    if (!ev.draft) return;
    mutate(ev.draft);
    ev.msg = null;
    ev.error = null;
    renderControls();
  }

  evName.addEventListener("input", () => editEvent((d) => (d.name = evName.value)));
  evStart.addEventListener("change", () => editEvent((d) => (d.startsAt = localInputToIso(evStart.value))));
  evEnd.addEventListener("change", () => editEvent((d) => (d.endsAt = localInputToIso(evEnd.value))));
  evFreeze.addEventListener("change", () => editEvent((d) => (d.freezeAt = localInputToIso(evFreeze.value))));
  const levelOf = (v: string): "info" | "warning" => (v === "warning" ? "warning" : "info");
  const audienceOf = (v: string): AnnouncementAudience => ANNOUNCEMENT_AUDIENCES.find((a) => a === v) ?? "everyone";
  /** Every announcement control writes the whole announcement from the form (a class's audience is always its own). */
  const readAnnouncement = (d: LiveEvent): void => {
    const audience = isClass ? "everyone" : audienceOf(evAnnAudience.value);
    d.announcement = {
      ...(d.announcement ?? blankAnnouncement()),
      text: evAnnText.value,
      textHe: evAnnTextHe.value,
      level: levelOf(evAnnLevel.value),
      audience,
      classId: audience === "class" && evAnnClass.value !== "" ? evAnnClass.value : null,
      caseId: evAnnCase.value === "" ? null : evAnnCase.value,
    };
  };
  for (const el of [evAnnText, evAnnTextHe]) el.addEventListener("input", () => editEvent(readAnnouncement));
  for (const el of [evAnnLevel, evAnnClass, evAnnCase]) el.addEventListener("change", () => editEvent(readAnnouncement));
  evAnnAudience.addEventListener("change", () => {
    editEvent(readAnnouncement);
    if (evAnnAudience.value === "class") loadClassOptions();
  });
  evAnnClear.addEventListener("click", () => {
    evAnnText.value = "";
    evAnnTextHe.value = "";
    editEvent((d) => (d.announcement = null));
    evAnnText.focus();
  });

  /** The class picker's options: the classes on the site (the owner's list), with the saved one kept even if gone. */
  function loadClassOptions(): void {
    if (isClass || classOptions.state === "loading" || classOptions.state === "ready") return;
    classOptions = { state: "loading", list: [] };
    syncClassSelect();
    fetchAdminClasses()
      .then((list) => {
        classOptions = { state: "ready", list: list.filter((c) => c.status === "active").map((c) => ({ id: c.id, name: c.name })) };
      })
      .catch(() => {
        classOptions = { state: "failed", list: [] };
      })
      .finally(() => {
        if (!host.disposed()) syncClassSelect();
      });
  }

  function syncClassSelect(): void {
    const saved = ev.draft?.announcement?.classId ?? null;
    const opts: { id: string; name: string }[] = [...classOptions.list];
    if (saved !== null && !opts.some((c) => c.id === saved)) opts.unshift({ id: saved, name: saved });
    const placeholder =
      classOptions.state === "loading" ? T().admLoading : classOptions.state === "failed" ? TN().annClassesFailed : TN().annClassPick;
    setChildren(evAnnClass, h("option", { value: "" }, placeholder), opts.map((c) => h("option", { value: c.id }, c.name)));
    evAnnClass.value = saved ?? "";
  }

  function syncCaseSelect(): void {
    const saved = ev.draft?.announcement?.caseId ?? null;
    const cases = caseSummaries().map((c) => ({ id: c.id, title: c.title }));
    if (saved !== null && !cases.some((c) => c.id === saved)) cases.unshift({ id: saved, title: saved });
    setChildren(evAnnCase, h("option", { value: "" }, TN().annCaseEvery), cases.map((c) => h("option", { value: c.id }, TN().annCaseOnly(c.title))));
    evAnnCase.value = saved ?? "";
  }
  evSave.addEventListener("click", () => {
    const d = ev.draft;
    if (!d) return;
    const errs = eventFieldErrors(d);
    const needsClass = !isClass && d.announcement !== null && d.announcement.audience === "class" && d.announcement.classId === null && normalizeEvent(d).announcement !== null;
    evAnnClassError.textContent = needsClass ? TN().annClassNeeded : "";
    evAnnClassError.hidden = !needsClass;
    if (needsClass) evAnnClass.setAttribute("aria-invalid", "true");
    else evAnnClass.removeAttribute("aria-invalid");
    const first = errs.end ? evEnd : errs.freeze ? evFreeze : needsClass ? evAnnClass : null;
    if (first) {
      ev.msg = null;
      renderControls();
      evStateEl.textContent = T().admFixFields;
      first.focus();
      return;
    }
    void onSaveEvent();
  });
  evDiscard.addEventListener("click", () => discard());

  /**
   * Quick actions change only the timing of the SAVED event (server clock) and save just that; half-edited
   * fields in the form are neither saved nor lost: they are re-applied on top of the result.
   */
  async function quickEvent(mutate: (d: LiveEvent, now: number) => void, caseId?: string): Promise<boolean> {
    if (!ev.server || ev.saving) return false;
    const base = cloneEvent(ev.server);
    const draftBefore = ev.draft ? cloneEvent(ev.draft) : null;
    const next = cloneEvent(base);
    mutate(next, serverNow());
    ev.rev += 1;
    ev.saving = true;
    ev.error = null;
    ev.msg = null;
    renderControls();
    try {
      const caseBefore = ev.caseDraft;
      const res = await opts.api.save(normalizeEvent(next), caseId);
      if (host.disposed()) return false;
      applyResult(res, false);
      ev.caseDraft = caseBefore; // a case picked in the form stays picked (Start now has just saved it, or not)
      const merged = cloneEvent(res.event);
      if (draftBefore) {
        // Keep each field the instructor had edited (it differs from the old saved value) and the action didn't touch.
        const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
        if (!same(draftBefore.name, base.name)) merged.name = draftBefore.name;
        if (!same(draftBefore.startsAt, base.startsAt) && same(next.startsAt, base.startsAt)) merged.startsAt = draftBefore.startsAt;
        if (!same(draftBefore.endsAt, base.endsAt) && same(next.endsAt, base.endsAt)) merged.endsAt = draftBefore.endsAt;
        if (!same(draftBefore.freezeAt, base.freezeAt) && same(next.freezeAt, base.freezeAt)) merged.freezeAt = draftBefore.freezeAt;
        if (!same(draftBefore.announcement, base.announcement)) merged.announcement = draftBefore.announcement ? { ...draftBefore.announcement } : null;
      }
      ev.draft = merged;
      ev.msg = T().admEventSaved;
      opts.onSaved?.();
      syncEventForm();
    } catch (err: unknown) {
      if (host.disposed() || host.handleAuthError(err)) return false;
      ev.error = errMessage(err);
    } finally {
      ev.saving = false;
    }
    if (opts.isActive()) renderControls();
    return ev.error === null;
  }

  /** The "(other edits stay unsaved)" note, only when there are other edits. */
  const draftNote = (): string | undefined => (dirty() ? T().admDraftStays : undefined);

  evStartNow.addEventListener("click", () =>
    void quickEvent((d, now) => {
      d.startsAt = isoAt(now);
      d.endsAt = isoAt(now + EVENT_QUICK_MINUTES * 60_000);
      // A freeze from an earlier run (or past the new end) would freeze the new event at the wrong moment.
      const f = ms(d.freezeAt);
      if (f !== null && (f < now || f > now + EVENT_QUICK_MINUTES * 60_000)) d.freezeAt = null;
    }, ev.caseDraft ?? undefined),
  );
  evEndNow.addEventListener("click", () => {
    const saved = ev.server;
    if (!saved) return;
    const name = saved.name.trim() || T().admTheEvent;
    void host.askConfirm({
      title: T().admEndTitle(name),
      body: T().admEndBodyOpen,
      note: draftNote(),
      confirmLabel: T().admEndNow,
      tone: "danger",
      returnFocus: () => evEndNow,
    }).then((ok) => {
      if (!ok) return;
      void quickEvent((d, now) => {
        d.endsAt = isoAt(now);
        const s = ms(d.startsAt);
        if (s !== null && s >= now) d.startsAt = isoAt(now - 60_000);
        const f = ms(d.freezeAt);
        if (f !== null && f > now) d.freezeAt = null; // never reached: the standings at the end are final anyway
      });
    });
  });
  evFreezeBtn.addEventListener("click", () => {
    const unfreeze = isFrozen();
    void host.askConfirm({
      title: unfreeze ? T().admUnfreezeTitle : T().admFreezeTitle,
      body: unfreeze ? (isClass ? TCT().unfreezeBodyClass : T().admUnfreezeBody) : isClass ? TCT().freezeBodyClass : T().admFreezeBody,
      note: draftNote(),
      confirmLabel: unfreeze ? T().admUnfreeze : T().admFreezeNow,
      tone: unfreeze ? "primary" : "danger",
      returnFocus: () => evFreezeBtn,
    }).then(async (ok) => {
      if (!ok) return;
      const previous = ev.server?.freezeAt ?? null;
      const saved = await quickEvent((d, now) => {
        if (unfreeze) {
          d.freezeAt = null;
          return;
        }
        const end = ms(d.endsAt);
        d.freezeAt = end !== null && end < now ? isoAt(end) : isoAt(now);
      });
      if (!saved) return;
      toast({
        tone: "success",
        text: unfreeze ? T().admUnfrozenToast : T().admFrozenToast,
        action: { label: T().admUndo, run: () => void quickEvent((d) => void (d.freezeAt = previous)) },
      });
    });
  });

  function isFrozen(): boolean {
    const f = ms(ev.server?.freezeAt ?? null);
    return f !== null && f <= serverNow();
  }

  function applyResult(res: AdminEventResult, fromPoll: boolean): void {
    ev.offsetMs = (ms(res.serverTime) ?? Date.now()) - Date.now();
    const changed = ev.server === null || eventSig(ev.server) !== eventSig(res.event);
    const keepDraft = fromPoll && ev.draft !== null && dirty();
    ev.server = cloneEvent(res.event);
    const caseBefore = ev.caseBase;
    if (eventCase) ev.caseBase = eventCase.saved(res.event);
    if (!keepDraft && (changed || ev.draft === null || caseBefore !== ev.caseBase)) {
      ev.draft = cloneEvent(res.event);
      ev.caseDraft = ev.caseBase;
      if (opts.isActive()) syncEventForm();
    } else if (opts.isActive()) {
      renderControls();
    }
  }

  async function load(): Promise<void> {
    ev.loading = true;
    ev.error = null;
    render();
    try {
      const rev = ev.rev;
      const res = await opts.api.load();
      if (host.disposed()) return;
      if (rev === ev.rev) applyResult(res, false);
      // A draft carried over from the previous render (language switch) wins over the fresh copy.
      if (carried) {
        ev.draft = cloneEvent(carried);
        carried = null;
      }
    } catch (err: unknown) {
      if (host.disposed() || host.handleAuthError(err)) return;
      ev.error = errMessage(err);
    } finally {
      ev.loading = false;
    }
    if (opts.isActive()) render();
  }

  async function onSaveEvent(): Promise<void> {
    if (!ev.draft || ev.saving) return;
    ev.rev += 1;
    ev.saving = true;
    ev.error = null;
    ev.msg = null;
    renderControls();
    try {
      const res = await opts.api.save(normalizeEvent(ev.draft), ev.caseDraft ?? undefined);
      if (host.disposed()) return;
      applyResult(res, false);
      ev.draft = cloneEvent(res.event);
      ev.caseDraft = ev.caseBase;
      ev.msg = T().admEventSaved;
      opts.onSaved?.();
      syncEventForm();
    } catch (err: unknown) {
      if (host.disposed() || host.handleAuthError(err)) return;
      ev.error = errMessage(err);
    } finally {
      ev.saving = false;
    }
    if (opts.isActive()) renderControls();
  }

  /** Copies the draft into the controls (after a load, save, discard or quick action). */
  function syncEventForm(): void {
    const d = ev.draft;
    if (!d) return;
    evName.value = d.name;
    evStart.value = isoToLocalInput(d.startsAt);
    evEnd.value = isoToLocalInput(d.endsAt);
    evFreeze.value = isoToLocalInput(d.freezeAt);
    evAnnText.value = d.announcement?.text ?? "";
    evAnnTextHe.value = d.announcement?.textHe ?? "";
    evAnnLevel.value = d.announcement?.level ?? "info";
    evAnnAudience.value = d.announcement?.audience ?? "everyone";
    syncCaseSelect();
    syncEventCaseSelect();
    syncClassSelect();
    if (evAnnAudience.value === "class") loadClassOptions();
    renderControls();
  }

  function renderControls(): void {
    const isDirty = dirty();
    const busy = ev.saving || ev.draft === null;
    evSave.disabled = busy || !isDirty;
    evSave.textContent = ev.saving ? T().admSaving : T().admSaveEvent;
    evDiscard.disabled = busy || !isDirty;
    for (const b of [evStartNow, evEndNow, evFreezeBtn]) b.disabled = busy;
    evAnnClear.disabled = busy || (evAnnText.value === "" && evAnnTextHe.value === "");
    evAnnCount.textContent = T().admCharsLeft(280 - evAnnText.value.length);
    evAnnHeCount.textContent = T().admCharsLeft(280 - evAnnTextHe.value.length);
    evAnnClassRow.hidden = isClass || evAnnAudience.value !== "class";
    if (eventCase) {
      const pick = ev.caseDraft;
      const warn = pick !== null && eventCase.unassigned(pick);
      evCaseNote.textContent = warn ? TCT().eventCaseUnassigned(caseTitle(pick)) : "";
      evCaseNote.hidden = !warn;
      evStartNow.textContent = pick === null ? T().admStartNow : TCT().startNowWith(caseTitle(pick));
    }
    evStateEl.textContent = isDirty ? T().admUnsaved : ev.msg ?? "";
    evStateEl.className = `small ${isDirty ? "sched-dirty" : "muted"}`;
    evErrorEl.textContent = ev.error ? T().admSaveFailed(ev.error) : "";
    evErrorEl.hidden = ev.error === null;
    const errs = ev.draft ? eventFieldErrors(ev.draft) : { end: null, freeze: null };
    evEndField.setError(errs.end);
    evFreezeField.setError(errs.freeze);
    if (ev.draft) {
      const preview = (el: HTMLElement, iso: string | null): void => {
        setChildren(el, iso === null ? T().admTimeNotSet : dateTimeZoneEl(iso));
      };
      preview(evStartPreview, ev.draft.startsAt);
      preview(evEndPreview, ev.draft.endsAt);
      preview(evFreezePreview, ev.draft.freezeAt);
    }
    evBar.hidden = !barVisible();
    host.syncSaveBar();
    renderStatus();
  }

  /** Status line + countdown from the saved event and the server clock (ticks every second). */
  function renderStatus(): void {
    const e = ev.server;
    evFreezeBtn.textContent = isFrozen() ? T().admUnfreeze : T().admFreezeNow;
    if (!e) {
      evStatusEl.textContent = "";
      evClockEl.textContent = "";
      return;
    }
    const now = serverNow();
    const start = ms(e.startsAt);
    const end = ms(e.endsAt);
    let phase: string;
    let tone: "live" | "idle" | "soon" | "over";
    if (start === null && end === null) {
      phase = T().admStatusNoWindow;
      tone = "idle";
    } else if (start !== null && now < start) {
      phase = T().admStatusStartsIn(formatCountdown(start - now, getLang()));
      tone = "soon";
    } else if (end !== null && now >= end) {
      phase = T().admStatusEnded(formatDuration(now - end));
      tone = "over";
    } else if (end === null) {
      phase = T().admStatusLiveOpen;
      tone = "live";
    } else {
      phase = start === null ? T().admStatusEndsIn(formatCountdown(end - now, getLang())) : T().admStatusLive(formatCountdown(end - now, getLang()));
      tone = "live";
    }
    const parts = [phase];
    const f = ms(e.freezeAt);
    if (f !== null) parts.push(f <= now ? T().admStatusFrozen(formatDateTime(e.freezeAt)) : T().admStatusFreezesIn(formatCountdown(f - now, getLang())));
    const label = e.name.trim();
    // Each part carries its separator at its own end, so a wrapped line never starts with a stray "·" (#129).
    const segs: Array<{ text: string; strong: boolean }> = [
      ...(label ? [{ text: label, strong: true }] : []),
      ...parts.map((text) => ({ text, strong: false })),
    ];
    setChildren(
      evStatusEl,
      h("span", { class: `adm-ev-dot is-${tone}`, "aria-hidden": "true" }),
      segs.map((s, i) =>
        h("span", { class: "adm-ev-part" }, s.strong ? h("strong", {}, s.text) : s.text, i < segs.length - 1 ? " ·" : ""),
      ),
    );
    evClockEl.textContent = T().admServerClock(formatTimeOfDay(+now, getLang()));
  }

  /**
   * Page order (#284): the status, then the fields (name and times, the announcement) with the sticky Save bar at
   * their end, then the quick actions, which save on their own and so sit apart from the form.
   */
  function buildEventPanel(): void {
    const tz = browserTimeZone();
    setChildren(
      evBodyEl,
      h("section", { class: "panel admin-panel" }, h("h2", { class: "admin-h2" }, T().admEventTitle), evStatusEl, evClockEl),
      h(
        "section",
        { class: "panel admin-panel" },
        h("h2", { class: "admin-h2" }, T().admScheduleSettings),
        h(
          "div",
          { class: "sched-form adm-ev-form" },
          evNameField.nodes,
          evCaseField?.nodes ?? null,
          evStartField.nodes,
          evEndField.nodes,
          evFreezeField.nodes,
          h("p", { class: "muted small ev-tz", id: "ev-tz" }, T().admTzNote(tz.name, tz.offset)),
        ),
      ),
      h(
        "section",
        { class: "panel admin-panel" },
        h("h2", { class: "admin-h2" }, T().admAnnouncement),
        h("p", { class: "muted small admin-hint", id: "ev-ann-help" }, isClass ? TCT().announcementHelpClass : T().admAnnouncementHelp),
        h(
          "div",
          { class: "adm-ev-ann" },
          h("div", { class: "adm-ev-ann-field" }, h("label", { class: "admin-label", for: "ev-ann" }, TN().annTextEn), evAnnText, evAnnCount),
          h("div", { class: "adm-ev-ann-field" }, h("label", { class: "admin-label", for: "ev-ann-he" }, TN().annTextHe), evAnnTextHe, evAnnHeCount),
          h("p", { class: "muted small admin-hint", id: "ev-ann-langs" }, TN().annTextsHelp),
          isClass
            ? null
            : h(
                "div",
                { class: "adm-ev-ann-field" },
                h("label", { class: "admin-label", for: "ev-ann-aud" }, TN().annAudience),
                evAnnAudience,
                h("p", { class: "muted small admin-hint", id: "ev-ann-aud-help" }, TN().audienceHelp),
              ),
          evAnnClassRow,
          h(
            "div",
            { class: "adm-ev-ann-field" },
            h("label", { class: "admin-label", for: "ev-ann-case" }, TN().annCase),
            evAnnCase,
            h("p", { class: "muted small admin-hint", id: "ev-ann-case-help" }, TN().annCaseHelp),
          ),
          h(
            "div",
            { class: "adm-ev-ann-row" },
            h("label", { class: "admin-label", for: "ev-ann-level" }, T().admAnnLevel),
            evAnnLevel,
            evAnnClear,
          ),
        ),
      ),
      evBar,
      h(
        "section",
        { class: "panel admin-panel adm-ev-quick-panel" },
        headWithHint(h("h2", { class: "admin-h2" }, T().admQuickActions), T().admQuickHelp),
        h("p", { class: "muted small admin-hint is-touch-only" }, T().admQuickHelp),
        h("div", { class: "adm-ev-quick" }, evStartNow, evEndNow, evFreezeBtn),
      ),
    );
  }

  let eventBuilt = false;
  function render(): void {
    const { panel } = opts;
    if (!ev.draft) {
      eventBuilt = false;
      setChildren(
        panel,
        ev.error
          ? h(
              "section",
              { class: "panel admin-panel" },
              h("p", { class: "admin-error", role: "alert" }, T().admLoadSectionFailed(ev.error)),
              h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: () => void load() }, T().admRetry),
            )
          : h("p", { class: "muted admin-loading" }, T().admLoading),
      );
      return;
    }
    if (!eventBuilt) {
      eventBuilt = true;
      buildEventPanel();
      setChildren(panel, evBodyEl);
      syncEventForm();
      return;
    }
    renderControls();
  }

  return {
    load,
    render,
    renderControls,
    renderStatus,
    applyPoll: (res) => applyResult(res, true),
    rev: () => ev.rev,
    saving: () => ev.saving,
    server: () => ev.server,
    serverNow,
    dirty,
    draft: () => ev.draft,
    discard,
    barVisible,
    clearNote: () => {
      ev.msg = null;
    },
  };
}
