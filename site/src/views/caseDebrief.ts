// The Debrief tab (F8, #281): one reading column with the score card, then the story with its contents list
// (sticky beside it on wide screens). The first action is the next case, or keeping the score for a guest; the
// leaderboard comes second. Locked until every stage is done; the story is fetched once.
import { QUESTION_ORDER, type ProgressView } from "../../shared/contract";
import type { Case } from "../../shared/case";
import { ApiError, getDebrief } from "../lib/api";
import { cachedAccount, isGuest } from "../lib/session";
import { guestSaveCard } from "./guestSave";
import { copyButton, h, html, setChildren } from "../lib/dom";
import { HEBREW, bidiProse, contentText } from "../lib/bidi";
import { md } from "../lib/markdown";
import { readingLayout } from "../components/readingLayout";
import { NO_VALUE, formatDuration } from "../lib/time";
import { formatNumber } from "../i18n/i18n";
import { T } from "../i18n/strings-player";
import { TP } from "../i18n/strings-play";
import { TG } from "../i18n/strings-game";
import { TW } from "../i18n/strings-case";
import { errorMessage, nextCaseId, stageLabel, type CaseCtx } from "./caseParts";
import { getLang } from "../i18n/i18n";

export type Debrief = {
  /** Draws (or redraws) the score card; the story is fetched the first time. */
  readonly draw: (p: ProgressView) => void;
  /** Back to empty (the account gate is up again). */
  readonly reset: () => void;
};

export function createDebrief(ctx: CaseCtx): Debrief {
  const { c, ws } = ctx;
  let debriefLoaded = false;
  const debriefBody = h("div", { class: "prose" }, h("p", { class: "muted" }, T().loadingDebrief));
  const debriefCard = h("div", { class: "debrief-card" });
  const draw = (p: ProgressView): void => {
    const pane = ws.pane("debrief");
    if (!debriefLoaded) {
      debriefLoaded = true;
      // The debrief is long: an "On this page" contents list appears once it has enough headings.
      const reading = readingLayout({ content: debriefBody, tocLabel: TP().onThisPage, idPrefix: "debrief" });
      setChildren(
        pane,
        h("div", { class: "debrief" }, h("p", { class: "stage-kicker" }, T().debrief), h("h2", { class: "stage-goal", tabindex: "-1" }, T().caseClosed), debriefCard, reading.element),
      );
      getDebrief(c.id)
        .then((markdown) => {
          debriefBody.replaceChildren(scrollableTables(bidiProse(html("div", {}, md(markdown)))));
          reading.refresh();
        })
        .catch((err: unknown) => {
          debriefBody.replaceChildren(h("p", { class: "muted" }, err instanceof ApiError && err.status === 403 ? T().finishAll : errorMessage(err)));
        });
    }
    // Not a dead end: the next case (or keeping the score, for a guest) first; the leaderboard second.
    const guest = isGuest(cachedAccount());
    const next = nextCaseId(c);
    // A guest's first step is the save card (#227): create an account, or bring the run into an existing one.
    const primary = guest
      ? null
      : next !== null
        ? h("a", { class: "btn btn-primary", href: `#/case/${encodeURIComponent(next)}` }, TW().debriefNextCase)
        : h("a", { class: "btn btn-primary", href: "#/cases" }, T().backToCases);
    setChildren(
      debriefCard,
      h(
        "div",
        { class: "score-card" },
        h(
          "p",
          { class: "score-big" },
          formatNumber(p.score),
          h("span", { class: "muted" }, ` ${TG().ptsUnit} · ${TG().parOf(p.maxScore)}`),
          p.score > p.maxScore ? h("span", { class: "chip chip-completed above-par" }, `▲ ${TG().abovePar}`) : null,
        ),
        stageTotals(c, p),
        h("div", { class: "debrief-share" }, shareLine(c, p), copyButton(() => shareText(c, p), T().copyResult)),
      ),
      h(
        "div",
        { class: "row-actions debrief-next" },
        primary,
        h("a", { class: "btn", href: "#/leaderboard" }, TG().homeLeaderboard),
        guest || next === null ? h("a", { class: "btn btn-ghost", href: "#/cases" }, T().backToCases) : null,
      ),
    );
    // the save card comes before the next steps, so it is the guest's first action
    const save = guestSaveCard("debrief");
    if (save !== null) debriefCard.lastElementChild?.before(save);
  };
  return {
    draw,
    reset: () => {
      debriefLoaded = false;
      setChildren(ws.pane("debrief"));
    },
  };
}

