// Guest play (#176): a signed-out visitor can start a case without an account, and later upgrade the guest to
// a full account. The upgrade keeps the account id, so every `progress:<case>:<id>` record stays theirs.
//
// A guest is a normal AccountRecord with kind "guest", status "approved" and role "player", so the game routes
// treat it like any player. It has no password (an empty hash never verifies) and its generated username
// `guest-<id>` is never claimed in the `username:` index, so nobody can sign in as a guest.
// Guests are on no leaderboard; idle guests are soft-deleted by the hygiene job (AccountHygieneService).
//
// A guest who already has an account signs in and keeps the progress (#227, `mergeInto`): per case the
// further-along record wins (more stages finished, then the higher score), never one that would lower the score.
// The guest is then soft-deleted like an admin delete (trash first), so a restore brings it back for 7 days.
import { GUEST_USERNAME_PREFIX, QUESTION_ORDER, isReservedUsernameKey, usernameKey } from "../../shared/contract.ts";
import type { AccountView, GuestMerge } from "../../shared/contract.ts";
import { ACCOUNT_SCHEMA_VERSION, AppError } from "../domain/types.ts";
import type { AccountRecord, ProgressRecord, SessionRecord } from "../domain/types.ts";
import type { FirstBloodRepository } from "../repositories/config-repositories.ts";
import type { Repositories } from "../repositories/repositories.ts";
import { REGISTER_LIMIT, SESSION_TTL_SECONDS, issueRecoveryCode, toAccountView } from "./AuthService.ts";
import type { AuthService, CredentialsInput, Session, SignInResult } from "./AuthService.ts";
import { generateAccountId, generateSessionToken, hashPassword, isWellFormedSessionToken, sha256Hex } from "./crypto.ts";
import type { RateLimitRule, RateLimiter } from "./RateLimiter.ts";
import type { ScoreService } from "./ScoreService.ts";
import type { TrashService } from "./TrashService.ts";

/** One classroom NAT may start a guest per student; this only stops scripted floods. */
export const GUEST_LIMIT: RateLimitRule = { bucket: "guest-ip", max: 30, windowMs: 60 * 60_000, message: "too many guest sessions from this address" };

export type GuestStart = { readonly account: AccountView; readonly created: boolean; readonly session: Session | null };
export type UpgradeInput = { readonly username: string; readonly password: string; readonly ip: string };
/** Sign-in that keeps a guest's progress: `merged` is null when the session was no guest's (nothing moved). */
export type MergeSignInResult = SignInResult & { readonly merged: GuestMerge | null };

/** How far along a progress record is: stages finished (solved or revealed) and the points it holds. */
export const recordStanding = (record: ProgressRecord): { finished: number; score: number } => {
  let finished = 0;
  let score = 0;
  for (const q of QUESTION_ORDER) {
    const stage = record.stages[q];
    if (stage === undefined) continue;
    if (stage.status === "solved" || stage.status === "revealed") finished += 1;
    score += stage.points;
  }
  if (record.completedAt !== null) score += record.completionBonus;
  return { finished, score };
};

/**
 * Whether the guest's record of a case replaces the account's (#227): it must be further along (more stages
 * finished, then a higher score) and never hold fewer points, so a merge can't lower a score. No record at all on
 * the account's side: the guest's is taken.
 */
export const guestRecordWins = (guest: ProgressRecord, account: ProgressRecord | null): boolean => {
  if (account === null) return true;
  const g = recordStanding(guest);
  const a = recordStanding(account);
  if (g.score < a.score) return false;
  return g.finished > a.finished || (g.finished === a.finished && g.score > a.score);
};

export class GuestService {
  private readonly repos: Repositories;
  private readonly auth: AuthService;
  private readonly limiter: RateLimiter;
  private readonly now: () => Date;
  private readonly trash: TrashService;
  private readonly scores: ScoreService;
  private readonly firstBlood: FirstBloodRepository;

  constructor(deps: {
    repos: Repositories; auth: AuthService; limiter: RateLimiter; now: () => Date;
    /** the merge (#227) soft-deletes the guest, resyncs the account's score summary and moves first bloods */
    trash: TrashService; scores: ScoreService; firstBlood: FirstBloodRepository;
  }) {
    this.repos = deps.repos;
    this.auth = deps.auth;
    this.limiter = deps.limiter;
    this.now = deps.now;
    this.trash = deps.trash;
    this.scores = deps.scores;
    this.firstBlood = deps.firstBlood;
  }

