// Shared overlay primitives (#61): dialogs, confirms, sheets, anchored popovers, menus, toasts and banners.
// Every view uses these instead of building its own <dialog>, popover or toast. Rules shared by all of them:
// - modals (dialog, confirm, sheet) use the native <dialog> with showModal(): the rest of the page is inert,
//   Tab is trapped explicitly (so it never escapes into the browser chrome), Escape closes, page scroll is
//   locked, and focus goes back to the element that opened them;
// - popovers and menus use the Popover API (top layer, light dismiss) and return focus to their anchor;
// - enter and exit transitions live in styles.css and are dropped for prefers-reduced-motion and
//   [data-motion=reduce]; placement is mirrored for RTL here, and the CSS uses logical properties;
// - layering: the top layer orders modals and popovers by open order; the --z-* tokens order everything
//   that stays in the page (sidebar, sheet fallback, popover fallback, toast host).
// The DOM-free rules (focus wrap, menu keys, typeahead, placement, modal stack, toast queue) are in overlay-logic.ts.
import { appendChildren, h, type Child } from "./dom";
import { TV } from "../i18n/strings-overlay";
import { TN } from "../i18n/strings-notices";
import { anchorOrigin, menuKeyTarget, ModalStack, placeAnchored, ToastQueue, trapTarget, typeaheadMatch } from "./overlay-logic";

const supportsPopover = (): boolean => typeof HTMLElement.prototype.showPopover === "function";
const isRtl = (): boolean => document.documentElement.dir === "rtl";
let seq = 0;
const nextId = (prefix: string): string => `${prefix}-${++seq}`;

/* ---------- focus helpers ---------- */

const FOCUSABLE =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable="true"]';

/** Elements Tab can reach inside `root`, in DOM order (one radio per group, like the browser). */
export function tabbables(root: ParentNode): HTMLElement[] {
  const out: HTMLElement[] = [];
  const radioGroups = new Set<string>();
  for (const el of root.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (el.tabIndex < 0 || el.closest("[inert]") !== null || el.getClientRects().length === 0) continue;
    if ((el instanceof HTMLButtonElement || el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) && el.disabled) continue;
    if (el instanceof HTMLInputElement && el.type === "radio" && el.name !== "") {
      const checked = root.querySelector<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(el.name)}"]:checked`);
      if (checked !== null ? checked !== el : radioGroups.has(el.name)) continue;
      radioGroups.add(el.name);
    }
    out.push(el);
  }
  return out;
}

/** Keeps Tab and Shift+Tab inside `root`. Call from a keydown listener. */
function trapTab(root: HTMLElement, ev: KeyboardEvent): void {
  if (ev.key !== "Tab") return;
  const list = tabbables(root);
  const active = document.activeElement;
  const index = active instanceof HTMLElement ? list.indexOf(active) : -1;
  const target = trapTarget(index, list.length, ev.shiftKey);
  if (list.length === 0) {
    ev.preventDefault();
    root.focus();
    return;
  }
  if (target === null) return;
  ev.preventDefault();
  list[target]?.focus();
}

/** Focus `target` if it is still on the page, else the main region (never leave focus on <body>). */
function restoreFocus(target: HTMLElement | null): void {
  const el = target !== null && target.isConnected ? target : document.getElementById("app");
  el?.focus({ preventScroll: target === null || !target.isConnected });
}

/** Removes `el` once its exit transition has finished (at once when there is none, e.g. reduced motion). */
function removeAfterExit(el: HTMLElement): void {
  const done = (): void => el.remove();
  const anims = el.getAnimations({ subtree: true });
  if (anims.length === 0) return done();
  const timer = window.setTimeout(done, 1000);
  void Promise.allSettled(anims.map((a) => a.finished)).then(() => {
    window.clearTimeout(timer);
    done();
  });
}

/* ---------- modal stack and scroll lock ---------- */

type ModalEntry = { el: HTMLDialogElement; opener: HTMLElement | null; dismiss: () => void; persistent: () => boolean };
const modals = new ModalStack<ModalEntry>();

function syncScrollLock(): void {
  // A class, not inline styles: the CSS keeps the scrollbar gutter so the page does not shift sideways.
  document.documentElement.classList.toggle("has-modal", modals.size > 0);
}

/**
 * Closes every open modal and menu (the router calls this on navigation). Toasts and banners stay, and so does a
 * dialog that is `persistent` right now (a one-time recovery code must outlive a route refresh, #205).
 */
export function closeOverlays(): void {
  closeMenu();
  // A tooltip belongs to an element of the page being left: it must never float over the next one (#282).
  hideTooltipNow();
  for (const entry of [...modals.all()].reverse()) if (!entry.persistent()) entry.dismiss();
}

/* ---------- dialog ---------- */

export type DialogSize = "sm" | "md" | "lg" | "full";
export type ActionTone = "primary" | "danger" | "ghost";

export interface DialogAction<R extends string> {
  value: R;
  label: string;
  tone?: ActionTone;
  /** Gets focus when the dialog opens (the safe choice for a confirm). */
  autofocus?: boolean;
  disabled?: boolean;
  /**
   * Work to finish before the dialog closes with this value. While it runs every action is disabled, this
   * button shows `busyLabel`, and Escape does nothing. A rejection closes the dialog and rejects `result`.
   */
  run?: () => Promise<void>;
  busyLabel?: string;
  /**
   * With `run`: a rejection for which this returns true keeps the dialog open and usable again (the form shows the
   * problem on its field, e.g. a taken username), instead of closing it and rejecting `result`.
   */
  stayOpenOn?: (err: unknown) => boolean;
}

