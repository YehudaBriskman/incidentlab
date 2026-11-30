// The plural helper (#251): English one/other, the Hebrew dual, zero forms, locale digits and preformatted counts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { plural, pluralCategory } from "./plural.ts";

const guestsEn = { one: "# guest", other: "# guests" };
const daysHe = { one: "יום אחד", two: "יומיים", other: "# ימים" };

test("English: one for 1, other for 0, 2 and more", () => {
  assert.equal(plural("en", 1, guestsEn), "1 guest");
  assert.equal(plural("en", 0, guestsEn), "0 guests");
  assert.equal(plural("en", 2, guestsEn), "2 guests");
  assert.equal(plural("en", 21, guestsEn), "21 guests");
});

test("Hebrew: one, the dual for 2, other for the rest", () => {
  assert.equal(plural("he", 1, daysHe), "יום אחד");
  assert.equal(plural("he", 2, daysHe), "יומיים");
  assert.equal(plural("he", 3, daysHe), "3 ימים");
  assert.equal(plural("he", 20, daysHe), "20 ימים");
  assert.equal(plural("he", 0, daysHe), "0 ימים");
});

test("Hebrew without a dual form falls back to other for 2", () => {
  assert.equal(plural("he", 2, { one: "בקשה אחת", other: "# בקשות" }), "2 בקשות");
});

test("a zero form wins for 0 only", () => {
  const forms = { zero: "no requests", one: "# request", other: "# requests" };
  assert.equal(plural("en", 0, forms), "no requests");
  assert.equal(plural("en", 1, forms), "1 request");
});

test("counts use the locale's grouping, or the preformatted value given", () => {
  assert.equal(plural("en", 1030, guestsEn), "1,030 guests");
  assert.equal(plural("he", 1030, daysHe), "1,030 ימים");
  assert.equal(plural("en", 5, guestsEn, "five"), "five guests");
});

test("categories: English has no dual, Hebrew does", () => {
  assert.equal(pluralCategory("en", 2), "other");
  assert.equal(pluralCategory("he", 2), "two");
  assert.equal(pluralCategory("he", 1), "one");
  assert.equal(pluralCategory("en", 1.5), "other");
});
