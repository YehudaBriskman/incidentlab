// Typed client for the classes API (#179, #181; docs/API.md "Classes"). Every response is parsed with the
// contract's zod schemas. Everything here is personalised (no-store) except the class board, which is public,
// CDN-cached and read by whoever holds its capability URL.
import {
  AdminProgressResponseSchema,
  ApproveClassMembersResponseSchema,
  ClassBoardResponseSchema,
  ClassInviteResponseSchema,
  ClassesResponseSchema,
  ClassJoinResponseSchema,
  ClassMemberResponseSchema,
  ClassMembersResponseSchema,
  ClassResponseSchema,
  ClassResetRequestResponseSchema,
  ClassResetRequestsResponseSchema,
  ClassSummarySchema,
  type ClassResetRequest,
  type ClassBoardResponse,
  type ClassInvite,
  type ClassDetail,
  type ClassMember,
  type ClassRole,
  type ClassSummary,
  type UpdateClassRequest,
} from "../../shared/contract";
import type { AdminProgressResult } from "./admin-api";
import { z } from "zod";
import { request, requestNoContent } from "./api";
import { FRESH_MS, createSnapshotCache } from "./snapshot-cache";

const seg = encodeURIComponent;
const classPath = (id: string, rest = ""): string => `/api/classes/${seg(id)}${rest}`;

/** Class names by id, from every class response of this page load (the breadcrumb shows them). */
const names = new Map<string, string>();
const remember = <C extends ClassSummary>(c: C): C => {
  names.set(c.id, c.name);
  return c;
};
export const cachedClassName = (id: string): string | undefined => names.get(id);

/**
 * The last `GET /api/classes` answer, per account, kept in this tab's sessionStorage (#245): with each class's
 * glance (#231) it is all home, the catalog, the case page, My stats, Settings and the account menu need, so they
 * share it instead of calling once each. Every class write from this tab drops it (`classWrite`).
 */
const mine = createSnapshotCache({ name: "classes", schema: z.array(ClassSummarySchema) });

export async function fetchMyClasses(): Promise<ClassSummary[]> {
  return (await request("GET", "/api/classes", ClassesResponseSchema)).classes.map(remember);
}

/**
 * My classes, from a copy at most `maxAgeMs` old for this account (a failed call is never kept). With `onUpdate`,
 * an older copy (up to ten minutes) comes at once and `onUpdate` gets the server's answer when it differs.
 */
export function cachedMyClasses(accountId: string, maxAgeMs: number = FRESH_MS, onUpdate?: (classes: ClassSummary[]) => void): Promise<ClassSummary[]> {
  return mine.load(accountId, fetchMyClasses, { maxAgeMs, onUpdate }).then((list) => list.map(remember));
}

/** Drops the shared copy (my classes changed). */
export const forgetMyClasses = (): void => {
  mine.clear();
};

/** A class write: whatever it changes (a name, an event, a membership, a token), my classes' copy is out of date. */
async function classWrite<T>(write: () => Promise<T>): Promise<T> {
  forgetMyClasses();
  try {
    return await write();
  } finally {
    forgetMyClasses(); // a read made while the write was out holds the old state
  }
}

export async function createClass(name: string): Promise<ClassDetail> {
  return classWrite(async () => remember((await request("POST", "/api/classes", ClassResponseSchema, { name })).class));
}

export async function joinClass(code: string): Promise<ClassSummary> {
  return classWrite(async () => remember((await request("POST", "/api/classes/join", ClassJoinResponseSchema, { code })).class));
}

/** What a join link names before sign-in (#226): the class name and its owner. Public; 404 for an unknown code. */
export async function lookupClass(code: string): Promise<ClassInvite> {
  return (await request("POST", "/api/classes/lookup", ClassInviteResponseSchema, { code })).invite;
}

export async function fetchClass(id: string): Promise<ClassDetail> {
  return remember((await request("GET", classPath(id), ClassResponseSchema)).class);
}

export async function updateClass(id: string, patch: UpdateClassRequest): Promise<ClassDetail> {
  return classWrite(async () => remember((await request("PATCH", classPath(id), ClassResponseSchema, patch)).class));
}

export async function archiveClass(id: string): Promise<ClassDetail> {
  return classWrite(async () => remember((await request("POST", classPath(id, "/archive"), ClassResponseSchema, {})).class));
}

export async function restoreClass(id: string): Promise<ClassDetail> {
  return classWrite(async () => remember((await request("POST", classPath(id, "/restore"), ClassResponseSchema, {})).class));
}