/* ================= Debrief ================= */

function caseElapsed(player: ProgressView): string {
  if (player.setupDoneAt === null) return NO_VALUE;
  const end = player.completedAt !== null ? Date.parse(player.completedAt) : Date.now();
  return formatDuration((end - Date.parse(player.setupDoneAt)) / 1000, getLang());
}

function totalHints(player: ProgressView): number {
  return QUESTION_ORDER.reduce((n, id) => n + (player.stages[id]?.hintsRevealed ?? 0) + (player.stages[id]?.tipRevealed === true ? 1 : 0), 0);
}

/** The copied share text (plain; the clipboard can't carry isolation). */
function shareText(c: Case, player: ProgressView): string {
  return ["IncidentLab", c.title, TP().sharePts(player.score), TP().sharePar(player.maxScore), TP().shareHints(totalHints(player)), caseElapsed(player)].join(" · ");
}

/**
 * The visible share line: a sentence in the UI's direction, with only the LTR parts (brand, an English
 * title, numbers, the clock) isolated in <bdi>, so Hebrew keeps its logical order.
 */
function shareLine(c: Case, player: ProgressView): HTMLElement {
  const sep = " · ";
  return h(
    "p",
    { class: "share-line" },
    h("bdi", { dir: "ltr" }, "IncidentLab"),
    sep,
    h("bdi", { lang: HEBREW.test(c.title) ? null : "en" }, c.title),
    sep,
    h("bdi", {}, TP().sharePts(player.score)),
    sep,
    h("bdi", {}, TP().sharePar(player.maxScore)),
    sep,
    TP().shareHints(totalHints(player)),
    sep,
    h("bdi", { class: "tnum" }, caseElapsed(player)),
  );
}

/**
 * A wide markdown table scrolls sideways in a named, focusable region (#249, WCAG 2.1.1): keyboard users can
 * then scroll it, and the region is named by the heading above it.
 */
function scrollableTables<E extends HTMLElement>(el: E): E {
  for (const table of el.querySelectorAll("table")) {
    let heading: Element | null = table.previousElementSibling;
    while (heading !== null && !/^H[1-6]$/.test(heading.tagName)) heading = heading.previousElementSibling;
    const label = heading?.textContent?.trim() || TP().proseTable;
    const region = h("div", { class: "prose-table", role: "region", tabindex: "0", "aria-label": label });
    table.replaceWith(region);
    region.append(table);
  }
  return el;
}

/** Debrief: points per stage, the completion bonus and the total. */
function stageTotals(c: Case, player: ProgressView): HTMLElement {
  return h(
    "table",
    { class: "breakdown stage-totals" },
    h("caption", {}, TG().perStage),
    h(
      "tbody",
      {},
      QUESTION_ORDER.map((id, i) => {
        const s = player.stages[id];
        const revealed = s?.status === "revealed";
        return h(
          "tr",
          { class: revealed || (s?.points ?? 0) === 0 ? "is-zero" : "is-plus" },
          h(
            "th",
            { scope: "row" },
            h("bdi", {}, `${i + 1}.`),
            " ",
            contentText("bdi", {}, stageLabel(c, id)),
            // Where the points went: revealed, or the help bought on this stage.
            s === undefined
              ? null
              : h("span", { class: "bd-detail muted" }, revealed ? TG().revealedShort : TP().stageCosts(s.hintsRevealed, s.commandsRevealed, s.wrongAttempts)),
          ),
          h("td", { class: "num" }, String(s?.points ?? 0)),
        );
      }),
      h(
        "tr",
        { class: player.completionBonus > 0 ? "is-plus" : "is-zero" },
        h("th", { scope: "row" }, player.completionBonus > 0 ? TG().completionBonus : TG().completionNone),
        h("td", { class: "num" }, TG().pts(player.completionBonus)),
      ),
    ),
    h("tfoot", {}, h("tr", { class: "is-total" }, h("th", { scope: "row" }, TG().totalLabel), h("td", { class: "num" }, formatNumber(player.score)))),
  );
}


