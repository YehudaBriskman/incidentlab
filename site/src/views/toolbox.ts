// Command rows and the case workspace's Commands tab (#281; it replaced the Toolbox page).
// The free part of a command is its `syntax` (a template with <placeholders>). The runnable command is paid
// for (SCORING.COMMAND_COST on the active stage) and comes from `progress.unlocked.commands`, never from the
// bundled content: production builds strip `command` / `powershell` / `lab` from the case JSON.
// A command has up to three shells: Bash (always), PowerShell and Lab (the lab image, lab/README.md, #149), each
// shown only when the item has that variant. One switch per list picks the shell for every row (#214).
import { QUESTION_ORDER, SCORING, type ProgressView, type QuestionId, type StageProgress } from "../../shared/contract";
import type { Case } from "../../shared/case";
import { revealCommand } from "../lib/api";
import { commandLockedUntil, toolStages } from "../lib/command-stage";
import { announce, copyButton, h, html, setChildren, type Child } from "../lib/dom";
import { bidiProse } from "../lib/bidi";
import { confirm, tooltip } from "../lib/overlay";
import "../player.css";
import { playErrorText, recoverFromWrite } from "../lib/errors";
import { handleAuthLoss } from "../lib/auth-loss";
import { md } from "../lib/markdown";
import { loadSettings } from "../shell/settings";
import { caseVersion } from "../content/load";
import { labRunCommand, labTemplate } from "../lib/labs";
import { TA } from "../i18n/strings-account";
import { TG } from "../i18n/strings-game";
import { T } from "../i18n/strings-player";
import { TP } from "../i18n/strings-play";
import { TS } from "../i18n/strings-shell";
import { TW } from "../i18n/strings-case";

type ToolItem = Case["toolbox"][number]["items"][number];
type Shell = "bash" | "powershell" | "lab";
const SHELLS: readonly Shell[] = ["bash", "powershell", "lab"];
const shellLabel = (k: Shell): string => (k === "bash" ? "Bash" : k === "powershell" ? "PowerShell" : TG().labTab);

/** What a command card needs to know about the player. `progress: null` = signed out (or the admin). */
export type CommandContext = {
  readonly caseId: string;
  readonly progress: ProgressView | null;
  /** `revealedTool`: the command just bought, so the page can keep the player at that card (#210). */
  readonly onProgress: (next: ProgressView, revealedTool?: string) => void;
  /** toolbox item id -> the stages that list it (audit D-02): such a command is sold only on one of them */
  readonly toolStages?: ReadonlyMap<string, readonly QuestionId[]>;
};

function readShell(): Shell {
  try {
    const stored = window.localStorage.getItem("il.pref.shell");
    return SHELLS.find((k) => k === stored) ?? "bash";
  } catch {
    return "bash";
  }
}

/**
 * Everything that shows the shell choice (command rows and shell switches) registers here, so one switch
 * updates every row on the page in place. Entries whose element has left the page are dropped.
 */
const shellListeners = new Set<{ readonly el: HTMLElement; readonly sync: (shell: Shell) => void }>();

function onShell(el: HTMLElement, sync: (shell: Shell) => void): void {
  shellListeners.add({ el, sync });
}

function writeShell(shell: Shell): void {
  try {
    window.localStorage.setItem("il.pref.shell", shell);
  } catch {
    /* ignore */
  }
  for (const entry of [...shellListeners]) {
    if (entry.el.isConnected) entry.sync(shell);
    else shellListeners.delete(entry);
  }
}

/** 1-based number of the stage that is active right now (the one a reveal is charged to), or null. */
export function activeStageNumber(progress: ProgressView | null): number | null {
  if (progress === null || progress.setupDoneAt === null || progress.completedAt !== null) return null;
  const i = QUESTION_ORDER.findIndex((q) => progress.stages[q]?.status === "active");
  return i === -1 ? null : i + 1;
}

/** True while a stage still qualifies for the clean bonus: no hint, tip, command or wrong answer yet. */
export function isCleanSoFar(s: StageProgress): boolean {
  return s.hintsRevealed === 0 && !s.tipRevealed && s.commandsRevealed === 0 && s.wrongAttempts === 0;
}

const PLACEHOLDER = /(<[\p{L}\p{N}_][\p{L}\p{N}_ .,:/|=+-]*>)/u;

