// One plural helper for the string catalogues (#251), on Intl.PluralRules: English has one/other, Hebrew has
// one/two/other (the dual: "יומיים", "שני תלמידים"). Each form is a template in which `#` becomes the count in the
// locale's digits ("1,030"), so a form may leave the number out ("כיתה אחת").
// Usage in a catalogue: `classCount: (n: number) => plural("he", n, { one: "כיתה אחת", two: "שתי כיתות", other: "# כיתות" })`.
import type { Lang } from "../i18n/i18n";

/** The same BCP 47 tags as i18n.ts `locale()` (kept here so the helper loads in node tests without the DOM). */
const locale = (lang: Lang): string => (lang === "he" ? "he-IL" : "en-GB");

export type PluralForms = {
  /** n = 1 in English and Hebrew */
  readonly one: string;
  /** everything else */
  readonly other: string;
  /** Hebrew n = 2 (the dual); falls back to `other` */
  readonly two?: string;
  /** n = 0, when the sentence reads better without the number ("no requests"); falls back to the rules */
  readonly zero?: string;
};

const rules = new Map<Lang, Intl.PluralRules>();
const numbers = new Map<Lang, Intl.NumberFormat>();

function rulesFor(lang: Lang): Intl.PluralRules {
  let r = rules.get(lang);
  if (r === undefined) {
    r = new Intl.PluralRules(locale(lang));
    rules.set(lang, r);
  }
  return r;
}

/** The count as the locale writes it ("1,030"). */
export function pluralNumber(lang: Lang, n: number): string {
  let f = numbers.get(lang);
  if (f === undefined) {
    f = new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 0 });
    numbers.set(lang, f);
  }
  return f.format(n);
}

/** The CLDR category of `n` in `lang`, narrowed to the forms the catalogues write ("many" and "few" read as other). */
export function pluralCategory(lang: Lang, n: number): "one" | "two" | "other" {
  const c = rulesFor(lang).select(n);
  return c === "one" || c === "two" ? c : "other";
}

/** The form of `forms` that fits `n` in `lang`, with `#` replaced by the count (or by `shown`, a preformatted count). */
export function plural(lang: Lang, n: number, forms: PluralForms, shown?: string): string {
  const category = pluralCategory(lang, n);
  const form =
    n === 0 && forms.zero !== undefined ? forms.zero : category === "one" ? forms.one : category === "two" ? (forms.two ?? forms.other) : forms.other;
  return form.replaceAll("#", shown ?? pluralNumber(lang, n));
}