export interface DialogOptions<R extends string> {
  size?: DialogSize;
  title: string;
  body: Child;
  actions?: ReadonlyArray<DialogAction<R>>;
  /** "alertdialog" for confirms (the body is their description). */
  role?: "dialog" | "alertdialog";
  /** false: the body brings its own heading; the title only names the dialog. */
  header?: boolean;
  /** Shows a × close button in the header (default: true when there are no actions). */
  closeButton?: boolean;
  className?: string;
  /** Element to focus first (default: the autofocus action, else the first focusable, else the dialog). */
  initialFocus?: () => HTMLElement | null;
  /** Where focus goes after closing when the opener is gone (re-rendered or removed meanwhile). Default: the main region. */
  returnFocus?: () => HTMLElement | null;
  /**
   * While this returns true, navigation (closeOverlays) leaves the dialog open. For content shown once that
   * the page behind may re-render under, such as a new recovery code (#205).
   */
  persistent?: () => boolean;
  /**
   * Asked before Escape or × dismisses the dialog; false (or a promise of false) keeps it open. Typically a
   * confirm() for "did you save it?". Actions and close() from code are not asked.
   */
  beforeDismiss?: () => boolean | Promise<boolean>;
}

export interface DialogHandle<R extends string> {
  el: HTMLDialogElement;
  body: HTMLElement;
  /** The chosen action's value, or null when dismissed (Escape, ×, navigation). */
  result: Promise<R | null>;
  close: (value: R | null) => void;
  button: (value: R) => HTMLButtonElement | undefined;
}

type ModalKind = { kind: "dialog"; size: DialogSize } | { kind: "sheet"; side: SheetSide };

function toneClass(tone: ActionTone | undefined): string {
  if (tone === "primary") return "btn btn-primary";
  if (tone === "danger") return "btn btn-danger";
  return "btn btn-ghost";
}

function showModal<R extends string>(kind: ModalKind, opts: DialogOptions<R>): DialogHandle<R> {
  const id = nextId("ov");
  const titleId = `${id}-title`;
  const descId = `${id}-desc`;
  const withHeader = opts.header !== false;
  const actions = opts.actions ?? [];
  const variant = kind.kind === "dialog" ? `ov-dialog is-${kind.size}` : `ov-sheet is-${kind.side}`;
  const el = h("dialog", {
    class: `${variant}${opts.className ? ` ${opts.className}` : ""}`,
    id,
    role: opts.role === "alertdialog" ? "alertdialog" : null,
    "aria-labelledby": withHeader ? titleId : null,
    "aria-label": withHeader ? null : opts.title,
    "aria-describedby": opts.role === "alertdialog" ? descId : null,
    tabindex: -1,
  });
  const body = h("div", { class: "ov-body", id: descId }, opts.body);
  const buttons = new Map<R, HTMLButtonElement>();
  let busy = false;
  let settled = false;
  let resolveResult: (value: R | null) => void = () => undefined;
  let rejectResult: (err: unknown) => void = () => undefined;
  const result = new Promise<R | null>((resolve, reject) => {
    resolveResult = resolve;
    rejectResult = reject;
  });

  const active = document.activeElement;
  // The opener gets focus back on close (<body> counts as none: e.g. a busy confirm disabled its focused button).
  const opener = active instanceof HTMLElement && active !== document.body ? active : null;
  const entry: ModalEntry = { el, opener, dismiss: () => close(null), persistent: () => opts.persistent?.() === true };

  function finish(): void {
    busy = false;
    if (el.open) el.close();
    const wasTop = modals.remove(entry, (above, closing) => above === null || closing.el.contains(above));
    syncScrollLock();
    // Gone for assistive tech and input at once; only its exit transition is still painted.
    el.inert = true;
    el.setAttribute("aria-hidden", "true");
    removeAfterExit(el);
    if (wasTop) restoreFocus(entry.opener !== null && entry.opener.isConnected ? entry.opener : (opts.returnFocus?.() ?? null));
  }

  function close(value: R | null): void {
    if (settled) return;
    settled = true;
    finish();
    resolveResult(value);
  }

  /** Escape or ×: asks `beforeDismiss` first, when there is one. */
  let asking = false;
  function requestDismiss(): void {
    if (busy || settled || asking) return;
    const guard = opts.beforeDismiss;
    if (guard === undefined) return close(null);
    asking = true;
    void Promise.resolve(guard()).then(
      (ok) => {
        asking = false;
        if (ok) close(null);
      },
      () => {
        asking = false;
      },
    );
  }

  function choose(action: DialogAction<R>): void {
    if (busy || settled) return;
    const run = action.run;
    if (run === undefined) return close(action.value);
    busy = true;
    for (const b of buttons.values()) b.disabled = true;
    closeBtn?.setAttribute("disabled", "");
    const btn = buttons.get(action.value);
    if (btn !== undefined && action.busyLabel !== undefined) btn.textContent = action.busyLabel;
    el.setAttribute("aria-busy", "true");
    run().then(
      () => close(action.value),
      (err: unknown) => {
        if (settled) return;
        if (action.stayOpenOn?.(err) === true) {
          busy = false;
          for (const [value, b] of buttons) b.disabled = actions.find((a) => a.value === value)?.disabled === true;
          closeBtn?.removeAttribute("disabled");
          if (btn !== undefined) btn.textContent = action.label;
          el.removeAttribute("aria-busy");
          return;
        }
        settled = true;
        finish();
        rejectResult(err);
      },
    );
  }

  for (const action of actions) {
    const btn = h(
      "button",
      { type: "button", class: toneClass(action.tone), disabled: action.disabled === true, "data-action": action.value },
      action.label,
    );
    btn.addEventListener("click", () => choose(action));
    buttons.set(action.value, btn);
  }

  const showClose = opts.closeButton ?? actions.length === 0;
  const closeBtn = showClose
    ? h("button", { type: "button", class: "ov-close", "aria-label": TV().close, title: TV().close, onclick: requestDismiss }, h("span", { "aria-hidden": "true" }, "×"))
    : null;

  appendChildren(el, [
    withHeader ? h("header", { class: "ov-head" }, h("h2", { class: "ov-title", id: titleId }, opts.title), closeBtn) : closeBtn,
    body,
    actions.length > 0 ? h("footer", { class: "ov-actions" }, [...buttons.values()]) : null,
  ]);

  // Escape: the native cancel would close at once; route it through close() so focus and the promise follow.
  el.addEventListener("cancel", (ev) => {
    ev.preventDefault();
    requestDismiss();
  });
  // A close we did not ask for (the browser's close watcher after a repeated Escape) still settles, unless the
  // dialog must ask first: then it opens again and asks.
  el.addEventListener("close", () => {
    if (settled) return;
    if (opts.beforeDismiss === undefined) return close(null);
    if (!el.open) el.showModal();
    requestDismiss();
  });
  el.addEventListener("keydown", (ev) => {
    if (modals.top() === entry) trapTab(el, ev);
  });
  if (kind.kind === "sheet") {
    // Sheets close on a backdrop click: it lands on the <dialog> itself, outside its box.
    el.addEventListener("click", (ev) => {
      if (ev.target !== el || busy) return;
      const r = el.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) requestDismiss();
    });
  }

  closeMenu();
  document.body.append(el);
  modals.push(entry);
  syncScrollLock();
  el.showModal();
  const first =
    opts.initialFocus?.() ??
    actions.reduce<HTMLButtonElement | null>((found, a) => found ?? (a.autofocus === true ? (buttons.get(a.value) ?? null) : null), null) ??
    tabbables(body)[0] ??
    null;
  (first ?? el).focus();

  return { el, body, result, close, button: (value) => buttons.get(value) };
}