/** The syntax template, with every <placeholder> wrapped in a highlighted span (text nodes only). */
function syntaxNodes(text: string): Child[] {
  return text
    .split(PLACEHOLDER)
    .filter((part) => part.length > 0)
    .map((part) => (PLACEHOLDER.test(part) && part.startsWith("<") ? h("span", { class: "ph" }, part) : part));
}

/** The shells a set of items offers (Bash always), counting variants the player has already unlocked. */
function offeredShells(items: readonly ToolItem[], progress: ProgressView | null): Shell[] {
  const unlocked = (it: ToolItem) => (it.id !== undefined ? progress?.unlocked.commands[it.id] : undefined);
  const hasPowershell = items.some((it) => it.syntaxPowershell !== undefined || (unlocked(it)?.powershell ?? null) !== null);
  const hasLab = items.some((it) => it.syntaxLab !== undefined || (unlocked(it)?.lab ?? null) !== null);
  return SHELLS.filter((k) => k === "bash" || (k === "powershell" && hasPowershell) || (k === "lab" && hasLab));
}

let switchSeq = 0;

/**
 * One compact Bash | PowerShell | Lab switch for a list of command rows (#214): native radios in a segmented
 * track, so arrow keys work. Null when the items offer Bash only. Every row on the page follows it.
 */
export function commandShellSwitch(items: readonly ToolItem[], progress: ProgressView | null): HTMLElement | null {
  const offered = offeredShells(items, progress);
  if (offered.length < 2) return null;
  const name = `cmd-shell-${++switchSeq}`;
  const current = readShell();
  const radios = offered.map((value) => {
    const input = h("input", { type: "radio", name, value, checked: current === value || (value === "bash" && !offered.includes(current)) });
    input.addEventListener("change", () => {
      if (input.checked) writeShell(value);
    });
    return { value, input, el: h("label", { class: "cmd-shell-opt" }, input, h("span", {}, shellLabel(value))) };
  });
  const el = h(
    "fieldset",
    { class: "cmd-shells" },
    h("legend", { class: "cmd-shells-legend" }, TS().tbShellLegend),
    h("div", { class: "cmd-shells-track" }, radios.map((r) => r.el)),
  );
  onShell(el, (shell) => {
    for (const r of radios) r.input.checked = r.value === shell;
  });
  return el;
}

/** Rows the player opened, per case and command, so a redraw (a reveal, another tab's progress) keeps them open. */
const openRows = new Set<string>();

let cardSeq = 0;

/**
 * One command as a disclosure row (#214). The summary is the title, the free syntax on one line and a cost or
 * "revealed" tag; opening it shows the full text in the chosen shell, the explanation, Reveal (paid) and Copy.
 * The runnable command exists on the page only once the server has returned it in `progress.unlocked`.
 */
