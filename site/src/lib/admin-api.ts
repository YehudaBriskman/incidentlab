// Typed client for the instructor/admin endpoints. Every response is parsed with the shared zod contract.
// Auth: every request carries the session cookie (credentials "same-origin"); the X-Admin-Key header is added
// only when an admin key was entered in this tab. The server accepts either (a bad header is never ignored).
import type { z } from "zod";
import {
  AccountResponseSchema,
  AdminBoardVisibilityResponseSchema,
  AdminOverviewSchema,
  AuthorAccessRequestsResponseSchema,
  type AdminOverview,
  SessionResponseSchema,
  AccountClassLimitResponseSchema,
  AdminAccountsResponseSchema,
  AdminClassesResponseSchema,
  AdminPasswordResetRequestsResponseSchema,
  type AdminPasswordResetRequest,
  AdminUsersResponseSchema,
  ClassResponseSchema,
  AdminProgressResponseSchema,
  AdminResetRequestSchema,
  AdminStatsResponseSchema,
  ApproveAllResponseSchema,
  AuditResponseSchema,
  ErrorBodySchema,
  EventResponseSchema,
  EventSchema,
  LeaderboardResponseSchema,
  ResetPasswordResponseSchema,
  ScheduleResponseSchema,
  ScheduleSchema,
  SettingsResponseSchema,
  SettingsSchema,
  TodayResponseSchema,
  TrashResponseSchema,
  TrashRestoreResponseSchema,
  type AccountRecordRole,
  type AccountView,
  type AdminClass,
  type AdminUsersQuery,
  type AdminUsersResponse,
  type AuditEntry,
  type LeaderboardResponse,
  type LiveEvent,
  type Schedule,
  type Settings,
  type TodayResponse,
  type TrashEntry,
} from "../../shared/contract";
import { ReviewsResponseSchema } from "../../shared/author-contract";

const ADMIN_KEY_STORAGE = "il.adminKey";
const FETCH_TIMEOUT_MS = 8000;
const DOWNLOAD_TIMEOUT_MS = 30000;

export type AdminAccountsResult = z.infer<typeof AdminAccountsResponseSchema>;
export type AdminProgressResult = z.infer<typeof AdminProgressResponseSchema>;
export type AdminStatsResult = z.infer<typeof AdminStatsResponseSchema>;
export type AdminEventResult = z.infer<typeof EventResponseSchema>;

export class AdminApiError extends Error {
  readonly status: number;
  /** machine-readable error code from the body (e.g. "conflict"), when the server sent one */
  readonly code: string | null;
  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
  }
}

export function getAdminKey(): string | null {
  try {
    const value = sessionStorage.getItem(ADMIN_KEY_STORAGE);
    return value && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

export function setAdminKey(key: string): void {
  try {
    sessionStorage.setItem(ADMIN_KEY_STORAGE, key);
  } catch {
    // Storage unavailable (private mode): the key simply won't persist across reloads.
  }
}

export function clearAdminKey(): void {
  try {
    sessionStorage.removeItem(ADMIN_KEY_STORAGE);
  } catch {
    // ignore
  }
}

async function readError(res: Response): Promise<AdminApiError> {
  try {
    const body: unknown = await res.json();
    const parsed = ErrorBodySchema.safeParse(body);
    if (parsed.success) return new AdminApiError(res.status, parsed.data.error, parsed.data.code ?? null);
  } catch {
    // non-JSON error body
  }
  return new AdminApiError(res.status, `Request failed (${res.status})`);
}

/** admin: true adds X-Admin-Key when a key was entered in this tab. The session cookie is always sent. */
async function apiFetch(path: string, opts: { admin: boolean; init?: RequestInit; timeoutMs?: number }): Promise<Response> {
  const init = opts.init ?? {};
  const headers = new Headers(init.headers);
  const key = opts.admin ? getAdminKey() : null;
  if (key !== null) headers.set("X-Admin-Key", key);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), opts.timeoutMs ?? FETCH_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, credentials: "same-origin", cache: "no-store", signal: controller.signal });
  } catch {
    throw new AdminApiError(
      0,
      controller.signal.aborted ? "Request timed out" : "Network error: could not reach the server",
    );
  } finally {
    window.clearTimeout(timer);
  }
  if (!res.ok) throw await readError(res);
  return res;
}

const adminFetch = (path: string, init?: RequestInit): Promise<Response> => apiFetch(path, { admin: true, init });