/** A modal dialog. Most callers only need the result: use openDialog(). */
export function showDialog<R extends string>(opts: DialogOptions<R>): DialogHandle<R> {
  return showModal({ kind: "dialog", size: opts.size ?? "md" }, opts);
}

/** Opens a modal dialog and resolves with the chosen action's value (null when dismissed). */
export function openDialog<R extends string>(opts: DialogOptions<R>): Promise<R | null> {
  return showDialog(opts).result;
}

/* ---------- confirm ---------- */

export interface ConfirmOptions {
  title: string;
  /** States the full cost of the action before it is confirmed. */
  body: Child;
  confirmLabel: string;
  cancelLabel?: string;
  /** danger: red confirm button, for destructive actions. */
  tone?: "default" | "danger";
  /** The confirm button stays disabled until this exact text is typed (destructive, hard-to-undo actions). */
  typedName?: string;
  /** A secondary line under the body. */
  note?: string;
  /** Runs before the dialog closes (see DialogAction.run); a rejection rejects the returned promise. */
  run?: () => Promise<void>;
  busyLabel?: string;
  returnFocus?: () => HTMLElement | null;
}

/**
 * Asks before an action. Resolves true when confirmed (after `run`, if given), false when cancelled.
 * Focus starts on Cancel (the safe choice), or on the name field when `typedName` is set.
 */
export async function confirm(opts: ConfirmOptions): Promise<boolean> {
  const typed = opts.typedName;
  const inputId = nextId("ov-typed");
  const input =
    typed !== undefined
      ? h("input", {
          type: "text",
          id: inputId,
          class: "input ov-typed-input",
          autocomplete: "off",
          autocapitalize: "off",
          spellcheck: "false",
          dir: "auto",
          "aria-describedby": `${inputId}-hint`,
        })
      : null;
  const bodyEl = typeof opts.body === "string" ? h("p", {}, opts.body) : opts.body;
  const handle = showModal<"cancel" | "ok">(
    { kind: "dialog", size: "sm" },
    {
      title: opts.title,
      role: "alertdialog",
      className: `ov-confirm${opts.tone === "danger" ? " is-danger" : ""}`,
      body: [
        bodyEl,
        opts.note !== undefined ? h("p", { class: "muted small" }, opts.note) : null,
        input !== null && typed !== undefined
          ? h(
              "div",
              { class: "ov-typed" },
              h("label", { for: inputId, class: "ov-typed-label" }, TV().typeToConfirmBefore, h("code", { class: "ov-typed-name", dir: "auto" }, typed), TV().typeToConfirmAfter),
              input,
              h("p", { class: "muted small ov-typed-hint", id: `${inputId}-hint` }, TV().typedNameHint),
            )
          : null,
      ],
      actions: [
        { value: "cancel", label: opts.cancelLabel ?? TV().cancel, tone: "ghost", autofocus: typed === undefined },
        {
          value: "ok",
          label: opts.confirmLabel,
          tone: opts.tone === "danger" ? "danger" : "primary",
          disabled: typed !== undefined,
          run: opts.run,
          busyLabel: opts.busyLabel,
        },
      ],
      initialFocus: input !== null ? () => input : undefined,
      returnFocus: opts.returnFocus,
    },
  );
  if (input !== null && typed !== undefined) {
    const ok = handle.button("ok");
    input.addEventListener("input", () => {
      if (ok !== undefined && handle.el.getAttribute("aria-busy") !== "true") ok.disabled = input.value !== typed;
    });
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && ok !== undefined && !ok.disabled) {
        ev.preventDefault();
        ok.click();
      }
    });
  }
  return (await handle.result) === "ok";
}