export function commandCard(item: ToolItem, ctx: CommandContext): HTMLElement {
  const uid = `cmd-${++cardSeq}`;
  const progress = ctx.progress;
  const toolId = item.id;
  const full = toolId !== undefined ? progress?.unlocked.commands[toolId] : undefined;
  const paidOn = toolId !== undefined ? progress?.commandsRevealed[toolId] : undefined;
  const rowKey = `${ctx.caseId}:${toolId ?? item.title}`;

  const texts = new Map<Shell, string>([["bash", full?.command ?? item.syntax ?? ""]]);
  const psText = full ? full.powershell : (item.syntaxPowershell ?? null);
  const labText = full ? full.lab : (item.syntaxLab ?? null);
  if (psText !== null) texts.set("powershell", psText);
  if (labText !== null) texts.set("lab", labText);
  // The summary line is always the free template; the body shows the command once it is revealed.
  const freeTexts = new Map<Shell, string>([["bash", item.syntax ?? ""]]);
  if (item.syntaxPowershell !== undefined) freeTexts.set("powershell", item.syntaxPowershell);
  if (item.syntaxLab !== undefined) freeTexts.set("lab", item.syntaxLab);

  let shell: Shell = "bash";
  const line = h("bdi", { class: "cmd-line mono", dir: "ltr" });
  const code = h("code", {});
  const pre = h("pre", { class: full ? "code-block" : "code-block syntax-block", "aria-label": full ? null : TG().syntaxLabel }, code);
  const current = (): string => texts.get(shell) ?? texts.get("bash") ?? "";
  const labNote = labText !== null ? h("p", { class: "muted small lab-note", id: `${uid}-lab` }, TG().labNote) : null;
  const fallback = h("p", { class: "muted small cmd-shell-note" });
  const sync = (preferred: Shell): void => {
    shell = texts.has(preferred) ? preferred : "bash";
    if (full) code.textContent = current();
    else setChildren(code, syntaxNodes(current()));
    const free = freeTexts.get(shell) ?? freeTexts.get("bash") ?? "";
    setChildren(line, syntaxNodes(free));
    line.title = free; // one ellipsised line: the whole syntax on hover (the summary names it in full)
    fallback.textContent = shell === preferred ? "" : TG().shellFallback(shellLabel(preferred));
    fallback.hidden = shell === preferred;
    if (labNote !== null) labNote.hidden = shell !== "lab";
    if (shell === "lab" && labNote !== null) pre.setAttribute("aria-describedby", labNote.id);
    else pre.removeAttribute("aria-describedby");
  };
  sync(readShell());

  const tag = full
    ? h(
        "span",
        { class: "chip chip-completed cmd-tag" },
        paidOn !== undefined ? TG().revealedTag(TG().stageShort(QUESTION_ORDER.indexOf(paidOn) + 1)) : TG().unlockedTag,
      )
    : toolId !== undefined
      ? h(
          "span",
          { class: "cmd-cost" },
          h("span", { "aria-hidden": "true", dir: "ltr" }, `−${SCORING.COMMAND_COST}`),
          h("span", { class: "visually-hidden" }, TG().costTagSr(SCORING.COMMAND_COST)),
        )
      : null;

  /* reveal action */
  const errorEl = h("p", { class: "form-error", role: "alert" });
  let action: Child = null;
  // Signed out / not started: the page notice says it once; rows don't repeat it.
  if (!full && toolId !== undefined && progress !== null && progress.setupDoneAt !== null) {
    const stageNo = activeStageNumber(progress);
    const activeId = stageNo !== null ? QUESTION_ORDER[stageNo - 1] : undefined;
    const active = activeId !== undefined ? progress.stages[activeId] : undefined;
    const lockedUntil = activeId !== undefined ? commandLockedUntil(ctx.toolStages?.get(toolId), activeId) : null;
    if (lockedUntil !== null) {
      // Another stage's command (audit D-02): its output can give that stage away, so it is sold only there.
      action = h("p", { class: "muted small cmd-locked" }, TG().cmdForStage(lockedUntil));
    } else if (stageNo !== null && activeId !== undefined && active !== undefined) {
      // The confirm states the full cost; the row re-renders with the command once the server has charged it.
      const reveal = h("button", { type: "button", class: "btn btn-sm btn-reveal" }, TG().revealCommand(SCORING.COMMAND_COST));
      reveal.addEventListener("click", () => {
        errorEl.textContent = "";
        const charged: { progress: ProgressView | null } = { progress: null };
        confirm({
          title: TP().cmdTitle,
          body: TP().cmdPrompt(SCORING.COMMAND_COST, stageNo, SCORING.CLEAN_BONUS, isCleanSoFar(active)),
          confirmLabel: TP().cmdConfirm(SCORING.COMMAND_COST),
          run: async () => {
            // Charged only to the stage this page shows as active, or refused as stale (#203).
            charged.progress = await revealCommand(ctx.caseId, toolId, activeId);
          },
        })
          .then((ok) => {
            const next = charged.progress;
            if (!ok || next === null) return;
            // The redraw keeps this row open, and the page moves focus to its Copy button (#210).
            openRows.add(rowKey);
            ctx.onProgress(next, toolId);
            announce(TG().commandRevealedAnnounce(item.title));
          })
          .catch((err: unknown) => {
            if (handleAuthLoss(err)) return;
            const server = recoverFromWrite(err);
            if (server !== null) return ctx.onProgress(server);
            errorEl.textContent = playErrorText(err);
          });
      });
      action = reveal;
    }
  }

  const row = h(
    "details",
    { class: `cmd${full ? " is-revealed" : ""}`, "data-tool": toolId ?? null, open: openRows.has(rowKey) },
    h("summary", { class: "cmd-sum" }, h("span", { class: "cmd-title", title: item.title }, item.title), line, tag),
    h(
      "div",
      { class: "cmd-body" },
      h("div", { class: "code-wrap" }, pre, full ? copyButton(current, T().copy) : null),
      fallback,
      labNote,
      bidiProse(html("div", { class: "prose small" }, md(item.explain))),
      action !== null ? h("div", { class: "cmd-actions" }, action, errorEl) : null,
    ),
  );
  row.addEventListener("toggle", () => {
    if (row.open) openRows.add(rowKey);
    else openRows.delete(rowKey);
  });
  onShell(row, sync);
  return row;
}

