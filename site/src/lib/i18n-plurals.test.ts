// Counted nouns go through plural() (#238, DESIGN.md Voice): a `n === 1 ?` ternary gets Hebrew's dual and "0" wrong.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

test("no string table picks a plural form by hand", () => {
  for (const dir of ["../i18n/", "../i18n/he/"]) {
    const url = new URL(dir, import.meta.url);
    for (const file of readdirSync(url).filter((f) => f.endsWith(".ts"))) {
      assert.doesNotMatch(readFileSync(new URL(file, url), "utf8"), /[=!]== ?1 \?/, `${dir}${file} uses plural() from lib/plural`);
    }
  }
});
