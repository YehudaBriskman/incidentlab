// The landing's pictures of the product (#331): the log the story scrolls through, the evidence pack, the stage
// sequence, the points ledger, the Explorer, a Toolbox command and the class board. Each is drawn in DOM and SVG
// from made-up data (a fictional ticket shop's on-sale night, not from any case: no answers, hints or commands), so nothing
// goes stale when the product's screens change. Every picture is decorative (aria-hidden) inside a <figure> whose
// visible caption says what it shows. Logs, paths and terminals are LTR islands in Hebrew too.
import { SCORING } from "../../shared/contract";
import { h, svgEl, type Child } from "../lib/dom";
import { TL } from "../i18n/strings-landing";

/* ================= the log ================= */

type LogLine = readonly [time: string, source: string, level: string, message: string];

/** A fictional ticket shop's on-sale at 20:00, 19:59:40 to 20:00:12. LOG_HIT is the outlier: the one long line. */
const LOG: readonly LogLine[] = [
  ["19:59:40", "gateway", "INFO", "GET /events/412 200 34ms"],
  ["19:59:41", "seats", "INFO", "hold placed row=F seat=12"],
  ["19:59:41", "billing", "INFO", "invoice drafted 64.00 EUR"],
  ["19:59:43", "gateway", "INFO", "GET /queue 200 18ms"],
  ["19:59:44", "mailer", "INFO", "receipt queued ref=QX-118"],
  ["19:59:46", "seats", "INFO", "hold placed row=C seat=3"],
  ["19:59:47", "gateway", "INFO", "GET /events 200 22ms"],
  ["19:59:48", "search", "INFO", "index warm shard=2"],
  ["19:59:50", "billing", "INFO", "invoice drafted 128.00 EUR"],
  ["19:59:51", "gateway", "INFO", "GET /queue 200 26ms"],
  ["19:59:53", "seats", "WARN", "lock wait 0.4s"],
  ["19:59:54", "gateway", "INFO", "GET /events/412 200 41ms"],
  ["19:59:55", "mailer", "INFO", "receipt sent ref=QX-118"],
  ["19:59:57", "seats", "INFO", "hold placed row=K seat=20"],
  ["19:59:58", "gateway", "INFO", "GET /queue 200 73ms"],
  ["19:59:59", "search", "INFO", "index warm shard=3"],
  ["20:00:01", "seats", "WARN", "lock wait 1.9s"],
  ["20:00:02", "gateway", "INFO", "GET /events 200 30ms"],
  ["20:00:03", "billing", "INFO", "invoice drafted 32.00 EUR"],
  ["20:00:04", "gateway", "INFO", "GET /queue 200 655ms"],
  ["20:00:05", "mailer", "INFO", "receipt queued ref=QX-131"],
  ["20:00:06", "seats", "WARN", "lock wait 4.7s"],
  ["20:00:07", "seats", "ERROR", "lock table full: 2048 of 2048 holds, 318 queued, oldest 7.4s"],
  ["20:00:07", "gateway", "ERROR", "503 /queue"],
  ["20:00:08", "gateway", "ERROR", "503 /queue"],
  ["20:00:08", "search", "INFO", "index warm shard=4"],
  ["20:00:09", "gateway", "ERROR", "503 /queue"],
  ["20:00:10", "billing", "WARN", "upstream slow 2.6s"],
  ["20:00:11", "gateway", "ERROR", "503 /queue"],
  ["20:00:11", "mailer", "INFO", "receipt queued ref=QX-134"],
  ["20:00:12", "gateway", "ERROR", "503 /queue"],
];
const LOG_HIT = 22;
/** The line number of the log's first line; the outlier is FIRST_LINE + LOG_HIT. */
const FIRST_LINE = 2035;
/** How long the whole file is, for the caption. */
const LOG_LENGTH = 48_312;

const logText = ([time, source, level, message]: LogLine): string => `${time} ${source.padEnd(8)} ${level.padEnd(5)} ${message}`;

