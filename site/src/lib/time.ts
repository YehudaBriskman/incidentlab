// The one place times become text (#238). DOM-free (node-testable); the language is passed in.
//   formatClock      a ticking clock ("05:07", "1:02:03"): live clocks only
//   formatCountdown  the event chips' countdown: a clock, or "2d 4h 5m" from a day up
//   formatDuration   time spent, and prose such as "ends in": two units ("1 hr 28 mins")
//   formatRelative   "6 min ago" / "in 2 days"
// Missing values read "—", never a zero clock.
import type { Lang } from "../i18n/i18n";

export const NO_VALUE = "—";

/** The one locale per language for dates, durations and relative times (the same tags as i18n.ts `locale()`). */
export const dateLocale = (lang: Lang): string => (lang === "he" ? "he-IL" : "en-GB");

const pad = (n: number): string => String(n).padStart(2, "0");

/** "05:07" / "1:02:03" for a running clock. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export type DurationUnit = "day" | "hour" | "minute" | "second";
const unitFormats = new Map<string, Intl.NumberFormat>();

/** "33 mins" / "33 דק׳": one Intl unit formatter per locale, unit and width (cached; polls format hundreds a minute). */
export function formatUnit(n: number, unit: DurationUnit, lang: Lang, width: "short" | "narrow" = "short"): string {
  const key = `${lang}|${unit}|${width}`;
  let f = unitFormats.get(key);
  if (!f) {
    f = new Intl.NumberFormat(dateLocale(lang), { style: "unit", unit, unitDisplay: width });
    unitFormats.set(key, f);
  }
  return f.format(n);
}

/** An event countdown: "12:05", "1:02:03", or "2d 4h 5m" from a day up. Rounds up, so it ends on zero. */
export function formatCountdown(ms: number, lang: Lang): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(total / 86_400);
  if (days === 0) return formatClock(total * 1000);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return [formatUnit(days, "day", lang, "narrow"), formatUnit(hours, "hour", lang, "narrow"), formatUnit(minutes, "minute", lang, "narrow")].join(" ");
}

/**
 * A length of time in two units at most ("1 hr 5 mins", "33 mins 38 secs"). `underMinute` replaces a value below a
 * minute ("< 1 min"); the caller passes it, so this file needs no string tables.
 */
export function formatDuration(seconds: number | null | undefined, lang: Lang, underMinute?: string): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return NO_VALUE;
  const total = Math.max(0, Math.round(seconds));
  if (underMinute !== undefined && total < 60) return underMinute;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const two = (a: string, rest: number, unit: DurationUnit): string => (rest > 0 ? `${a} ${formatUnit(rest, unit, lang)}` : a);
  if (hours > 0) return two(formatUnit(hours, "hour", lang), minutes, "minute");
  if (minutes > 0) return two(formatUnit(minutes, "minute", lang), secs, "second");
  return formatUnit(secs, "second", lang);
}

const relativeFormats = new Map<Lang, Intl.RelativeTimeFormat>();

/** "now", "6 mins ago", "in 2 days": an instant (ISO text or epoch ms) relative to `now`. */
export function formatRelative(at: string | number | null | undefined, now: number, lang: Lang): string {
  const t = typeof at === "number" ? at : at ? Date.parse(at) : Number.NaN;
  if (!Number.isFinite(t)) return NO_VALUE;
  let rtf = relativeFormats.get(lang);
  if (!rtf) {
    rtf = new Intl.RelativeTimeFormat(dateLocale(lang), { numeric: "auto", style: "short" });
    relativeFormats.set(lang, rtf);
  }
  const diff = (t - now) / 1000;
  const size = Math.abs(diff);
  const past = diff < 0;
  const whole = (n: number): number => (past ? -Math.floor(n) : Math.round(n));
  // ICU's Hebrew dual adds the number in parentheses ("בעוד שעתיים (2)"): the dual already says it (#251).
  const say = (n: number, unit: DurationUnit): string => rtf.format(n, unit).replace(/\s*\(\d+\)$/, "");
  if (size < 10) return say(0, "second");
  if (size < 60) return say(whole(size), "second");
  if (size < 3600) return say(whole(size / 60), "minute");
  if (size < 86_400) return say(whole(size / 3600), "hour");
  return say(whole(size / 86_400), "day");
}

/** Time of day to the second ("09:37:35"). */
export function formatTimeOfDay(at: number, lang: Lang): string {
  return new Intl.DateTimeFormat(dateLocale(lang), { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(at);
}