/* ---------- sheet ---------- */

export type SheetSide = "start" | "end" | "bottom";

export interface SheetOptions<R extends string = string> extends Omit<DialogOptions<R>, "size"> {
  side: SheetSide;
}

/** A modal panel anchored to the inline-start, inline-end or bottom edge (row detail, filters, mobile sidebar). */
export function openSheet<R extends string = string>(opts: SheetOptions<R>): DialogHandle<R> {
  return showModal({ kind: "sheet", side: opts.side }, { ...opts, closeButton: opts.closeButton ?? true });
}

/* ---------- anchored popover (non-modal) ---------- */

export interface AnchoredPanel {
  show: (anchor: HTMLElement) => void;
  hide: () => void;
  isOpen: () => boolean;
  anchor: () => HTMLElement | null;
  place: () => void;
}

interface AnchoredOptions {
  align?: "start" | "end";
  onOpen?: (anchor: HTMLElement) => void;
  onClose?: (anchor: HTMLElement | null) => void;
  /** Close when focus leaves the panel (non-modal panels must never keep focus behind them). */
  closeOnFocusOut?: boolean;
}

/**
 * Turns `panel` into a top-layer popover placed next to whichever anchor shows it. Light dismiss (outside
 * click, Escape) comes from popover="auto"; without the Popover API the panel falls back to `hidden` with
 * the same dismissal done by hand. Focus goes back to the anchor when the panel closes with focus inside.
 */
function anchoredPanel(panel: HTMLElement, opts: AnchoredOptions = {}): AnchoredPanel {
  const native = supportsPopover();
  let current: HTMLElement | null = null;
  if (native) panel.setAttribute("popover", "auto");
  else panel.hidden = true;
  panel.classList.add("ov-popover");

  const isOpen = (): boolean => (native ? panel.matches(":popover-open") : !panel.hidden);
  const place = (): void => {
    if (current === null) return;
    const a = current.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    const root = document.documentElement;
    // Physical left/top on purpose: they are viewport coordinates from getBoundingClientRect, and
    // placeAnchored already mirrors the alignment for RTL.
    const pos = placeAnchored(a, p, { width: root.clientWidth, height: window.innerHeight }, { align: opts.align ?? "end", rtl: isRtl() });
    panel.style.left = `${pos.left}px`;
    panel.style.top = `${pos.top}px`;
    // grow from the trigger: the CSS enter/exit transform scales around this point (Soft UI motion)
    const from = anchorOrigin(a, pos, p);
    panel.dataset.side = from.side;
    panel.style.transformOrigin = from.origin;
  };

  const opened = (): void => {
    if (current === null) return;
    current.setAttribute("aria-expanded", "true");
    place();
    opts.onOpen?.(current);
  };
  const closed = (): void => {
    const anchor = current;
    current = null;
    anchor?.setAttribute("aria-expanded", "false");
    opts.onClose?.(anchor);
    const active = document.activeElement;
    if (anchor !== null && (active === null || active === document.body || panel.contains(active))) restoreFocus(anchor);
  };

  const onDocPointer = (ev: PointerEvent): void => {
    const t = ev.target;
    if (t instanceof Node && !panel.contains(t) && current !== null && !current.contains(t)) hide();
  };
  const onDocKey = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape") hide();
  };

  function show(anchor: HTMLElement): void {
    if (isOpen()) {
      if (current === anchor) return;
      hide();
    }
    current = anchor;
    if (native) {
      panel.showPopover();
    } else {
      panel.hidden = false;
      document.addEventListener("pointerdown", onDocPointer, true);
      document.addEventListener("keydown", onDocKey);
    }
    opened();
  }
  function hide(): void {
    if (!isOpen()) return;
    if (native) {
      panel.hidePopover();
    } else {
      panel.hidden = true;
      document.removeEventListener("pointerdown", onDocPointer, true);
      document.removeEventListener("keydown", onDocKey);
    }
    closed();
  }

  // show() and hide() update the state synchronously. The toggle event is async and coalesced, so it only
  // matters for the browser's own light dismiss (an outside click or Escape).
  if (native) {
    panel.addEventListener("toggle", (ev) => {
      if (ev instanceof ToggleEvent && ev.newState === "closed" && current !== null && !isOpen()) closed();
    });
  }
  if (opts.closeOnFocusOut !== false) {
    panel.addEventListener("focusout", (ev) => {
      const next = ev.relatedTarget;
      if (next instanceof Node && !panel.contains(next) && next !== current) hide();
    });
  }
  window.addEventListener("resize", () => {
    if (isOpen()) place();
  });
  return { show, hide, isOpen, anchor: () => current, place };
}

/**
 * Wires `anchor` to toggle a panel. A pointer press on the anchor of an open panel closes it: light dismiss
 * already ran on that press, so the click must not open it again.
 */
function bindAnchor(anchor: HTMLElement, panel: AnchoredPanel, open: () => void): void {
  let openAtPress = false;
  anchor.addEventListener("pointerdown", () => {
    openAtPress = panel.isOpen() && panel.anchor() === anchor;
  });
  anchor.addEventListener("click", () => {
    const wasOpen = openAtPress || (panel.isOpen() && panel.anchor() === anchor);
    openAtPress = false;
    if (wasOpen) panel.hide();
    else open();
  });
}

export interface PopoverControl {
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  place: () => void;
}

