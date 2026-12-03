// One evidence file's documentation (#311): who writes it, a sample record, the fields and the conventions.
// Shown in the Explorer's "Docs" sheet and in the setup page's file list. Free content: the format, not the answer.
import type { EvidenceDoc } from "../../shared/case";
import { h, html } from "../lib/dom";
import { bidiProse } from "../lib/bidi";
import { mdInline } from "../lib/markdown";
import { T } from "../i18n/strings-tools";
import { markCopyNote } from "../lib/copy-note";

/** A field name or example: authored either bare (`ts`) or as markdown with code spans (`a`, `b`). */
function codeish(text: string, cls: string): HTMLElement {
  return text.includes("`") ? html("span", { class: cls, dir: "ltr" }, mdInline(text)) : h("code", { class: cls, dir: "ltr" }, text);
}

export function evidenceDoc(doc: EvidenceDoc): HTMLElement {
  // #336: copies of the sheet's prose carry the note for AI assistants; the sample record (<pre>) and field names
  // (<code>) copy clean.
  const el = h(
    "div",
    { class: "ev-doc" },
    bidiProse(html("p", { class: "ev-doc-source" }, mdInline(doc.source))),
    doc.record !== undefined && doc.record !== ""
      ? h("figure", { class: "ev-doc-record" }, h("figcaption", { class: "ev-doc-label" }, T().docRecord), h("pre", { class: "code-block", dir: "ltr" }, h("code", {}, doc.record)))
      : null,
    doc.fields.length > 0
      ? h(
          "div",
          { class: "table-wrap" },
          h(
            "table",
            { class: "stats-table ev-doc-fields" },
            h("caption", { class: "visually-hidden" }, T().docFields),
            h("colgroup", {}, h("col", { class: "ev-doc-c1" }), h("col", { class: "ev-doc-c2" }), h("col", {})),
            h("thead", {}, h("tr", {}, h("th", { scope: "col" }, T().docField), h("th", { scope: "col" }, T().docExample), h("th", { scope: "col" }, T().docMeaning))),
            h(
              "tbody",
              {},
              doc.fields.map((f) =>
                h(
                  "tr",
                  {},
                  h("th", { scope: "row" }, codeish(f.name, "ev-doc-name")),
                  h("td", { "data-label": T().docExample }, codeish(f.example, "ev-doc-example")),
                  bidiProse(html("td", { "data-label": T().docMeaning }, mdInline(f.meaning))),
                ),
              ),
            ),
          ),
        )
      : null,
    doc.notes.length > 0
      ? h("div", {}, h("p", { class: "ev-doc-label" }, T().docNotes), h("ul", { class: "ev-doc-notes" }, doc.notes.map((n) => bidiProse(html("li", {}, mdInline(n))))))
      : null,
  );
  return markCopyNote(el);
}
