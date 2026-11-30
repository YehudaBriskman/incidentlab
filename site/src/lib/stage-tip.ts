// The stage's "In the Explorer" tip as an Explorer preset (#300): the file it names and the filters it spells out,
// so "Open in Evidence" lands on that file with those filters on. Pure (no DOM), so node:test covers it.
//
// Tips are authored markdown (docs/CASE_CONTRACT.md), in English and Hebrew. A filter is a code span right after
// a bold filter kind ("add a **regex** filter `…`", "סננו **contains** ‏`…`"); a span with a <placeholder> is the
// player's own value and is left out. Only the spans in the same sentence as the first named file count, and never
// past another path, so a later file's filters never land on the first one.

export type TipStepKind = "contains" | "not" | "regex";
export type TipStep = { readonly kind: TipStepKind; readonly text: string };
export type TipPreset = {
  /** an evidence path from the case */
  readonly file: string;
  /** line filters, in the order the tip gives them */
  readonly steps: readonly TipStep[];
  /** JSON field conditions as typed (`msg = checkout.start`) */
  readonly json: readonly string[];
};

/** A bold filter kind and the few words between it and the code span ("filter", "filters for", "פילטר", "ל-"). */
const KIND_BEFORE = /\*\*(regex|contains|מכיל|NOT|JSON field filter)\*\*([^*`]{0,14})$/;
/** `<your stage 3 order>`, `<file name>`: something the player fills in. */
const PLACEHOLDER = /<[^<>]*[A-Za-z֐-׿][^<>]*>/;
/** The end of a sentence (or a clause the tip closes with ; or :) between two code spans. */
const SENTENCE_END = /[.;:!?](\s|$)/;
/** A file path or glob (`app/x.log`, `nodes/*.journal.log`), as opposed to a pattern. */
const PATH_LIKE = /^[\w.-]+(\/[\w.*-]+)+$/;

const KIND_OF: Readonly<Record<string, TipStepKind | "json">> = {
  regex: "regex",
  contains: "contains",
  "מכיל": "contains",
  NOT: "not",
  "JSON field filter": "json",
};

/** The preset a tip describes, or null when it names no single evidence file of the case. */
export function tipPreset(tip: string, paths: readonly string[]): TipPreset | null {
  const known = new Set(paths);
  const spans = [...tip.matchAll(/`([^`]+)`/g)].map((m) => ({ text: m[1] ?? "", start: m.index, end: m.index + m[0].length }));
  const at = spans.findIndex((s) => known.has(s.text));
  const first = spans[at];
  if (first === undefined) return null;
  const steps: TipStep[] = [];
  const json: string[] = [];
  let prevEnd = first.end;
  for (const span of spans.slice(at + 1)) {
    if (known.has(span.text) || PATH_LIKE.test(span.text)) break;
    const gap = tip.slice(prevEnd, span.start);
    if (SENTENCE_END.test(gap)) break;
    const kind = KIND_BEFORE.exec(gap);
    prevEnd = span.end;
    if (kind === null || PLACEHOLDER.test(span.text) || span.text.trim() === "") continue;
    const mapped = KIND_OF[kind[1] ?? ""];
    if (mapped === undefined) continue;
    if (mapped === "json") json.push(span.text);
    else steps.push({ kind: mapped, text: span.text });
  }
  return { file: first.text, steps, json };
}

const KIND_CODE: Readonly<Record<TipStepKind, string>> = { contains: "c", not: "n", regex: "r" };

/**
 * The Explorer's own query for a preset (the `f=`, `q=` and `jf=` of explorer/core.ts encodeState). Contains and
 * NOT steps ignore case, as a step added in the Explorer does; a regex matches case.
 */
export function tipQuery(preset: TipPreset): string {
  const p = new URLSearchParams();
  p.set("f", preset.file);
  for (const s of preset.steps) p.append("q", `${KIND_CODE[s.kind]}${s.kind === "regex" ? "" : "i"}:${s.text}`);
  for (const j of preset.json) p.append("jf", j);
  return p.toString();
}