/** Focuses the Copy button of a command row just revealed, keeping it on screen without jumping (#210). */
export function focusRevealedCommand(scope: ParentNode, toolId: string): boolean {
  const target = scope.querySelector(`[data-tool="${CSS.escape(toolId)}"]`)?.querySelector<HTMLElement>(".btn-copy") ?? null;
  if (target === null) return false;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "nearest", behavior: "auto" });
  return true;
}

/* ================= the Commands tab (#281) ================= */

/** What the Commands tab knows about the page: the player's progress, or who is looking without one. */
export type CommandsState =
  | { readonly kind: "loading" }
  | { readonly kind: "signed-out" }
  | { readonly kind: "admin" }
  | { readonly kind: "player"; readonly progress: ProgressView };

export type CommandsPaneOptions = {
  readonly c: Case;
  /** A reveal (or a stale reply) changed the progress: the case page redraws everything with it. */
  readonly onProgress: (next: ProgressView, revealedTool?: string) => void;
  /** "Sign in or play as a guest" lives on the Question tab: the note's button opens it. */
  readonly toQuestion: () => void;
};

export type CommandsPane = {
  readonly el: HTMLElement;
  /** Redraws with the page's state; the search, the scope, the open rows and focus in the search box survive. */
  readonly update: (state: CommandsState) => void;
  /** Number of commands suggested for the active stage (the tab's badge). */
  readonly stageCount: () => number;
};

/** The search text per case, so a redraw keeps what the player typed. */
const filters = new Map<string, string>();
/** "This stage" or "All sections" per case, once the player picked one (#281: "This stage" by default). */
const scopes = new Map<string, "stage" | "all">();

/** True when a key press goes to something the player types in, so a single-key shortcut must not fire. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

let slashBound = false;

/**
 * `/` focuses the commands search (#214). It never fires while typing in a field, with a modifier or with a dialog
 * open, only while the Commands tab is on screen, and the ⚙ "Shortcut keys" setting turns it off (WCAG 2.1.4).
 */
function bindSlashToFilter(): void {
  if (slashBound) return;
  slashBound = true;
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "/" || ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented) return;
    if (!loadSettings().keyShortcuts || isTypingTarget(ev.target)) return;
    if (document.querySelector("dialog[open]") !== null) return;
    const filter = document.querySelector<HTMLInputElement>(".tb-filter input[type=search]");
    if (filter === null || filter.getClientRects().length === 0) return; // not on the Commands tab
    ev.preventDefault();
    filter.focus();
    filter.select();
  });
}

const prefersReducedMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The commands suggested for the active stage, by id. */
function stageToolIds(c: Case, progress: ProgressView | null): readonly string[] {
  const activeNo = activeStageNumber(progress);
  const activeQ = activeNo !== null ? QUESTION_ORDER[activeNo - 1] : undefined;
  return activeQ !== undefined ? (c.questions.find((q) => q.id === activeQ)?.stage?.tools ?? []) : [];
}

/**
 * The Commands tab: every command of the case as compact rows (#262), "This stage" by default with a switch to all
 * sections, one Bash | PowerShell | Lab switch, and a search. It stays mounted while the player switches tabs, and
 * `update` redraws it in place, keeping the search, the scope, the rows the player opened and the caret.
 */