/** The hero's quiet log: the start of the same night, faint, behind the hero on wide screens. */
export function heroLog(): HTMLElement {
  return h(
    "div",
    { class: "lp-hero-log", "aria-hidden": "true", dir: "ltr" },
    // drawn from a data attribute by CSS: texture, not text, so it is not read or contrast-checked as text
    LOG.slice(0, 16).map((line, i) => h("span", { class: "lp-hero-log-line", style: `--i: ${i}`, "data-line": logText(line) })),
  );
}

/**
 * The story's log pane: the night scrolls past inside a fixed window until the outlier sits in its middle and
 * lights up. The rows move by one transform (landing.css), the lit copy of the outlier only fades in, so the
 * scroll-driven version and its fallbacks are compositor-only. Without motion it is shown in its final state.
 */
export function lineScene(): HTMLElement {
  const rows = LOG.map((line, i) =>
    h(
      "span",
      { class: i === LOG_HIT ? "lp-row is-hit" : "lp-row" },
      h("span", { class: "lp-row-n" }, String(FIRST_LINE + i)),
      h("span", { class: "lp-row-text" }, logText(line)),
      i === LOG_HIT ? h("span", { class: "lp-row-lit" }, h("span", { class: "lp-row-n" }, String(FIRST_LINE + i)), h("span", { class: "lp-row-text" }, logText(line))) : null,
    ),
  );
  return h(
    "figure",
    { class: "lp-line-fig", "aria-labelledby": "lp-line-cap" },
    h(
      "div",
      { class: "lp-term", "aria-hidden": "true" },
      h("div", { class: "lp-term-bar", dir: "ltr" }, h("span", { class: "lp-term-path" }, "evidence/logs/seats.log")),
      h("div", { class: "lp-window", dir: "ltr" }, h("div", { class: "lp-rows", style: `--lp-hit: ${LOG_HIT}` }, rows)),
    ),
    h("figcaption", { id: "lp-line-cap", class: "lp-line-cap" }, h("span", { class: "visually-hidden" }, TL().lineFigure, " "), TL().lineCaption(FIRST_LINE + LOG_HIT, LOG_LENGTH)),
  );
}

/* ================= how a case works ================= */

/** A pressable chip or row: a real button, so the figures work by keyboard too. */
function press(cls: string, on: boolean, label: Child, onClick: (btn: HTMLButtonElement) => void): HTMLButtonElement {
  const btn = h("button", { type: "button", class: on ? `${cls} is-on` : cls, "aria-pressed": String(on) }, label) as HTMLButtonElement;
  btn.addEventListener("click", () => onClick(btn));
  return btn;
}
const setPressed = (btn: HTMLElement, on: boolean): void => {
  btn.classList.toggle("is-on", on);
  btn.setAttribute("aria-pressed", String(on));
};

/** The evidence pack as a file list; pick a file to peek at its first line. */
export function packFigure(): HTMLElement {
  const files: readonly (readonly [string, string, string])[] = [
    ["logs/gateway-access.log", "38 MB", "19:59:40 GET /events/412 200 34ms"],
    ["logs/seats.log", "17 MB", "19:59:41 INFO hold placed row=F seat=12"],
    ["metrics/queue-depth.csv", "410 KB", "time,depth\n19:59:40,12"],
    ["chat/on-sale-channel.txt", "52 KB", "19:58 dana: doors open in 2, all green?"],
    ["repo/", "68 commits", "a41c9e2 raise seat hold timeout"],
  ];
  const peek = h("pre", { class: "lp-pack-peek" }, files[1]?.[2] ?? "");
  const buttons: HTMLButtonElement[] = [];
  for (const [i, [name, size, first]] of files.entries()) {
    buttons.push(
      press("lp-pack-item", i === 1, [h("span", { class: "lp-pack-name" }, name), h("span", { class: "lp-pack-size" }, size)], (btn) => {
        for (const b of buttons) setPressed(b, b === btn);
        peek.textContent = first;
      }),
    );
  }
  return figure(
    "lp-pack",
    TL().packFigure,
    h("div", { class: "lp-card lp-pack-card", dir: "ltr" }, h("p", { class: "lp-pack-root" }, "evidence/"), h("ul", { class: "lp-pack-list" }, buttons.map((b) => h("li", {}, b))), peek),
    true,
  );
}

