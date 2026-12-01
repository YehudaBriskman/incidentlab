// Formatting for the manage panels: numbers, durations, dates and relative times in the app locale (en-GB /
// he-IL, never the browser's default), plus small storage helpers for remembered preferences.
import { T } from "../../i18n/strings-tools";
import { getLang } from "../../i18n/i18n";
import { dateTimeZoneNode } from "../../lib/bidi";
import { dateLocale, formatDuration as duration, formatRelative, formatUnit } from "../../lib/time";

export const locale = (): string => dateLocale(getLang());

export function ms(iso: string | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

/** A duration from milliseconds, in the app language (lib/time). */
export const formatDuration = (totalMs: number): string => duration(totalMs / 1000, getLang());

/** A finish time: under a minute reads "< 1 min", not a broken-looking "0 sec". */
export const formatFinish = (totalMs: number): string => duration(totalMs / 1000, getLang(), T().admUnderMinute);

/** Whole minutes ("12 mins" / "12 דק׳"), for stuck and idle times. */
export const formatMinutes = (min: number): string => formatUnit(Math.max(0, Math.floor(min)), "minute", getLang());

export const formatSeconds = (sec: number | null): string => duration(sec, getLang());

// ---- dates: one format everywhere in the console and class management (#251) ----
// "30 Nov 2026" and "30 Nov 2026, 09:37" (he-IL: "30 בנוב׳ 2026, 09:37"): day, short month, year, 24-hour time. The
// zone is named only where a value came from a browser picker or in the full-time tooltip.

/** The date part of every console date. */
export const DATE_OPTS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
/** The date and time of every console timestamp. */
export const DATE_TIME_OPTS: Intl.DateTimeFormatOptions = { ...DATE_OPTS, hour: "2-digit", minute: "2-digit", hourCycle: "h23" };

const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(key: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const k = `${locale()}|${key}`;
  let f = dateFormats.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat(locale(), opts);
    dateFormats.set(k, f);
  }
  return f;
}

/** "30 Nov 2026": a day in the app locale (en-GB / he-IL), never the browser's (often en-US) default. */
export function formatDate(iso: string | null): string {
  const t = ms(iso);
  return t === null ? "—" : dateFormat("date", DATE_OPTS).format(t);
}

/** "30 Nov 2026, 09:37": date and time in the app locale. */
export function formatDateTime(iso: string | null): string {
  const t = ms(iso);
  return t === null ? "—" : dateFormat("datetime", DATE_TIME_OPTS).format(t);
}

/** Same, to the second and with the browser's time zone named ("30 Nov 2026, 09:37:35 GMT+2"): full-time tooltips. */
export function formatDateTimeSecZone(iso: string | null): string {
  const t = ms(iso);
  return t === null ? "—" : dateFormat("datetime-sec-zone", { ...DATE_TIME_OPTS, second: "2-digit", timeZoneName: "short" }).format(t);
}

const dateTimeZoneFmt = (): Intl.DateTimeFormat => dateFormat("datetime-zone", { ...DATE_TIME_OPTS, timeZoneName: "short" });

/** Same, with the time zone named ("25 Nov 2026, 18:30 GMT+2"): for values typed in a browser-formatted picker. */
export function formatDateTimeZone(iso: string | null): string {
  const t = ms(iso);
  return t === null ? "—" : dateTimeZoneFmt().format(t);
}

/** The same date and time as an element whose zone name is an LTR isolate kept on the time's line (#248). */
export function dateTimeZoneEl(iso: string | null): Node {
  const t = ms(iso);
  return t === null ? document.createTextNode("—") : dateTimeZoneNode(dateTimeZoneFmt(), t);
}

const numFormats = new Map<string, Intl.NumberFormat>();
export function numFormat(key: string, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const k = `${locale()}|${key}`;
  let f = numFormats.get(k);
  if (!f) {
    f = new Intl.NumberFormat(locale(), opts);
    numFormats.set(k, f);
  }
  return f;
}
/** Counts and scores with locale grouping ("1,475"). */
export const fmtInt = (n: number): string => numFormat("int", { maximumFractionDigits: 0 }).format(n);
/** Averages with one decimal ("2.3"). */
export const fmtDec1 = (n: number): string => numFormat("dec1", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);

export function formatPct(ratio: number | null): string {
  return ratio === null ? "—" : numFormat("pct", { style: "percent", maximumFractionDigits: 0 }).format(ratio);
}

/** "6 min ago" for a past instant. */
export const relativeAgo = (iso: string | null, now: number): string => formatRelative(iso, now, getLang());

/** "in 6 days" for a future instant; a past one reads "now". */
export function relativeIn(iso: string | null, now: number): string {
  const t = ms(iso);
  return formatRelative(t === null ? null : Math.max(t, now), now, getLang());
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const hi = sorted[mid] ?? 0;
  if (sorted.length % 2 === 1) return hi;
  const lo = sorted[mid - 1] ?? hi;
  return (lo + hi) / 2;
}

export const pad2 = (n: number): string => String(n).padStart(2, "0");
export const isoDay = (y: number, m0: number, d: number): string => `${y}-${pad2(m0 + 1)}-${pad2(d)}`;

export const errMessage = (err: unknown): string => (err instanceof Error ? err.message : T().admUnknownError);

export function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked: defaults apply
  }
}

export function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked: the preference lasts for this page only
  }
}