/**
 * A non-modal panel (role=dialog) anchored to a button: the ⚙ display settings, filters, tooltips with
 * content. `onOpen` usually moves focus into the panel.
 */
export function popover(
  anchor: HTMLButtonElement,
  panel: HTMLElement,
  opts: { align?: "start" | "end"; onOpen?: () => void; onClose?: () => void } = {},
): PopoverControl {
  if (panel.id === "") panel.id = nextId("ov-pop");
  anchor.setAttribute("aria-controls", panel.id);
  anchor.setAttribute("aria-expanded", "false");
  const ctl = anchoredPanel(panel, { align: opts.align, onOpen: () => opts.onOpen?.(), onClose: () => opts.onClose?.() });
  bindAnchor(anchor, ctl, () => ctl.show(anchor));
  return { open: () => ctl.show(anchor), close: ctl.hide, isOpen: ctl.isOpen, place: ctl.place };
}

/* ---------- menu (APG menu button) ---------- */

export interface MenuItem {
  label: string;
  tone?: "danger";
  disabled?: boolean;
  /** a checkable row (menuitemcheckbox): the menu reserves a start gutter for the check mark */
  checked?: boolean;
  run: () => void;
}

export type MenuItems = readonly MenuItem[] | (() => readonly MenuItem[]);

export interface MenuControl {
  open: (focus?: "first" | "last") => void;
  close: () => void;
}

const MENU_ID = "ov-menu";
let menuPanel: { el: HTMLElement; ctl: AnchoredPanel } | null = null;
let typeBuffer = "";
let typeTimer: number | null = null;

function menuItemsOf(el: HTMLElement): HTMLElement[] {
  return [...el.querySelectorAll<HTMLElement>("[role=menuitem], [role=menuitemcheckbox]")];
}

/** One shared menu element in the top layer, so table scrollers never clip it. */
function sharedMenu(): { el: HTMLElement; ctl: AnchoredPanel } {
  if (menuPanel !== null && menuPanel.el.isConnected) return menuPanel;
  const el = h("div", { class: "ov-menu", role: "menu", id: MENU_ID, tabindex: -1 });
  const ctl = anchoredPanel(el, { align: "end", closeOnFocusOut: true });
  el.addEventListener("keydown", (ev) => {
    const items = menuItemsOf(el);
    const active = document.activeElement;
    const index = active instanceof HTMLElement ? items.indexOf(active) : -1;
    if (ev.key === "Tab") {
      // APG: Tab closes the menu and moves on from the menu button. Focusing the anchor before the browser's
      // default Tab action makes that action continue from the anchor.
      const anchor = ctl.anchor();
      ctl.hide();
      anchor?.focus();
      return;
    }
    if (ev.key === "Escape" && !supportsPopover()) {
      ev.preventDefault();
      ctl.hide();
      return;
    }
    const target = menuKeyTarget(ev.key, index, items.length);
    if (target !== null) {
      ev.preventDefault();
      items[target]?.focus();
      return;
    }
    if (ev.key.length === 1 && ev.key !== " " && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      typeBuffer += ev.key;
      if (typeTimer !== null) window.clearTimeout(typeTimer);
      typeTimer = window.setTimeout(() => (typeBuffer = ""), 500);
      const match = typeaheadMatch(
        items.map((it) => it.textContent ?? ""),
        typeBuffer,
        index,
      );
      if (match >= 0) {
        ev.preventDefault();
        items[match]?.focus();
      }
    }
  });
  document.body.append(el);
  menuPanel = { el, ctl };
  return menuPanel;
}

/** Closes the shared menu if it is open (focus returns to its button). */
export function closeMenu(): void {
  if (menuPanel !== null && menuPanel.ctl.isOpen()) menuPanel.ctl.hide();
}

/**
 * Makes `anchor` an APG menu button for `items` (a function is read each time the menu opens). Click,
 * Enter or Space opens it on the first item, ArrowDown/ArrowUp on the first/last; inside, arrows, Home/End
 * and typeahead move, Enter/Space activate, Escape closes and returns focus to the button, Tab closes.
 * Choosing an item closes the menu and returns focus to the button before the item runs, so a dialog it
 * opens returns focus there too.
 */
export function menu(anchor: HTMLButtonElement, items: MenuItems, opts: { label?: string } = {}): MenuControl {
  anchor.setAttribute("aria-haspopup", "menu");
  anchor.setAttribute("aria-expanded", "false");
  anchor.setAttribute("aria-controls", MENU_ID);

  const open = (focus: "first" | "last" = "first"): void => {
    const { el, ctl } = sharedMenu();
    if (ctl.isOpen()) ctl.hide();
    const list = typeof items === "function" ? items() : items;
    el.setAttribute("aria-label", opts.label ?? anchor.getAttribute("aria-label") ?? anchor.textContent ?? "");
    el.replaceChildren(
      ...list.map((item) => {
        const btn = h(
          "button",
          {
            type: "button",
            role: item.checked === undefined ? "menuitem" : "menuitemcheckbox",
            tabindex: -1,
            class: `ov-menu-item${item.tone === "danger" ? " is-danger" : ""}`,
            "aria-disabled": item.disabled === true ? "true" : null,
            "aria-checked": item.checked === undefined ? null : String(item.checked),
          },
          item.checked === undefined ? null : h("span", { class: "ov-menu-check", "aria-hidden": "true" }, "✓"),
          item.label,
        );
        btn.addEventListener("click", () => {
          if (item.disabled === true) return;
          ctl.hide();
          anchor.focus();
          item.run();
        });
        return btn;
      }),
    );
    ctl.show(anchor);
    const all = menuItemsOf(el);
    (focus === "last" ? all[all.length - 1] : all[0])?.focus();
  };

  const { ctl } = sharedMenu();
  bindAnchor(anchor, ctl, () => open("first"));
  anchor.addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
    ev.preventDefault();
    open(ev.key === "ArrowUp" ? "last" : "first");
  });
  return { open, close: () => (ctl.anchor() === anchor ? ctl.hide() : undefined) };
}