/** The six stages and the open question: type an answer and check it (the made-up night's answer is "seats"). */
export function stagesFigure(): HTMLElement {
  const t = TL();
  const steps = [1, 2, 3, 4, 5, 6].map((n) => h("li", { class: n <= 1 ? "is-done" : n === 2 ? "is-next" : "" }, h("span", {}, n <= 1 ? "✓" : String(n))));
  const input = h("input", { class: "lp-q-input", dir: "ltr", value: "", placeholder: "service", "aria-label": t.figureAnswerLabel, spellcheck: "false", autocomplete: "off" }) as HTMLInputElement;
  const result = h("p", { class: "lp-q-result", "aria-live": "polite" });
  const check = (e: Event): void => {
    e.preventDefault();
    const ok = input.value.trim().toLowerCase() === "seats";
    result.classList.toggle("is-wrong", !ok);
    result.replaceChildren(h("span", { class: "lp-q-tick" }, ok ? "✓" : "✗"), ok ? t.figureResult : t.figureWrong);
    const [, second, third] = steps;
    if (ok && second && third) {
      second.className = "is-done";
      second.replaceChildren(h("span", {}, "✓"));
      third.className = "is-next";
    }
  };
  return figure(
    "lp-stages",
    t.stagesFigure,
    h(
      "div",
      { class: "lp-card lp-stage-card" },
      h("ol", { class: "lp-steps", "aria-hidden": "true" }, steps),
      h("p", { class: "lp-q-stage" }, t.figureStage),
      h("p", { class: "lp-q-text" }, t.figureQuestion),
      h("form", { class: "lp-q-form", onsubmit: check }, input, h("button", { type: "submit", class: "btn btn-sm" }, t.figureCheck)),
      result,
    ),
    true,
  );
}

/** What help costs on a stage, with the real scoring constants: tap the rows to see the stage's net. */
export function ledgerFigure(): HTMLElement {
  const t = TL();
  const rows: readonly (readonly [string, number])[] = [
    [t.ledgerHint, -10],
    [t.ledgerCommand, -SCORING.COMMAND_COST],
    [t.ledgerTip, -SCORING.EXPLORER_TIP_COST],
    [t.ledgerWrong, -SCORING.WRONG_COST],
    [t.ledgerFast, SCORING.TIME_BONUS_MAX],
  ];
  const picked = new Set<number>();
  const net = h("span", { class: "lp-ledger-pts" }, "0");
  const update = (): void => {
    const sum = [...picked].reduce((a, i) => a + (rows[i]?.[1] ?? 0), 0);
    net.textContent = sum > 0 ? t.pointsWon(sum) : sum < 0 ? t.pointsLost(-sum) : "0";
    net.classList.toggle("is-gain", sum > 0);
  };
  return figure(
    "lp-ledger",
    t.helpFigure,
    h(
      "div",
      { class: "lp-card lp-ledger-card" },
      h("p", { class: "lp-ledger-title" }, t.ledgerTitle),
      h(
        "ul",
        { class: "lp-ledger-list" },
        rows.map(([label, pts], i) =>
          h(
            "li",
            { class: pts > 0 ? "is-gain" : "" },
            press("lp-ledger-row", false, [h("span", {}, label), h("span", { class: "lp-ledger-pts" }, pts > 0 ? t.pointsWon(pts) : t.pointsLost(-pts))], (btn) => {
              if (picked.has(i)) picked.delete(i);
              else picked.add(i);
              setPressed(btn, picked.has(i));
              update();
            }),
          ),
        ),
        h("li", { class: "lp-ledger-net" }, h("span", {}, t.ledgerNet), net),
      ),
      h("p", { class: "lp-try" }, t.ledgerTry),
    ),
    true,
  );
}

/* ================= the Explorer and the Toolbox ================= */

