// The Hebrew tables live in src/i18n/he/ and load only for Hebrew (#244). tsc checks each table against its English
// type; these tests check the wiring tsc can't see: every strings file is registered in a Hebrew group under the
// name it passes to defineStrings, and a table that doesn't fit is refused (English shows instead).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { sameShape } from "../i18n/i18n.ts";

const dir = new URL("../i18n/", import.meta.url);
const read = (name: string): string => readFileSync(new URL(name, dir), "utf8");

/** The names in a group file's `tables` object ("class-tools": classTools, account, case: caseTable…). */
function groupNames(file: string): string[] {
  const body = read(file).match(/export const tables[^=]*=\s*\{([^}]*)\}/)?.[1] ?? "";
  return body
    .split(",")
    .map((part) => part.trim().split(":")[0]?.trim().replace(/"/g, "") ?? "")
    .filter((name) => name.length > 0);
}

test("every strings file has a Hebrew table under its own name, in exactly one group", () => {
  const core = groupNames("he/core.ts");
  const more = groupNames("he/more.ts");
  const files = readdirSync(dir).filter((f) => /^strings-.*\.ts$/.test(f));
  assert.ok(files.length > 20);
  for (const file of files) {
    const name = read(file).match(/defineStrings\("([\w-]+)", en\)/)?.[1];
    assert.equal(name, file.replace(/^strings-|\.ts$/g, ""), `${file} names its tables after the file`);
    if (name === undefined) continue;
    assert.equal(Number(core.includes(name)) + Number(more.includes(name)), 1, `${name} is in one Hebrew group`);
    assert.match(read(`he/${name}.ts`), /export const he: \w+Strings = \{/, `he/${name}.ts exports its table`);
  }
});

test("no strings file passes its Hebrew table inline (the old { en, he } form)", () => {
  for (const file of readdirSync(dir).filter((f) => /^strings-.*\.ts$/.test(f))) {
    assert.doesNotMatch(read(file), /defineStrings\(\{/, `${file} uses defineStrings(name, en)`);
  }
});

test("sameShape accepts a table with every key and kind of value, and refuses anything else", () => {
  const en = { title: "Title", count: (n: number): string => `${n} items` };
  assert.equal(sameShape(en, { title: "כותרת", count: (n: number): string => `${n} פריטים` }), true);
  assert.equal(sameShape(en, { title: "כותרת" }), false, "a missing key");
  assert.equal(sameShape(en, { title: "כותרת", count: "3" }), false, "a string where a function belongs");
  assert.equal(sameShape(en, null), false);
  assert.equal(sameShape(en, "he"), false);
});
