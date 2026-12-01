// The Question tab's side column (#300): beside the reading card above 1200px, so the stage's working material is
// in view next to the question instead of under the fold. It holds the stage's Explorer tip (bought for points) with "Open in Evidence"
// (the tip's file and filters preset), this stage's commands as compact rows (each opens its row on the Commands
// tab) and the hints the player bought. Below 1200px only the tip shows, under the card; the commands and hints
// have their own tabs there. Hint texts come from `progress.unlocked`, so only bought ones ever reach the page, and
// a command row shows only the free syntax.
import type { QuestionId, ProgressView } from "../../shared/contract";
import type { Case, Question } from "../../shared/case";
import { h } from "../lib/dom";
import { tipPreset, tipQuery } from "../lib/stage-tip";
import { prose } from "./caseParts";
import { boughtTip, tipOffer } from "./explorerTip";
import { T } from "../i18n/strings-player";
import { TP } from "../i18n/strings-play";
import { TW } from "../i18n/strings-case";

export type StageSideInput = {
  readonly c: Case;
  readonly id: QuestionId;
  readonly q: Question;
  readonly progress: ProgressView;
  /** Shows the Evidence tab; with an Explorer query when the tip names a file of the case. */
  readonly openEvidence: (query: string | null) => void;
  /** Shows the Commands tab with this command's row open. */
  readonly openCommand: (toolId: string) => void;
  readonly openCommands: () => void;
  readonly openHints: () => void;
  /** Redraws after the tip is bought. */
  readonly onProgress: (next: ProgressView) => void;
};

/** The side column, or null when the stage has nothing to put in it (no tip, no commands, no hints). */
export function stageSide(input: StageSideInput): HTMLElement | null {
  const { c, id, q, progress } = input;
  const stage = q.stage;
  const headId = `q-side-${id}`;

  const text = boughtTip(progress, id);
  const offer = text === null ? tipOffer({ caseId: c.id, id, q, progress, onProgress: input.onProgress }) : null;
  const body =
    text !== null
      ? (() => {
          const preset = tipPreset(text, c.evidence.map((e) => e.path));
          const query = preset === null ? null : tipQuery(preset);
          return [
            prose("prose", text),
            h(
              "button",
              { type: "button", class: "btn btn-sm q-side-open", "data-preset": query ?? "", onclick: () => input.openEvidence(query) },
              TW().sideOpenEvidence,
            ),
          ];
        })()
      : offer;
  const tip =
    body !== null
      ? h("section", { class: "tip q-side-tip", "aria-labelledby": `${headId}-tip` }, h("h3", { id: `${headId}-tip` }, T().inExplorer), body)
      : null;

  const ids = stage?.tools ?? [];
  const items = c.toolbox.flatMap((sec) => sec.items).filter((it) => it.id !== undefined && ids.includes(it.id));
  const cmds =
    items.length > 0
      ? h(
          "section",
          { class: "q-side-block q-side-cmds", "aria-labelledby": `${headId}-cmds` },
          h("h3", { id: `${headId}-cmds` }, TW().sideCmdsHead),
          h(
            "ul",
            { class: "q-side-list" },
            items.map((item) => {
              const toolId = item.id ?? "";
              const revealed = progress.unlocked.commands[toolId] !== undefined;
              const syntax = item.syntax ?? "";
              return h(
                "li",
                {},
                h(
                  "button",
                  {
                    type: "button",
                    class: "q-side-cmd",
                    "data-tool": toolId,
                    // the row ellipsises both lines: the full text is the tooltip (and the name, below)
                    title: syntax === "" ? item.title : `${item.title}\n${syntax}`,
                    onclick: () => input.openCommand(toolId),
                  },
                  h("span", { class: "q-side-cmd-title" }, item.title, revealed ? h("span", { class: "q-side-cmd-tag" }, ` · ${TW().sideCmdRevealed}`) : null),
                  syntax !== "" ? h("bdi", { class: "q-side-cmd-line mono", dir: "ltr" }, syntax) : null,
                ),
              );
            }),
          ),
          h("button", { type: "button", class: "link-btn q-side-more", onclick: input.openCommands }, TW().sideCmdsAll),
        )
      : null;

  const bought = progress.unlocked.hints[id] ?? [];
  const hints = h(
    "section",
    { class: "q-side-block q-side-hints", "aria-labelledby": `${headId}-hints` },
    h("h3", { id: `${headId}-hints` }, TW().sideHintsHead),
    bought.length > 0
      ? h(
          "ol",
          { class: "hint-list q-side-hint-list" },
          bought.map((text, i) => h("li", { class: "hint" }, h("span", { class: "hint-label" }, TP().hintLabel(i + 1, q.hints[i]?.cost ?? 0)), prose("prose", text))),
        )
      : h("p", { class: "muted small" }, TW().hintsNoneBought),
    h("button", { type: "button", class: "link-btn q-side-more", onclick: input.openHints }, TW().needHelpOpen),
  );

  if (tip === null && cmds === null && bought.length === 0) return null;
  return h("aside", { class: "q-side", "aria-label": TW().sideLabel }, tip, cmds, hints);
}