/** The Evidence Explorer: type a search and toggle the levels; the rows and the count follow. */
export function explorerFigure(): HTMLElement {
  const files = ["gateway-access.log", "seats.log", "billing.log", "mailer.log", "queue-depth.csv"];
  // warnings and errors per 10 s, 19:57 to 20:03: quiet, then the spike
  const counts = [1, 0, 1, 1, 0, 2, 1, 0, 1, 1, 2, 1, 0, 1, 2, 1, 1, 2, 3, 2, 4, 3, 5, 7, 12, 31, 38, 35, 33, 36, 34, 37];
  const max = Math.max(...counts);
  const bars = counts.map((c, i) => svgEl("rect", { class: i >= 24 ? "lp-ex-bar is-hot" : "lp-ex-bar", x: i * 4 + 0.5, y: 40 - (c / max) * 38, width: 3, height: Math.max(0.5, (c / max) * 38), rx: 0.5 }));
  const levels = new Set(["WARN", "ERROR"]);
  const q = h("input", { class: "lp-ex-q", value: "lock", "aria-label": "Search", spellcheck: "false", autocomplete: "off" }) as HTMLInputElement;
  const count = h("span", { class: "lp-ex-count" });
  const rowsBox = h("div", { class: "lp-ex-rows" });
  const render = (): void => {
    const needle = q.value.trim().toLowerCase();
    const hits = LOG.map((line, i) => [line, i] as const).filter(([[time, source, level, msg]]) => levels.has(level) && (needle === "" || `${time} ${source} ${msg}`.toLowerCase().includes(needle)));
    count.textContent = TL().explorerMatches(hits.length);
    rowsBox.replaceChildren(
      ...hits.slice(0, 7).map(([[time, source, level, message], i]) => {
        const at = needle === "" ? -1 : message.toLowerCase().indexOf(needle);
        const msg: Child[] = at < 0 ? [message] : [message.slice(0, at), h("mark", { class: "lp-ex-mark" }, message.slice(at, at + needle.length)), message.slice(at + needle.length)];
        return h("span", { class: i === LOG_HIT ? "lp-ex-row is-hit" : "lp-ex-row" }, h("span", { class: "lp-row-n" }, String(FIRST_LINE + i)), ` ${time} ${source.padEnd(7)} ${level.padEnd(5)} `, ...msg);
      }),
    );
  };
  q.addEventListener("input", render);
  const chips = ["WARN", "ERROR", "INFO"].map((lv) =>
    press("lp-ex-chip", levels.has(lv), lv, (btn) => {
      if (levels.has(lv)) levels.delete(lv);
      else levels.add(lv);
      setPressed(btn, levels.has(lv));
      render();
    }),
  );
  render();
  return figure(
    "lp-ex",
    TL().explorerFigure,
    h(
      "div",
      { class: "lp-term lp-ex", dir: "ltr" },
      h("div", { class: "lp-term-bar" }, h("span", { class: "lp-term-path" }, "Evidence Explorer")),
      h(
        "div",
        { class: "lp-ex-body" },
        h("ul", { class: "lp-ex-files", "aria-hidden": "true" }, files.map((f) => h("li", { class: f === "seats.log" ? "is-on" : "" }, f))),
        h(
          "div",
          { class: "lp-ex-main" },
          h("div", { class: "lp-ex-tools" }, h("span", { class: "lp-ex-search" }, q, count), ...chips),
          svgEl("svg", { class: "lp-ex-hist", viewBox: "0 0 128 40", preserveAspectRatio: "none", "aria-hidden": "true" }, bars),
          h("div", { class: "lp-ex-axis", "aria-hidden": "true" }, h("span", {}, "19:57"), h("span", {}, "20:00"), h("span", {}, "20:03")),
          rowsBox,
        ),
      ),
    ),
    true,
  );
}

