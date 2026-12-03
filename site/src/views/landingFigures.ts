// The landing's pictures of the product (#331): the log the story scrolls through, the evidence pack, the stage
// sequence, the points ledger, the Explorer, a Toolbox command and the class board. Each is drawn in DOM and SVG
// from made-up data (a fictional ticket shop's on-sale night, not from any case: no answers, hints or commands), so nothing
// goes stale when the product's screens change. Every picture is decorative (aria-hidden) inside a <figure> whose
// visible caption says what it shows. Logs, paths and terminals are LTR islands in Hebrew too.
import { SCORING } from "../../shared/contract";
import { h, svgEl } from "../lib/dom";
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

/** The evidence pack as a file list. */
export function packFigure(): HTMLElement {
  const files: readonly (readonly [string, string])[] = [
    ["logs/gateway-access.log", "38 MB"],
    ["logs/seats.log", "17 MB"],
    ["metrics/queue-depth.csv", "410 KB"],
    ["chat/on-sale-channel.txt", "52 KB"],
    ["repo/", "68 commits"],
  ];
  return figure(
    "lp-pack",
    TL().packFigure,
    h(
      "div",
      { class: "lp-card lp-pack-card", dir: "ltr" },
      h("p", { class: "lp-pack-root" }, "evidence/"),
      h("ul", { class: "lp-pack-list" }, files.map(([name, size]) => h("li", {}, h("span", { class: "lp-pack-name" }, name), h("span", { class: "lp-pack-size" }, size)))),
    ),
  );
}

/** The six stages, the second just solved, and its question. */
export function stagesFigure(): HTMLElement {
  return figure(
    "lp-stages",
    TL().stagesFigure,
    h(
      "div",
      { class: "lp-card lp-stage-card" },
      h(
        "ol",
        { class: "lp-steps" },
        [1, 2, 3, 4, 5, 6].map((n) => h("li", { class: n <= 2 ? "is-done" : n === 3 ? "is-next" : "" }, h("span", {}, n <= 2 ? "✓" : String(n)))),
      ),
      h("p", { class: "lp-q-stage" }, TL().figureStage),
      h("p", { class: "lp-q-text" }, TL().figureQuestion),
      h("p", { class: "lp-q-answer" }, h("span", { class: "lp-q-label" }, TL().figureAnswerLabel), h("bdi", { class: "lp-q-value", dir: "ltr" }, "seats")),
      h("p", { class: "lp-q-result" }, h("span", { class: "lp-q-tick" }, "✓"), TL().figureResult),
    ),
  );
}

/** What help costs on a stage, with the real scoring constants (a first hint is typically 10). */
export function ledgerFigure(): HTMLElement {
  const t = TL();
  const rows: readonly (readonly [string, string, boolean])[] = [
    [t.ledgerHint, t.pointsLost(10), false],
    [t.ledgerCommand, t.pointsLost(SCORING.COMMAND_COST), false],
    [t.ledgerTip, t.pointsLost(SCORING.EXPLORER_TIP_COST), false],
    [t.ledgerWrong, t.pointsLost(SCORING.WRONG_COST), false],
    [t.ledgerFast, t.pointsWon(SCORING.TIME_BONUS_MAX), true],
  ];
  return figure(
    "lp-ledger",
    TL().helpFigure,
    h(
      "div",
      { class: "lp-card lp-ledger-card" },
      h("p", { class: "lp-ledger-title" }, TL().ledgerTitle),
      h("ul", { class: "lp-ledger-list" }, rows.map(([label, pts, gain]) => h("li", { class: gain ? "is-gain" : "" }, h("span", {}, label), h("span", { class: "lp-ledger-pts" }, pts)))),
    ),
  );
}

/* ================= the Explorer and the Toolbox ================= */