async function parseJson<S extends z.ZodType>(res: Response, schema: S, path: string): Promise<z.infer<S>> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new AdminApiError(res.status, `Invalid JSON from ${path}`);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AdminApiError(res.status, `Unexpected response shape from ${path}`);
  return parsed.data;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

const seg = encodeURIComponent;

// ---- public / session ----------------------------------------------------------

export async function fetchToday(): Promise<TodayResponse> {
  const path = "/api/today";
  return parseJson(await apiFetch(path, { admin: false }), TodayResponseSchema, path);
}

/** The signed-in account from the session cookie, or null when nobody is signed in. */
export async function fetchMe(): Promise<AccountView | null> {
  const path = "/api/session";
  return (await parseJson(await apiFetch(path, { admin: false }), SessionResponseSchema, path)).account;
}

/** Ends the cookie session (admin signed in on the sign-in page). */
export async function logoutSession(): Promise<void> {
  await apiFetch("/api/auth/logout", { admin: false, init: jsonInit("POST", {}) });
}

/** The public leaderboard (overall when caseId is null). It honours the freeze, so it is safe to project. */
export async function fetchPublicLeaderboard(caseId: string | null): Promise<LeaderboardResponse> {
  const path = caseId === null ? "/api/leaderboard" : `/api/leaderboard?caseId=${seg(caseId)}`;
  return parseJson(await apiFetch(path, { admin: false }), LeaderboardResponseSchema, "/api/leaderboard");
}

// ---- accounts ----------------------------------------------------------------

export async function fetchAccounts(): Promise<AdminAccountsResult> {
  const path = "/api/admin/accounts";
  return parseJson(await adminFetch(path), AdminAccountsResponseSchema, path);
}

/**
 * One page of the console's users list (#185), filtered and sorted on the server. Fetched on demand (opening the
 * section, a search, a filter, a page, a manual refresh): never on the dashboard's timer.
 */
export async function fetchUsers(query: Partial<AdminUsersQuery> = {}): Promise<AdminUsersResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  const path = `/api/admin/users${qs === "" ? "" : `?${qs}`}`;
  return parseJson(await adminFetch(path), AdminUsersResponseSchema, "/api/admin/users");
}

/** How many active classes the account may own; null puts it back to the site default (#179). */
export async function setAccountClassLimit(id: string, classLimit: number | null): Promise<number | null> {
  const path = `/api/admin/accounts/${seg(id)}/class-limit`;
  return (await parseJson(await adminFetch(path, jsonInit("PUT", { classLimit })), AccountClassLimitResponseSchema, "/api/admin/accounts/:id/class-limit")).classLimit;
}

/** Approves, or bans (`reject`); a ban may carry the reason the player reads at sign-in (#236). */
export async function setAccountStatus(id: string, action: "approve" | "reject", reason?: string): Promise<AccountView> {
  const path = `/api/admin/accounts/${seg(id)}/${action}`;
  const payload = action === "reject" && reason !== undefined && reason.trim() !== "" ? { reason: reason.trim() } : {};
  const body = await parseJson(await adminFetch(path, jsonInit("POST", payload)), AccountResponseSchema, path);
  return body.account;
}

/** The owner's forced rename (#236); 409 "username-taken" or "reserved" when the name can't be used. */
export async function renameAccount(id: string, username: string): Promise<AccountView> {
  const path = `/api/admin/accounts/${seg(id)}/username`;
  return (await parseJson(await adminFetch(path, jsonInit("PUT", { username })), AccountResponseSchema, "/api/admin/accounts/:id/username")).account;
}

/** Hides an account from every board, or shows it again (#236). */
export async function setAccountHidden(id: string, hidden: boolean): Promise<boolean> {
  const path = `/api/admin/accounts/${seg(id)}/board-visibility`;
  return (await parseJson(await adminFetch(path, jsonInit("PUT", { hidden })), AdminBoardVisibilityResponseSchema, "/api/admin/accounts/:id/board-visibility")).hiddenFromBoards;
}

/** How many players asked for author access (#234), for the console's "Needs you" strip (#285). */
export async function fetchAuthorRequestCount(): Promise<number> {
  const path = "/api/admin/author-requests";
  return (await parseJson(await adminFetch(path), AuthorAccessRequestsResponseSchema, path)).requests.length;
}

/** The owner overview (#235): on demand, never on the dashboard's timer. */
export async function fetchOverview(): Promise<AdminOverview> {
  const path = "/api/admin/overview";
  return parseJson(await adminFetch(path), AdminOverviewSchema, path);
}