export async function rotateJoinCode(id: string): Promise<ClassDetail> {
  return classWrite(async () => remember((await request("POST", classPath(id, "/join-code/rotate"), ClassResponseSchema, {})).class));
}

export async function rotateBoardToken(id: string): Promise<ClassDetail> {
  return classWrite(async () => remember((await request("POST", classPath(id, "/board-token/rotate"), ClassResponseSchema, {})).class));
}

export async function leaveClass(id: string): Promise<void> {
  await classWrite(() => requestNoContent(classPath(id, "/leave"), {}));
}

export async function fetchClassMembers(id: string): Promise<ClassMember[]> {
  return (await request("GET", classPath(id, "/members"), ClassMembersResponseSchema)).members;
}

export async function approveClassMember(id: string, accountId: string): Promise<ClassMember> {
  return (await request("POST", classPath(id, `/members/${seg(accountId)}/approve`), ClassMemberResponseSchema, {})).member;
}

export async function removeClassMember(id: string, accountId: string): Promise<void> {
  await classWrite(() => requestNoContent(classPath(id, `/members/${seg(accountId)}/remove`), {}));
}

export async function setClassMemberRole(id: string, accountId: string, role: ClassRole): Promise<ClassMember> {
  return classWrite(async () => (await request("POST", classPath(id, `/members/${seg(accountId)}/role`), ClassMemberResponseSchema, { role })).member);
}

/** Approves every pending request, or only `accountIds` (#230): one call for the whole room. */
export async function approveClassMembers(id: string, accountIds?: readonly string[]): Promise<{ approved: ClassMember[]; skipped: string[] }> {
  return request("POST", classPath(id, "/members/approve"), ApproveClassMembersResponseSchema, accountIds === undefined ? {} : { accountIds: [...accountIds] });
}

/** Hands the class to an active co-admin (#232; owner only). */
export async function transferClass(id: string, accountId: string): Promise<ClassDetail> {
  return classWrite(async () => remember((await request("POST", classPath(id, "/transfer"), ClassResponseSchema, { accountId })).class));
}

/** The results CSV (#232): a plain same-origin link, so the browser downloads it with the session cookie. */
export const classResultsHref = (id: string): string => classPath(id, "/results.csv");

/** Open password reset requests of the class's active members (#254; class admins). */
export async function fetchClassResetRequests(id: string): Promise<ClassResetRequest[]> {
  return (await request("GET", classPath(id, "/reset-requests"), ClassResetRequestsResponseSchema)).requests;
}

/** "I know this student" (#254). It changes no password: the site owner approves the request. */
export async function vouchResetRequest(id: string, accountId: string): Promise<ClassResetRequest> {
  return (await request("POST", classPath(id, `/reset-requests/${seg(accountId)}/vouch`), ClassResetRequestResponseSchema, {})).request;
}

/**
 * Live progress of the class's active members on one case (class admins; the admin Live tab's shape). With a null
 * case the server picks the one to open on (#284: a live event's case first) and the answer's `caseId` names it.
 */
export async function fetchClassProgress(id: string, caseId: string | null): Promise<AdminProgressResult> {
  return request("GET", classPath(id, caseId === null ? "/progress" : `/progress?caseId=${seg(caseId)}`), AdminProgressResponseSchema);
}

/** The class board (public, CDN-cached): overall when `caseId` is null, else for that case. */
export async function fetchClassBoard(boardToken: string, caseId: string | null): Promise<ClassBoardResponse> {
  const query = caseId === null ? "" : `?caseId=${seg(caseId)}`;
  return request("GET", `/api/classboard/${seg(boardToken)}${query}`, ClassBoardResponseSchema);
}

/** The shareable join link for a code (#/join/<code>), on this site. */
/** A normalized join code the way it is shared: two groups of five, `ABCDE-FGHJK` (other lengths as they are). */
export const formatClassCode = (code: string): string => (code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code);

export const joinLink = (code: string): string => `${location.origin}${location.pathname}#/join/${seg(code)}`;

/** The class's "case of the day": the date in its time zone, then that day's case or the default. */
export function classToday(schedule: ClassDetail["schedule"], now = Date.now()): { date: string; caseId: string | null } | null {
  if (schedule === undefined) return null;
  let date: string;
  try {
    date = new Intl.DateTimeFormat("en-CA", { timeZone: schedule.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
  } catch {
    date = new Date(now).toISOString().slice(0, 10);
  }
  return { date, caseId: schedule.days[date] ?? schedule.defaultCaseId };
}