  /**
   * Creates a guest and its session, unless the cookie already holds a live session: then that account is
   * returned (a double click or a second tab never makes a second guest). `session` is the cookie to set:
   * the new session, a renewed one, or null to leave the cookie alone.
   */
  async start(token: string | null, ip: string): Promise<GuestStart> {
    const existing = await this.currentSession(token);
    if (existing !== null) return { account: existing.view, created: false, session: existing.renewed };

    await this.limiter.assertAllowed(GUEST_LIMIT, ip);
    const nowIso = this.now().toISOString();
    const id = generateAccountId();
    const username = `${GUEST_USERNAME_PREFIX}${id}`;
    const account: AccountRecord = {
      schemaVersion: ACCOUNT_SCHEMA_VERSION,
      id,
      username,
      usernameKey: usernameKey(username),
      passwordHash: "", // never verifies: a guest can't sign in, only keep its session or upgrade
      status: "approved",
      sessionEpoch: 0,
      createdAt: nowIso,
      decidedAt: nowIso,
      lastSeenAt: nowIso,
      lastLoginAt: nowIso,
      mustChangePassword: false,
      temporaryPasswordExpiresAt: null,
      role: "player",
      kind: "guest",
      showOnGlobalBoard: false,
      recoveryCodeHash: null,
      classLimit: null,
      hiddenFromBoards: false,
      banReason: null,
      noticesAt: null,
      noticesReadAt: null,
      termsAcceptedAt: null, // a guest never saw the sign-up form's Terms line; upgrading sets it (#336)
    };
    if (!(await this.repos.accounts.saveIfMatch(account, null))) throw new AppError(409, "id collision, retry");
    await this.limiter.hit(GUEST_LIMIT, ip);
    return { account: toAccountView(account), created: true, session: await this.issueSession(account) };
  }

  /**
   * Turns the signed-in guest into a user with the same id. The username is claimed first with a conditional
   * write (race-free, like register); the account is then saved with its etag, and the claim is released if
   * that save loses a race. Other sessions of the guest end (the epoch moves); this one is replaced.
   */
  async upgrade(token: string | null, input: UpgradeInput): Promise<SignInResult> {
    const { principal } = await this.auth.authenticate(token);
    if (principal.kind === "admin") throw new AppError(403, "the admin account can't be upgraded", { code: "admin" });
    if (principal.account.kind !== "guest") throw new AppError(409, "this account already has a username", { code: "not-guest" });
    await this.limiter.assertAllowed(REGISTER_LIMIT, input.ip);

    const key = usernameKey(input.username);
    if (isReservedUsernameKey(key)) {
      throw new AppError(409, "that username is reserved", { code: "reserved" });
    }
    const hashedKey = sha256Hex(key);
    if (await this.repos.usernames.lookup(hashedKey)) throw new AppError(409, "that username is taken", { code: "username-taken" });
    const passwordHash = await hashPassword(input.password);
    const recovery = await issueRecoveryCode(); // the new account's one-time code (#174), as on sign-up

    if (!(await this.repos.usernames.claim(hashedKey, principal.account.id))) throw new AppError(409, "that username is taken", { code: "username-taken" });
    const found = await this.repos.accounts.get(principal.account.id);
    if (!found || found.data.kind !== "guest") {
      await this.repos.usernames.release(hashedKey);
      throw new AppError(409, "this account already has a username", { code: "not-guest" });
    }
    const nowIso = this.now().toISOString();
    const account: AccountRecord = {
      ...found.data,
      username: input.username.trim(),
      usernameKey: key,
      passwordHash,
      recoveryCodeHash: recovery.hash,
      kind: "user",
      sessionEpoch: found.data.sessionEpoch + 1,
      lastSeenAt: nowIso,
      lastLoginAt: nowIso,
      termsAcceptedAt: nowIso, // the save form is the sign-up form, with its Terms line (#336)
    };
    if (!(await this.repos.accounts.saveIfMatch(account, found.etag))) {
      await this.repos.usernames.release(hashedKey);
      throw new AppError(409, "concurrent update, please retry");
    }
    await this.limiter.hit(REGISTER_LIMIT, input.ip);
    if (token !== null && isWellFormedSessionToken(token)) await this.repos.sessions.delete(sha256Hex(token));
    return { account: toAccountView(account), session: await this.issueSession(account), recoveryCode: recovery.code };
  }