/** Grants or revokes the author role (who may upload cases). */
export async function setAccountRole(id: string, role: AccountRecordRole): Promise<AccountView> {
  const path = `/api/admin/accounts/${seg(id)}/role`;
  const body = await parseJson(await adminFetch(path, jsonInit("PUT", { role })), AccountResponseSchema, path);
  return body.account;
}

/** How many status changes run at once in a bulk action (the server is serverless: don't burst it). */
const BULK_CONCURRENCY = 4;

/**
 * Approves or rejects several accounts, one request each (there is no bulk endpoint). Never throws: the caller
 * gets the accounts that changed and the errors of the ones that didn't, so a partial failure can be reported.
 */
export async function setAccountsStatus(
  ids: readonly string[],
  action: "approve" | "reject",
): Promise<{ ok: AccountView[]; errors: unknown[] }> {
  const ok: AccountView[] = [];
  const errors: unknown[] = [];
  for (let i = 0; i < ids.length; i += BULK_CONCURRENCY) {
    const batch = ids.slice(i, i + BULK_CONCURRENCY);
    const results = await Promise.allSettled(batch.map((id) => setAccountStatus(id, action)));
    for (const r of results) {
      if (r.status === "fulfilled") ok.push(r.value);
      else errors.push(r.reason);
    }
  }
  return { ok, errors };
}

export async function approveAll(): Promise<number> {
  const path = "/api/admin/accounts/approve-all";
  return (await parseJson(await adminFetch(path, jsonInit("POST", {})), ApproveAllResponseSchema, path)).approved;
}

/** Signs the player out and forces a password change at their next sign-in. Returns the one-time password. */
export async function resetAccountPassword(id: string): Promise<string> {
  const path = `/api/admin/accounts/${seg(id)}/reset-password`;
  return (await parseJson(await adminFetch(path, jsonInit("POST", {})), ResetPasswordResponseSchema, "/api/admin/accounts/:id/reset-password"))
    .temporaryPassword;
}

// ---- teacher-vouched password resets (#254) ----------------------------------------

/** Open requests a class admin vouched for (only vouches that still hold). */
export async function fetchResetRequests(): Promise<AdminPasswordResetRequest[]> {
  const path = "/api/admin/reset-requests";
  return (await parseJson(await adminFetch(path), AdminPasswordResetRequestsResponseSchema, path)).requests;
}

/** Approves a vouched request: returns the one-time temporary password (the player is signed out everywhere). */
export async function approveResetRequest(accountId: string): Promise<string> {
  const path = `/api/admin/reset-requests/${seg(accountId)}/approve`;
  return (await parseJson(await adminFetch(path, jsonInit("POST", {})), ResetPasswordResponseSchema, "/api/admin/reset-requests/:id/approve")).temporaryPassword;
}

export async function rejectResetRequest(accountId: string): Promise<void> {
  await adminFetch(`/api/admin/reset-requests/${seg(accountId)}/reject`, jsonInit("POST", {}));
}

export async function deleteAccount(id: string): Promise<void> {
  await adminFetch(`/api/admin/accounts/${seg(id)}`, { method: "DELETE" });
}

// ---- classes and reviews (the owner console, #185) ---------------------------------

export async function fetchAdminClasses(): Promise<AdminClass[]> {
  const path = "/api/admin/classes";
  return (await parseJson(await adminFetch(path), AdminClassesResponseSchema, path)).classes;
}

export async function setClassMemberLimit(id: string, memberLimit: number): Promise<void> {
  const path = `/api/admin/classes/${seg(id)}/limits`;
  await parseJson(await adminFetch(path, jsonInit("PUT", { memberLimit })), ClassResponseSchema, "/api/admin/classes/:id/limits");
}

/** Archives (stops joins and edits, keeps every record) or restores a class, as the site owner. */
export async function setClassArchived(id: string, archived: boolean): Promise<void> {
  const path = `/api/classes/${seg(id)}/${archived ? "archive" : "restore"}`;
  await parseJson(await adminFetch(path, jsonInit("POST", {})), ClassResponseSchema, "/api/classes/:id/archive");
}

/** How many cases wait for the owner's review (#184): the console's badge on the Reviews link. */
export async function fetchReviewCount(): Promise<number> {
  const path = "/api/admin/reviews";
  return (await parseJson(await adminFetch(path), ReviewsResponseSchema, path)).reviews.length;
}

// ---- live progress -----------------------------------------------------------

export async function fetchProgress(caseId: string): Promise<AdminProgressResult> {
  const path = `/api/admin/progress?caseId=${seg(caseId)}`;
  return parseJson(await adminFetch(path), AdminProgressResponseSchema, "/api/admin/progress");
}