/** The Evidence Explorer, mid-search: files, a filter row, the histogram and the matching rows. */
export function explorerFigure(): HTMLElement {
  const files = ["gateway-access.log", "seats.log", "billing.log", "mailer.log", "queue-depth.csv"];
  // warnings and errors per 10 s, 19:57 to 20:03: quiet, then the spike
  const counts = [1, 0, 1, 1, 0, 2, 1, 0, 1, 1, 2, 1, 0, 1, 2, 1, 1, 2, 3, 2, 4, 3, 5, 7, 12, 31, 38, 35, 33, 36, 34, 37];
  const max = Math.max(...counts);
  const bars = counts.map((c, i) => svgEl("rect", { class: i >= 24 ? "lp-ex-bar is-hot" : "lp-ex-bar", x: i * 4 + 0.5, y: 40 - (c / max) * 38, width: 3, height: Math.max(0.5, (c / max) * 38), rx: 0.5 }));
  const matches = LOG.map((line, i) => [line, i] as const).filter(([[, , , msg]]) => msg.startsWith("lock"));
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
        h("ul", { class: "lp-ex-files" }, files.map((f) => h("li", { class: f === "seats.log" ? "is-on" : "" }, f))),
        h(
          "div",
          { class: "lp-ex-main" },
          h(
            "div",
            { class: "lp-ex-tools" },
            h("span", { class: "lp-ex-search" }, h("span", { class: "lp-ex-q" }, "lock"), h("span", { class: "lp-ex-count" }, "14 matches")),
            h("span", { class: "lp-ex-chip is-on" }, "WARN"),
            h("span", { class: "lp-ex-chip is-on" }, "ERROR"),
            h("span", { class: "lp-ex-chip" }, "INFO"),
          ),
          svgEl("svg", { class: "lp-ex-hist", viewBox: "0 0 128 40", preserveAspectRatio: "none", "aria-hidden": "true" }, bars),
          h("div", { class: "lp-ex-axis" }, h("span", {}, "19:57"), h("span", {}, "20:00"), h("span", {}, "20:03")),
          h(
            "div",
            { class: "lp-ex-rows" },
            matches.map(([line, i]) => {
              const [time, source, level, message] = line;
              return h(
                "span",
                { class: i === LOG_HIT ? "lp-ex-row is-hit" : "lp-ex-row" },
                h("span", { class: "lp-row-n" }, String(FIRST_LINE + i)),
                ` ${time} ${source.padEnd(7)} ${level.padEnd(5)} `,
                h("mark", { class: "lp-ex-mark" }, "lock"),
                message.slice(4),
              );
            }),
          ),
        ),
      ),
    ),
  );
}

/** One Toolbox command: the free syntax with its placeholders, and the paid, ready-made version. */
export function toolboxFigure(): HTMLElement {
  const ph = (name: string): HTMLElement => h("span", { class: "lp-tb-ph" }, name);
  return figure(
    "lp-tb",
    TL().toolboxFigure,
    h(
      "div",
      { class: "lp-card lp-tb-card" },
      h("p", { class: "lp-tb-title" }, TL().toolboxCmdTitle),
      h("div", { class: "lp-tb-shells", dir: "ltr" }, h("span", { class: "is-on" }, "Bash"), h("span", {}, "PowerShell")),
      h("pre", { class: "lp-tb-code", dir: "ltr" }, h("code", {}, "grep '", ph("<level>"), "' ", ph("<file>"), " | cut -c1-5 | uniq -c")),
      h("p", { class: "lp-tb-reveal" }, TL().toolboxReveal(SCORING.COMMAND_COST)),
    ),
  );
}

/* ================= for instructors ================= */

/** The class board on the projector during a live event. Player names are made up. */
export function boardFigure(): HTMLElement {
  const players: readonly (readonly [string, number, number])[] = [
    ["tail-f", 5, 512],
    ["noa.k", 5, 478],
    ["grepgrep", 4, 391],
    ["amir", 4, 344],
    ["late-pager", 3, 260],
  ];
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
      h(
        "ol",
        { class: "lp-board-list" },
        players.map(([name, stages, points], i) =>
          h(
            "li",
            {},
            h("span", { class: "lp-board-rank" }, String(i + 1)),
            h("bdi", { class: "lp-board-name", dir: "ltr" }, name),
            h("span", { class: "lp-board-meter" }, [1, 2, 3, 4, 5, 6].map((n) => h("span", { class: n <= stages ? "is-on" : "" }))),
            h("span", { class: "lp-board-stages" }, TL().boardStages(stages)),
            h("span", { class: "lp-board-pts" }, String(points)),
          ),
        ),
      ),
    ),
  );
}

/* ================= helpers ================= */

/** A figure: the decorative picture, then a caption for assistive tech (the section's text says it visibly). */
function figure(cls: string, caption: string, picture: HTMLElement): HTMLElement {
  picture.setAttribute("aria-hidden", "true");
  return h("figure", { class: `lp-fig ${cls}` }, picture, h("figcaption", { class: "visually-hidden" }, caption));
}