/* ---------- toasts ---------- */

export type Tone = "success" | "info" | "warning" | "error";

export interface ToastOptions {
  tone: Tone;
  text: string;
  /** One button in the toast (e.g. Undo for a soft delete); choosing it dismisses the toast. */
  action?: { label: string; run: () => void };
  /**
   * Milliseconds before it dismisses itself; 0 keeps it until dismissed. Default: 6000 for success and info,
   * 0 for warning and error (errors never dismiss themselves, WCAG 2.2.1). The timer pauses while the toast is
   * hovered or focused.
   */
  timeout?: number;
}

export interface ToastHandle {
  dismiss: () => void;
}

const TOAST_MAX = 3;
const TOAST_DEFAULT_MS = 6000;
type ToastEntry = { el: HTMLElement; countEl: HTMLElement; timeout: number; timer: number | null; deadline: number; remaining: number };
const toastQueue = new ToastQueue<ToastEntry>(TOAST_MAX);
let toastHostEl: HTMLElement | null = null;

/**
 * The one polite live region for every toast. It exists before the first toast and individual toasts have no
 * role of their own, so nothing is announced twice. It sits in the page at --z-toast (a modal's top layer
 * and inert backdrop cover it, so a toast raised during a modal is read and usable once the modal closes).
 */
function toastHost(): HTMLElement {
  if (toastHostEl === null || !toastHostEl.isConnected) {
    toastHostEl = h("div", { class: "toast-host", "aria-live": "polite", "aria-relevant": "additions text" });
    const pause = (): void => {
      for (const key of toastQueue.keys()) {
        const e = toastQueue.get(key);
        if (e === undefined || e.timer === null) continue;
        window.clearTimeout(e.timer);
        e.timer = null;
        e.remaining = Math.max(1000, e.deadline - Date.now());
      }
    };
    const resume = (): void => {
      if (toastHostEl?.matches(":hover") === true || toastHostEl?.contains(document.activeElement) === true) return;
      for (const key of toastQueue.keys()) {
        const e = toastQueue.get(key);
        if (e !== undefined && e.timeout > 0 && e.timer === null) arm(key, e, e.remaining);
      }
    };
    toastHostEl.addEventListener("pointerenter", pause);
    toastHostEl.addEventListener("focusin", pause);
    toastHostEl.addEventListener("pointerleave", resume);
    toastHostEl.addEventListener("focusout", () => window.setTimeout(resume, 0));
    document.body.append(toastHostEl);
  }
  return toastHostEl;
}

function arm(key: string, entry: ToastEntry, ms: number): void {
  if (entry.timer !== null) window.clearTimeout(entry.timer);
  entry.deadline = Date.now() + ms;
  entry.remaining = ms;
  entry.timer = window.setTimeout(() => removeToast(key), ms);
}

function removeToast(key: string): void {
  const entry = toastQueue.get(key);
  if (entry === undefined) return;
  if (entry.timer !== null) window.clearTimeout(entry.timer);
  toastQueue.delete(key);
  const hadFocus = entry.el.contains(document.activeElement);
  entry.el.classList.add("is-leaving");
  entry.el.inert = true;
  removeAfterExit(entry.el);
  if (hadFocus) restoreFocus(null);
}

function toneLabel(tone: Tone): string {
  const t = TV();
  return { success: t.toneSuccess, info: t.toneInfo, warning: t.toneWarning, error: t.toneError }[tone];
}

const TONE_ICON: Record<Tone, string> = { success: "✓", info: "i", warning: "!", error: "✕" };

/**
 * Shows a toast. The same tone and text never stack: a repeat bumps a "×n" count (and restarts its timer).
 * At most 3 are on screen; the oldest goes first.
 */
export function toast(opts: ToastOptions): ToastHandle {
  const key = `${opts.tone}\u0000${opts.text}`;
  const timeout = opts.timeout ?? (opts.tone === "success" || opts.tone === "info" ? TOAST_DEFAULT_MS : 0);
  const host = toastHost();
  const added = toastQueue.add(key, () => {
    const countEl = h("span", { class: "toast-count", hidden: true });
    const action = opts.action;
    const el = h(
      "div",
      { class: `toast toast-${opts.tone}`, "data-tone": opts.tone },
      h("span", { class: "toast-icon", "aria-hidden": "true" }, TONE_ICON[opts.tone]),
      h("p", { class: "toast-text" }, h("span", { class: "visually-hidden" }, toneLabel(opts.tone), " "), opts.text, " ", countEl),
      action !== undefined
        ? h(
            "button",
            {
              type: "button",
              class: "btn btn-ghost btn-sm toast-action",
              onclick: () => {
                removeToast(key);
                action.run();
              },
            },
            action.label,
          )
        : null,
      h("button", { type: "button", class: "toast-close", "aria-label": TV().dismiss, title: TV().dismiss, onclick: () => removeToast(key) }, h("span", { "aria-hidden": "true" }, "×")),
    );
    return { el, countEl, timeout, timer: null, deadline: 0, remaining: timeout };
  });
  const entry = added.value;
  if (added.isNew) host.append(entry.el);
  else {
    entry.countEl.textContent = TV().toastCount(added.count);
    entry.countEl.hidden = false;
  }
  for (const gone of added.evicted) {
    if (gone.value.timer !== null) window.clearTimeout(gone.value.timer);
    const hadFocus = gone.value.el.contains(document.activeElement);
    gone.value.el.remove();
    if (hadFocus) restoreFocus(null);
  }
  if (entry.timeout > 0) arm(key, entry, entry.timeout);
  return { dismiss: () => removeToast(key) };
}