export async function restartPlayerCase(accountId: string, caseId: string): Promise<void> {
  await adminFetch(`/api/admin/progress/${seg(accountId)}/${seg(caseId)}`, { method: "DELETE" });
}

/** Wipes progress for one case (or every case when caseId is omitted). Accounts stay. */
export async function resetProgress(caseId?: string): Promise<void> {
  const body = AdminResetRequestSchema.parse(caseId === undefined ? { confirm: "RESET" } : { confirm: "RESET", caseId });
  await adminFetch("/api/admin/reset", jsonInit("POST", body));
}

// ---- trash (recently deleted accounts and case progress) ----------------------

export async function fetchTrash(): Promise<TrashEntry[]> {
  const path = "/api/admin/trash";
  return (await parseJson(await adminFetch(path), TrashResponseSchema, path)).entries;
}

/** Restores a trash entry. Records that would overwrite newer data are skipped; 409 "conflict" when the account was taken again. */
export async function restoreTrash(id: string): Promise<{ restored: number; skipped: number }> {
  const path = `/api/admin/trash/${seg(id)}/restore`;
  return parseJson(await adminFetch(path, jsonInit("POST", {})), TrashRestoreResponseSchema, "/api/admin/trash/:id/restore");
}

// ---- schedule ----------------------------------------------------------------

export async function fetchSchedule(): Promise<Schedule> {
  const path = "/api/admin/schedule";
  return (await parseJson(await adminFetch(path), ScheduleResponseSchema, path)).schedule;
}

export async function saveSchedule(schedule: Schedule): Promise<Schedule> {
  const path = "/api/admin/schedule";
  const local = ScheduleSchema.safeParse(schedule);
  if (!local.success) throw new AdminApiError(400, local.error.issues[0]?.message ?? "Invalid schedule");
  return (await parseJson(await adminFetch(path, jsonInit("PUT", local.data)), ScheduleResponseSchema, path)).schedule;
}

// ---- settings (the legacy site invite code, #204: no longer edited in the UI) ----

export async function fetchSettings(): Promise<Settings> {
  const path = "/api/admin/settings";
  return (await parseJson(await adminFetch(path), SettingsResponseSchema, path)).settings;
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  const path = "/api/admin/settings";
  const local = SettingsSchema.safeParse(settings);
  if (!local.success) throw new AdminApiError(400, local.error.issues[0]?.message ?? "Invalid settings");
  return (await parseJson(await adminFetch(path, jsonInit("PUT", local.data)), SettingsResponseSchema, path)).settings;
}

// ---- live event --------------------------------------------------------------

export async function fetchEvent(): Promise<AdminEventResult> {
  const path = "/api/admin/event";
  return parseJson(await adminFetch(path), EventResponseSchema, path);
}

export async function saveEvent(event: LiveEvent): Promise<AdminEventResult> {
  const path = "/api/admin/event";
  const local = EventSchema.safeParse(event);
  if (!local.success) {
    const issue = local.error.issues[0];
    const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
    throw new AdminApiError(400, issue ? `${where}${issue.message}` : "Invalid event");
  }
  return parseJson(await adminFetch(path, jsonInit("PUT", local.data)), EventResponseSchema, path);
}

// ---- stats, audit, export -----------------------------------------------------

export async function fetchCaseStats(): Promise<AdminStatsResult> {
  const path = "/api/admin/stats";
  return parseJson(await adminFetch(path), AdminStatsResponseSchema, path);
}

export type AdminAuditResult = { entries: AuditEntry[]; names: Readonly<Record<string, string>>; nextCursor: string | null };

/**
 * One page of audit entries, newest first, with the usernames and class names behind their ids (#185). Without
 * `before` it is the newest page; with the previous page's `nextCursor` it is the next older one (#241).
 */
export async function fetchAudit(limit = 100, before: string | null = null): Promise<AdminAuditResult> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (before !== null) params.set("before", before);
  return parseJson(await adminFetch(`/api/admin/audit?${params.toString()}`), AuditResponseSchema, "/api/admin/audit");
}

/** Downloads the results CSV with the same auth as every other admin call. */
export async function fetchExportCsv(): Promise<{ blob: Blob; filename: string }> {
  const res = await apiFetch("/api/admin/export.csv", { admin: true, timeoutMs: DOWNLOAD_TIMEOUT_MS });
  const disposition = res.headers.get("content-disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const fallback = `incidentlab-results-${new Date().toISOString().slice(0, 10)}.csv`;
  return { blob: await res.blob(), filename: match?.[1] ?? fallback };
}