/** One Toolbox command: the free syntax with its placeholders, in Bash or PowerShell. */
export function toolboxFigure(): HTMLElement {
  const ph = (name: string): HTMLElement => h("span", { class: "lp-tb-ph" }, name);
  const code = h("code", {});
  const bash = (): Child[] => ["grep '", ph("<level>"), "' ", ph("<file>"), " | cut -c1-5 | uniq -c"];
  const pwsh = (): Child[] => ["Select-String '", ph("<level>"), "' ", ph("<file>"), " |\n  Group-Object { $_.Line.Substring(0,5) } |\n  Select-Object Count, Name"];
  code.replaceChildren(...bash().map((c) => (typeof c === "string" ? document.createTextNode(c) : (c as Node))));
  const tabs: HTMLButtonElement[] = [];
  for (const [name, body] of [["Bash", bash], ["PowerShell", pwsh]] as const) {
    tabs.push(
      press("lp-tb-tab", name === "Bash", name, (btn) => {
        for (const b of tabs) setPressed(b, b === btn);
        code.replaceChildren(...body().map((c) => (typeof c === "string" ? document.createTextNode(c) : (c as Node))));
      }),
    );
  }
  return figure(
    "lp-tb",
    TL().toolboxFigure,
    h(
      "div",
      { class: "lp-card lp-tb-card" },
      h("p", { class: "lp-tb-title" }, TL().toolboxCmdTitle),
      h("div", { class: "lp-tb-shells", dir: "ltr" }, tabs),
      h("pre", { class: "lp-tb-code", dir: "ltr" }, code),
      h("p", { class: "lp-tb-reveal" }, TL().toolboxReveal(SCORING.COMMAND_COST)),
    ),
    true,
  );
}

/* ================= for instructors ================= */

/** The class board on the projector during a live event; "Simulate a solve" moves someone up. Names are made up. */
export function boardFigure(): HTMLElement {
  const players: [string, number, number][] = [
    ["tail-f", 5, 512],
    ["noa.k", 5, 478],
    ["grepgrep", 4, 391],
    ["amir", 4, 344],
    ["late-pager", 3, 260],
  ];
  const list = h("ol", { class: "lp-board-list", "aria-live": "polite" });
  let turn = 0;
  const render = (moved: string | null): void => {
    players.sort((a, b) => b[2] - a[2]);
    list.replaceChildren(
      ...players.map(([name, stages, points], i) =>
        h(
          "li",
          { class: name === moved ? "is-moved" : "" },
          h("span", { class: "lp-board-rank" }, String(i + 1)),
          h("bdi", { class: "lp-board-name", dir: "ltr" }, name),
          h("span", { class: "lp-board-meter", "aria-hidden": "true" }, [1, 2, 3, 4, 5, 6].map((n) => h("span", { class: n <= stages ? "is-on" : "" }))),
          h("span", { class: "lp-board-stages" }, TL().boardStages(stages)),
          h("span", { class: "lp-board-pts" }, String(points)),
        ),
      ),
    );
  };
  render(null);
  const solve = (): void => {
    // the lowest player still short of six stages solves the next one
    const open = players.filter((p) => p[1] < 6);
    if (open.length === 0) {
      for (const p of players) p[1] = 3;
      render(null);
      return;
    }
    const p = open[(open.length - 1 - (turn++ % open.length) + open.length) % open.length];
    if (!p) return;
    p[1] += 1;
    p[2] += 95 + ((turn * 37) % 60);
    render(p[0]);
  };
  return figure(
    "lp-board",
    TL().boardFigure,
    h(
      "div",
      { class: "lp-card lp-board-card" },
      h(
        "div",
        { class: "lp-board-head" },
        h("p", { class: "lp-board-title" }, TL().boardTitle, h("span", { class: "lp-board-class" }, TL().boardClass)),
        h("p", { class: "lp-board-clock" }, TL().boardLeft("41:12")),
      ),
      list,
      h("p", { class: "lp-board-sim" }, h("button", { type: "button", class: "btn btn-sm", onclick: solve }, TL().boardSolve)),
    ),
    true,
  );
}

/* ================= helpers ================= */

/** A figure: the decorative picture, then a caption for assistive tech (the section's text says it visibly). */
function figure(cls: string, caption: string, picture: HTMLElement, interactive = false): HTMLElement {
  if (!interactive) picture.setAttribute("aria-hidden", "true");
  return h("figure", { class: `lp-fig ${cls}` }, picture, h("figcaption", { class: "visually-hidden" }, caption));
}