/* ---------- banner ---------- */

export interface BannerOptions {
  tone: Tone;
  text: string;
  dismissible?: boolean;
  onDismiss?: () => void;
  /** Names the banner as a region ("Announcement"); without it the banner is a plain status line. */
  label?: string;
  className?: string;
  /** One button after the text (e.g. "Create account"); its label is re-read on every update. */
  action?: { label: () => string; run: () => void };
  /** A quieter second button after `action` (a ghost button, e.g. "Sign in"); its label is re-read on every update. */
  secondaryAction?: { label: () => string; run: () => void };
  /**
   * #228: the banner can fold to one line (`setCompact(true)`, on case routes): the text is cut with an ellipsis
   * and a More/Less disclosure button (aria-expanded) shows the rest. The button appears only when the text is cut.
   */
  expandable?: boolean;
}

export interface BannerHandle {
  el: HTMLElement;
  /** Changes the tone or text in place (the live region stays, so the change is announced). */
  update: (next: { tone?: Tone; text?: string }) => void;
  show: () => void;
  hide: () => void;
  /** With `expandable`: one line (true) or the whole text (false). Folding again collapses an expanded text. */
  setCompact: (on: boolean) => void;
}

/**
 * An inline message under the page header (announcements, freeze, offline, a failed action). The caller
 * places `el`; it starts visible. Dismissing hides it, calls `onDismiss`, and moves focus to the main region.
 */
export function banner(opts: BannerOptions): BannerHandle {
  let tone = opts.tone;
  const icon = h("span", { class: "banner-icon", "aria-hidden": "true" });
  const toneEl = h("span", { class: "visually-hidden" });
  const text = h("span", { class: "banner-text-body", dir: "auto" });
  const live = h("p", { class: "banner-text", "aria-live": "polite", id: opts.expandable === true ? nextId("banner-text") : null }, toneEl, text);
  // #228: the one-line fold. A disclosure button, shown only while the text is cut (measured, not guessed).
  const more =
    opts.expandable === true
      ? h("button", { type: "button", class: "btn btn-ghost btn-sm banner-more", "aria-expanded": "false", "aria-controls": live.id, hidden: true })
      : null;
  let compact = false;
  let expanded = false;
  const paintMore = (): void => {
    if (more === null) return;
    el.classList.toggle("is-compact", compact && !expanded);
    more.setAttribute("aria-expanded", String(expanded));
    more.textContent = expanded ? TN().less : TN().more;
    more.title = expanded ? TN().lessLabel : TN().moreLabel;
    // cut = the one-line text is wider than its box; an expanded text keeps its Less button
    // the text body carries the clip (B-02), the paragraph is measured too for safety
    const cut = text.scrollWidth > text.clientWidth + 1 || live.scrollWidth > live.clientWidth + 1;
    more.hidden = !compact || (!expanded && !cut);
  };
  more?.addEventListener("click", () => {
    expanded = !expanded;
    paintMore();
  });
  const close =
    opts.dismissible === true
      ? h("button", { type: "button", class: "banner-close", "aria-label": TV().dismiss, title: TV().dismiss }, h("span", { "aria-hidden": "true" }, "×"))
      : null;
  const action = opts.action === undefined ? null : h("button", { type: "button", class: "btn btn-sm banner-action" });
  if (action !== null && opts.action !== undefined) action.addEventListener("click", opts.action.run);
  const second = opts.secondaryAction === undefined ? null : h("button", { type: "button", class: "btn btn-sm btn-ghost banner-action" });
  if (second !== null && opts.secondaryAction !== undefined) second.addEventListener("click", opts.secondaryAction.run);
  const actions = action !== null && second !== null ? h("div", { class: "banner-actions" }, action, second) : (action ?? second);
  const el = h(
    "div",
    { class: `banner${opts.className ? ` ${opts.className}` : ""}`, role: opts.label !== undefined ? "region" : null, "aria-label": opts.label ?? null },
    icon,
    live,
    more,
    actions,
    close,
  );
  // The cut changes with the width (and with the text): re-measure while folded.
  if (more !== null && typeof ResizeObserver !== "undefined") new ResizeObserver(() => paintMore()).observe(el);
  const paint = (): void => {
    el.dataset.tone = tone;
    if (action !== null && opts.action !== undefined) action.textContent = opts.action.label();
    if (second !== null && opts.secondaryAction !== undefined) second.textContent = opts.secondaryAction.label();
    icon.textContent = TONE_ICON[tone];
    toneEl.textContent = `${toneLabel(tone)} `;
    close?.setAttribute("aria-label", TV().dismiss);
    paintMore();
  };
  close?.addEventListener("click", () => {
    const hadFocus = el.contains(document.activeElement);
    el.hidden = true;
    opts.onDismiss?.();
    if (hadFocus) restoreFocus(null);
  });
  text.textContent = opts.text; // textContent only: banner text may be admin-authored
  paint();
  return {
    el,
    update: (next) => {
      if (next.tone !== undefined) tone = next.tone;
      if (next.text !== undefined && text.textContent !== next.text) text.textContent = next.text;
      paint();
    },
    show: () => {
      el.hidden = false;
      paintMore();
    },
    hide: () => void (el.hidden = true),
    setCompact: (on) => {
      if (compact === on && !(on && expanded)) return;
      compact = on;
      expanded = false;
      paintMore();
    },
  };
}