  /**
   * POST /api/auth/login with `mergeGuest` (#227). The credentials are checked first (a wrong password moves
   * nothing); then, only when the cookie was a guest's session, the guest's progress moves to the account and the
   * guest's session ends. Any other session (signed out, a user, the admin) signs in as usual: `merged` is null.
   */
  async signInKeepingProgress(token: string | null, input: CredentialsInput): Promise<MergeSignInResult> {
    const current = await this.currentSession(token);
    const guestId = current !== null && current.view.kind === "guest" ? current.view.id : null;
    const result = await this.auth.login(input);
    if (guestId === null || result.account.role === "admin" || result.account.kind === "guest") return { ...result, merged: null };
    const merged = await this.mergeInto(guestId, result.account.id);
    if (token !== null && isWellFormedSessionToken(token)) await this.repos.sessions.delete(sha256Hex(token));
    return { ...result, merged };
  }

  /**
   * Moves a guest's progress to a full account, then soft-deletes the guest (#227). Per case the guest's record
   * replaces the account's only when `guestRecordWins`; a replaced record goes to the trash first. A first blood
   * moves with the guest's record that earned it, only while the guest still holds it. The account's other cases
   * are never touched. The guest goes to the trash with all its progress before anything is deleted, the same
   * order as an admin delete, and the account's score summary is rebuilt for every case that changed (the global
   * and class boards read from there and from progress).
   */
  async mergeInto(guestId: string, accountId: string): Promise<GuestMerge> {
    if (guestId === accountId) throw new AppError(409, "an account can't merge into itself", { code: "not-guest" });
    const guest = await this.repos.accounts.get(guestId);
    if (!guest || guest.data.kind !== "guest") throw new AppError(409, "only a guest's progress can be merged", { code: "not-guest" });
    const target = await this.repos.accounts.get(accountId);
    if (!target || target.data.kind !== "user") throw new AppError(409, "the progress can only move to a full account", { code: "not-user" });

    const records = await this.repos.progress.listForAccounts(new Set([guestId]));
    const plan: Array<{ record: ProgressRecord; etag: string | null; displaced: ProgressRecord | null }> = [];
    for (const record of records) {
      const theirs = await this.repos.progress.get(record.caseId, accountId);
      if (guestRecordWins(record, theirs?.data ?? null)) plan.push({ record, etag: theirs?.etag ?? null, displaced: theirs?.data ?? null });
    }

    // Trash first: if this write fails, nothing has moved or been deleted yet.
    const eventRuns = await this.repos.eventProgress.listMatching({ accountId: guestId });
    const memberships = await this.repos.classes.membershipsOf(guestId);
    await this.trash.put({ kind: "account", label: `guest ${guest.data.username} merged into ${target.data.username}`, account: guest.data, progress: records, firstBlood: {}, memberships, eventRuns });
    const displaced = plan.flatMap((p) => (p.displaced === null ? [] : [p.displaced]));
    if (displaced.length > 0) {
      await this.trash.put({ kind: "progress", label: `progress of ${target.data.username} replaced by a guest merge`, account: null, progress: displaced, firstBlood: {} });
    }

    const moved: string[] = [];
    for (const { record, etag } of plan) {
      // A conditional write: if the account played this case meanwhile, its newer record stays.
      if (!(await this.repos.progress.saveIfMatch({ ...record, accountId }, etag))) continue;
      moved.push(record.caseId);
      for (const q of QUESTION_ORDER) {
        if ((record.stages[q]?.breakdown?.firstBlood ?? 0) > 0) await this.firstBlood.transfer({ caseId: record.caseId, questionId: q, from: guestId, to: accountId });
      }
    }

    await this.repos.eventProgress.deleteEntries(eventRuns);
    await this.repos.progress.deleteMany({ accountId: guestId });
    await this.repos.classes.removeAccount(guestId);
    await this.scores.remove(guestId);
    await this.repos.accounts.delete(guestId); // its sessions die with it (authenticate() rejects them)
    for (const caseId of moved) await this.scores.syncCase(accountId, caseId);
    return { cases: moved.length };
  }

  /** The live session behind the cookie, or null when there is none (missing, expired, revoked). */
  private async currentSession(token: string | null): Promise<{ view: AccountView; renewed: Session | null } | null> {
    if (token === null) return null;
    try {
      const { view, renewed } = await this.auth.authenticate(token);
      return { view, renewed };
    } catch (error: unknown) {
      if (error instanceof AppError && error.status === 401) return null;
      throw error;
    }
  }

  /** A player session, stored like AuthService's: only sha256(token) is kept. */
  private async issueSession(account: AccountRecord): Promise<Session> {
    const token = generateSessionToken();
    const now = this.now();
    const record: SessionRecord = {
      role: "player",
      accountId: account.id,
      epoch: account.sessionEpoch,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString(),
    };
    await this.repos.sessions.save(sha256Hex(token), record);
    return { token, maxAgeSeconds: SESSION_TTL_SECONDS };
  }
}