export function commandsPane(opts: CommandsPaneOptions): CommandsPane {
  const { c } = opts;
  const el = h("div", { class: "cmd-pane toolbox-page" });
  let state: CommandsState = { kind: "loading" };
  bindSlashToFilter();

  const draw = (): void => {
    const progress = state.kind === "player" ? state.progress : null;
    const ctx: CommandContext = { caseId: c.id, progress, onProgress: opts.onProgress, toolStages: toolStages(c.questions) };
    const stageTools = stageToolIds(c, progress);
    const allItems = c.toolbox.flatMap((sec) => sec.items);
    const stageCount = allItems.filter((it) => it.id !== undefined && stageTools.includes(it.id)).length;
    const scope = stageCount === 0 ? "all" : (scopes.get(c.id) ?? "stage");
    const total = scope === "stage" ? stageCount : allItems.length;

    const sections = c.toolbox.map((sec, i) => {
      const heading = h("h3", { id: `tb-${i}-h`, class: "tb-h", tabindex: "-1" }, sec.category);
      const cards = sec.items.map((item) => {
        const card = commandCard(item, ctx);
        card.dataset.search = [item.title, item.syntax ?? "", item.syntaxPowershell ?? "", item.syntaxLab ?? "", item.explain, sec.category].join(" ").toLowerCase();
        if (item.id !== undefined && stageTools.includes(item.id)) card.dataset.stage = "true";
        return card;
      });
      const section = h("section", { class: "block tb-section", id: `tb-${i}`, "aria-labelledby": `tb-${i}-h` }, heading, h("div", { class: "tool-list" }, cards));
      return { el: section, heading, cards };
    });

    const tocLinks = c.toolbox.map((sec, i) =>
      h(
        "a",
        {
          class: "chip tb-jump",
          href: `#tb-${i}`,
          onclick: (ev: Event) => {
            ev.preventDefault(); // hash routing owns location.hash
            const target = sections[i];
            if (target === undefined) return;
            target.el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
            target.heading.focus({ preventScroll: true });
          },
        },
        sec.category,
      ),
    );

    const filterId = `tb-filter-${c.id}`;
    const filter = h("input", {
      id: filterId,
      class: "input",
      type: "search",
      autocomplete: "off",
      autocapitalize: "off",
      autocorrect: "off",
      spellcheck: "false",
      enterkeyhint: "search",
      "aria-describedby": `${filterId}-hint ${filterId}-count`,
    });
    filter.value = filters.get(c.id) ?? "";
    const shortcuts = loadSettings().keyShortcuts;
    if (shortcuts) filter.setAttribute("aria-keyshortcuts", "/");
    tooltip(filter, () => (loadSettings().keyShortcuts ? `${TP().filterHint} ${TP().filterShortcut}` : TP().filterHint));
    const count = h("p", { id: `${filterId}-count`, class: "muted small tb-count" });
    const none = h("p", { class: "muted tb-none", hidden: true }, TP().filterNone);
    let announceTimer: number | null = null;
    const applyFilter = (speak: boolean): void => {
      const words = filter.value.trim().toLowerCase().split(/\s+/).filter((w) => w.length > 0);
      let shown = 0;
      sections.forEach((sec, i) => {
        let inSection = 0;
        for (const card of sec.cards) {
          const text = card.dataset.search ?? "";
          const match = words.every((w) => text.includes(w)) && (scope === "all" || card.dataset.stage === "true");
          card.hidden = !match;
          if (match) inSection += 1;
        }
        sec.el.hidden = inSection === 0;
        const link = tocLinks[i];
        if (link !== undefined) link.hidden = inSection === 0;
        shown += inSection;
      });
      count.textContent = TP().filterCount(shown, total);
      none.hidden = shown > 0;
      if (!speak) return;
      if (announceTimer !== null) window.clearTimeout(announceTimer);
      announceTimer = window.setTimeout(() => announce(shown > 0 ? TP().filterCount(shown, total) : TP().filterNone), 600);
    };
    filter.addEventListener("input", () => {
      filters.set(c.id, filter.value);
      applyFilter(true);
    });

    // "This stage" | "All sections": native radios in a segmented track, so arrow keys work (#281).
    const scopeName = `cmd-scope-${c.id}`;
    const scopeRadio = (value: "stage" | "all", text: string): HTMLElement => {
      const input = h("input", { type: "radio", name: scopeName, value, checked: scope === value });
      input.addEventListener("change", () => {
        if (!input.checked) return;
        scopes.set(c.id, value);
        draw();
        el.querySelector<HTMLInputElement>(`input[name="${scopeName}"][value="${value}"]`)?.focus();
      });
      return h("label", { class: "cmd-shell-opt" }, input, h("span", {}, text));
    };
    const scopeSwitch =
      stageCount > 0
        ? h(
            "fieldset",
            { class: "cmd-shells cmd-scope" },
            h("legend", { class: "cmd-shells-legend" }, TW().cmdScope),
            h("div", { class: "cmd-shells-track" }, scopeRadio("stage", TW().cmdScopeStage(stageCount)), scopeRadio("all", TW().cmdScopeAll)),
          )
        : null;

    const filterBox = h(
      "div",
      { class: "tb-filter", role: "search" },
      h("label", { class: "visually-hidden", for: filterId }, TP().filterLabel),
      h("p", { id: `${filterId}-hint`, class: "visually-hidden" }, TP().filterHint, shortcuts ? ` ${TP().filterShortcut}` : null),
      filter,
      count,
    );
    filter.placeholder = TP().filterLabel;
    const shells = commandShellSwitch(allItems, progress);
    const hasLab = offeredShells(allItems, progress).includes("lab");
    const lab = hasLab ? h("details", { class: "quiet-details tb-lab" }, h("summary", {}, TG().labOpenTitle), labOpenBox(c)) : null;
    const toc = scope === "all" && c.toolbox.length > 1 ? h("nav", { class: "tb-toc", "aria-label": TP().jumpTo }, tocLinks) : null;
    applyFilter(false);

    const typing = document.activeElement === el.querySelector(".tb-filter input");
    const pos = typing && document.activeElement instanceof HTMLInputElement ? document.activeElement.selectionStart : null;
    setChildren(
      el,
      h("h2", { class: "visually-hidden" }, TW().cmdHead),
      h("div", { class: "cmd-bar" }, scopeSwitch, shells, filterBox),
      commandsNote(state, opts.toQuestion),
      lab,
      toc,
      none,
      sections.map((sec) => sec.el),
    );
    if (typing) {
      filter.focus({ preventScroll: true });
      if (pos !== null) filter.setSelectionRange(pos, pos);
    }
  };

  return {
    el,
    update: (next) => {
      state = next;
      draw();
    },
    stageCount: () => {
      const progress = state.kind === "player" ? state.progress : null;
      const ids = stageToolIds(c, progress);
      return c.toolbox.flatMap((sec) => sec.items).filter((it) => it.id !== undefined && ids.includes(it.id)).length;
    },
  };
}