/* ---------- tooltip (secondary details on hover and focus) ---------- */

/** How long the pointer must rest on a trigger before its tooltip opens (focus opens it at once). */
const TOOLTIP_DELAY_MS = 400;
/** Grace period for moving the pointer from the trigger onto the tooltip (WCAG 1.4.13: hoverable). */
const TOOLTIP_HIDE_MS = 150;

let tooltipEl: HTMLElement | null = null;
let tooltipOwner: HTMLElement | null = null;
let tooltipShowTimer: number | undefined;
let tooltipHideTimer: number | undefined;

function sharedTooltip(): HTMLElement {
  if (tooltipEl !== null && tooltipEl.isConnected) return tooltipEl;
  const el = h("div", { class: "ov-tooltip", role: "tooltip", id: nextId("ov-tip") });
  if (supportsPopover()) el.setAttribute("popover", "manual"); // manual: never closes an open menu or popover
  else el.hidden = true;
  el.addEventListener("pointerenter", () => window.clearTimeout(tooltipHideTimer));
  el.addEventListener("pointerleave", () => scheduleTooltipHide());
  document.body.append(el);
  tooltipEl = el;
  return el;
}

/** Adds or removes one id in an element's aria-describedby, keeping ids that others put there (form hints). */
function describedBy(el: HTMLElement, id: string, on: boolean): void {
  const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((v) => v !== "" && v !== id);
  if (on) ids.push(id);
  if (ids.length > 0) el.setAttribute("aria-describedby", ids.join(" "));
  else el.removeAttribute("aria-describedby");
}

function hideTooltipNow(): void {
  window.clearTimeout(tooltipShowTimer);
  window.clearTimeout(tooltipHideTimer);
  const el = tooltipEl;
  if (el === null) return;
  if (supportsPopover()) {
    if (el.matches(":popover-open")) el.hidePopover();
  } else el.hidden = true;
  if (tooltipOwner !== null) describedBy(tooltipOwner, el.id, false);
  tooltipOwner = null;
}

function scheduleTooltipHide(): void {
  window.clearTimeout(tooltipHideTimer);
  tooltipHideTimer = window.setTimeout(hideTooltipNow, TOOLTIP_HIDE_MS);
}

function showTooltip(anchor: HTMLElement, content: () => Child): void {
  // A hover timer can fire after its anchor left the page (a route change, a redraw): show nothing then (#282).
  if (!anchor.isConnected) return;
  // Never cover the anchor's own open menu or popover with its tooltip.
  if (anchor.getAttribute("aria-expanded") === "true") return;
  window.clearTimeout(tooltipHideTimer);
  const el = sharedTooltip();
  el.replaceChildren();
  appendChildren(el, [content()]);
  if (tooltipOwner !== null && tooltipOwner !== anchor) describedBy(tooltipOwner, el.id, false);
  tooltipOwner = anchor;
  describedBy(anchor, el.id, true);
  if (supportsPopover()) {
    if (!el.matches(":popover-open")) el.showPopover();
  } else el.hidden = false;
  const root = document.documentElement;
  const pos = placeAnchored(anchor.getBoundingClientRect(), el.getBoundingClientRect(), { width: root.clientWidth, height: window.innerHeight }, { align: "start", rtl: isRtl() });
  el.style.left = `${pos.left}px`;
  el.style.top = `${pos.top}px`;
}

document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && tooltipOwner !== null) hideTooltipNow(); // dismissible without moving focus
});

/**
 * Secondary details for `anchor`, shown on hover (after a short delay) and on keyboard focus, linked with
 * aria-describedby while visible. Meets WCAG 1.4.13: Escape dismisses it, the pointer can move onto it, and it
 * stays until the pointer or focus leaves. Keep the visible label enough to act on; put the rest here. Touch
 * screens have no hover, so never hide anything a player needs only in a tooltip.
 */
export function tooltip(anchor: HTMLElement, content: Child | (() => Child)): void {
  const get = typeof content === "function" ? content : (): Child => content;
  // After a click the pointer has done its job: no tooltip until it leaves the anchor, even when the page moves
  // the anchor under it (the Explorer redraws its file list on a pick, #217), so it never covers what opened.
  let clicked = false;
  anchor.addEventListener("pointerenter", (ev) => {
    if (ev.pointerType === "touch" || clicked) return;
    window.clearTimeout(tooltipShowTimer);
    tooltipShowTimer = window.setTimeout(() => showTooltip(anchor, get), TOOLTIP_DELAY_MS);
  });
  anchor.addEventListener("pointerleave", () => {
    clicked = false;
    window.clearTimeout(tooltipShowTimer);
    if (tooltipOwner === anchor) scheduleTooltipHide();
  });
  anchor.addEventListener("focus", () => {
    if (anchor.matches(":focus-visible")) showTooltip(anchor, get);
  });
  anchor.addEventListener("blur", () => {
    if (tooltipOwner === anchor) hideTooltipNow();
  });
  anchor.addEventListener("click", (ev) => {
    if (ev.detail > 0) clicked = true; // a pointer click (a key press on a button reports detail 0)
    window.clearTimeout(tooltipShowTimer); // a hover timer still pending must not fire over what the click opened
    if (tooltipOwner === anchor) hideTooltipNow();
  });
}
