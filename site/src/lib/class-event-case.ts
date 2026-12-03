// "Tonight's event is case X" in one step (B-05): the class event form names a case, and saving it writes the
// event window, the class's case of the day on the event's date and the assigned cases in ONE class update. Pure
// helpers, so the rules are unit-tested without a browser.
import type { ClassSchedule, UpdateClassRequest } from "../../shared/contract";
import { dateInZone } from "./challenges.ts";

type ClassCases = { readonly schedule?: ClassSchedule; readonly caseIds?: readonly string[] };

/** The date (YYYY-MM-DD, in the class's time zone) the event belongs to: its start, else now. */
export function eventDate(schedule: ClassSchedule | undefined, startsAt: string | null, now: number): string {
  const at = startsAt === null ? now : Date.parse(startsAt);
  const t = Number.isNaN(at) ? now : at;
  return (schedule === undefined ? null : dateInZone(schedule.timezone, t)) ?? new Date(t).toISOString().slice(0, 10);
}

/** The case the event plays: the class's case of the day on the event's date (a set day, else the default). */
export function eventCaseOf(cls: ClassCases, startsAt: string | null, now: number): string | null {
  const s = cls.schedule;
  if (s === undefined) return null;
  return s.days[eventDate(s, startsAt, now)] ?? s.defaultCaseId;
}

/** The case is not among the class's assigned cases (an empty list = every public case, so never). */
export const caseUnassigned = (cls: ClassCases, caseId: string): boolean => {
  const ids = cls.caseIds ?? [];
  return ids.length > 0 && !ids.includes(caseId);
};

/**
 * What a class update adds to the event so that `caseId` is the event's case: the case of the day on the event's
 * date, and the case among the assigned ones (added, never replacing the others; an empty list stays empty, since
 * it already counts every public case). Fields that need no change are left out.
 */
export function eventCasePatch(
  cls: ClassCases,
  startsAt: string | null,
  caseId: string,
  now: number,
  fallbackZone: string,
): Pick<UpdateClassRequest, "schedule" | "caseIds"> {
  const out: Pick<UpdateClassRequest, "schedule" | "caseIds"> = {};
  const s: ClassSchedule = cls.schedule ?? { timezone: fallbackZone, defaultCaseId: null, days: {} };
  const date = eventDate(s, startsAt, now);
  if (s.days[date] !== caseId) out.schedule = { timezone: s.timezone, defaultCaseId: s.defaultCaseId, days: { ...s.days, [date]: caseId } };
  if (caseUnassigned(cls, caseId)) out.caseIds = [...(cls.caseIds ?? []), caseId];
  return out;
}