/** One line over the commands: what a reveal costs now, or why nothing can be revealed. */
function commandsNote(state: CommandsState, toQuestion: () => void): HTMLElement | null {
  if (state.kind === "loading") return null;
  if (state.kind === "signed-out") {
    return h(
      "div",
      { class: "notice" },
      h("p", { class: "notice-title" }, TG().toolboxSignedOutTitle),
      h("p", { class: "muted" }, TG().toolboxSignedOutBody),
      h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: toQuestion }, TA().signInBtn),
    );
  }
  if (state.kind === "admin") return h("p", { class: "notice muted" }, TG().toolboxAdmin);
  const p = state.progress;
  if (p.completedAt !== null) return h("p", { class: "notice notice-ok" }, TG().toolboxCompleted);
  if (p.setupDoneAt === null) return h("p", { class: "notice muted" }, TG().toolboxNotStarted);
  const stageNo = activeStageNumber(p);
  return stageNo !== null ? h("p", { class: "muted small tb-cost" }, TG().toolboxCostNote(SCORING.COMMAND_COST, stageNo)) : null;
}

/** How to open this case's lab (#146): the docker command, and the Codespaces template when the case has one. */
function labOpenBox(c: Case): HTMLElement {
  const command = labRunCommand(c.id, caseVersion(c.id) ?? 1);
  const template = labTemplate(c.id);
  return h(
    "div",
    { class: "lab-open" },
    h("p", { class: "muted small" }, TG().labNote),
    h("p", { class: "muted small" }, TG().labOpenDocker),
    h("div", { class: "lab-open-cmd" }, h("code", { class: "mono", dir: "ltr" }, command), copyButton(() => command)),
    template === null
      ? null
      : h(
          "p",
          { class: "muted small" },
          TG().labOpenCodespaces,
          " ",
          h("a", { href: template, target: "_blank", rel: "noopener noreferrer" }, TG().labOpenTemplate),
        ),
  );
}
