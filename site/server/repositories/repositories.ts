// Typed repositories over the KvStore. Key layout (one Blobs store, "incidentlab-v2"):
//   account:<accountId>                 AccountRecord
//   username:<sha256(usernameKey)>      { accountId }       (unique index, written onlyIfNew)
//   session:<sha256(token)>             SessionRecord
//   progress:<caseId>:<accountId>       ProgressRecord
//   config:schedule                     Schedule
//   ratelimit:<bucket>:<sha256(subject)> number[]
//   score:<accountId>                   ScoreRecord        (board-repositories.ts, #175)
//   globalboard:<accountId>             { accountId, since } (only while opted in to the public board)
//   class:, classcode:, classmember:, memberof:   classes (class-repository.ts, #179)
//   resetrequest:<accountId>            ResetRequestRecord (reset-request-repository.ts, #254)
//   eventprogress:<classId>:<eventKey>:<caseId>:<accountId>   ProgressRecord of a class event run (#253,
//                                       domain/event-run.ts)
import { z } from "zod";
import { ScheduleSchema } from "../../shared/contract.ts";
import type { Schedule } from "../../shared/contract.ts";
import { AccountRecordSchema, ProgressRecordSchema, SessionRecordSchema } from "../domain/types.ts";
import type { AccountRecord, ProgressRecord, SessionRecord } from "../domain/types.ts";
import { GlobalBoardRepository, ScoreRepository } from "./board-repositories.ts";
import { ClassRepository } from "./class-repository.ts";
import { ResetRequestRepository } from "./reset-request-repository.ts";
import { NoticeRepository } from "./notice-repository.ts";
import { mapWithConcurrency } from "./KvStore.ts";
import type { KvStore, Versioned } from "./KvStore.ts";

const parseVersioned = <T>(entry: Versioned<unknown> | null, schema: z.ZodType<T>): Versioned<T> | null => {
  if (!entry) return null;
  const parsed = schema.safeParse(entry.data);
  return parsed.success ? { data: parsed.data, etag: entry.etag } : null;
};

export class AccountRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  async get(accountId: string): Promise<Versioned<AccountRecord> | null> {
    return parseVersioned(await this.kv.get(`account:${accountId}`), AccountRecordSchema);
  }
  saveIfMatch(account: AccountRecord, etag: string | null): Promise<boolean> {
    return this.kv.setIfMatch(`account:${account.id}`, account, etag);
  }
  async delete(accountId: string): Promise<void> {
    await this.kv.delete(`account:${accountId}`);
  }
  async list(): Promise<AccountRecord[]> {
    const keys = await this.kv.listKeys("account:");
    const rows = await mapWithConcurrency(keys, async (key) => parseVersioned(await this.kv.get(key), AccountRecordSchema)?.data ?? null);
    return rows.filter((r): r is AccountRecord => r !== null);
  }
}

const UsernameIndexSchema = z.object({ accountId: z.string() });

export class UsernameIndexRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  async lookup(hashedKey: string): Promise<string | null> {
    return parseVersioned(await this.kv.get(`username:${hashedKey}`), UsernameIndexSchema)?.data.accountId ?? null;
  }
  /** Atomically claims a username. False when it is already taken. */
  claim(hashedKey: string, accountId: string): Promise<boolean> {
    return this.kv.setIfMatch(`username:${hashedKey}`, { accountId }, null);
  }
  async release(hashedKey: string): Promise<void> {
    await this.kv.delete(`username:${hashedKey}`);
  }
}

export class SessionRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  async get(tokenHash: string): Promise<SessionRecord | null> {
    return parseVersioned(await this.kv.get(`session:${tokenHash}`), SessionRecordSchema)?.data ?? null;
  }
  async save(tokenHash: string, session: SessionRecord): Promise<void> {
    await this.kv.set(`session:${tokenHash}`, session);
  }
  async delete(tokenHash: string): Promise<void> {
    await this.kv.delete(`session:${tokenHash}`);
  }
  /** Every stored session's token hash (the hygiene sweep reads them to find expired ones). */
  async listHashes(): Promise<string[]> {
    return (await this.kv.listKeys("session:")).map((key) => key.slice("session:".length));
  }
}

/** What gameplay needs of a progress store: the player's own run or one event run (#253). */
export interface ProgressStore {
  get(caseId: string, accountId: string): Promise<Versioned<ProgressRecord> | null>;
  saveIfMatch(record: ProgressRecord, etag: string | null): Promise<boolean>;
}

export class ProgressRepository implements ProgressStore {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  private key(caseId: string, accountId: string): string {
    return `progress:${caseId}:${accountId}`;
  }
  async get(caseId: string, accountId: string): Promise<Versioned<ProgressRecord> | null> {
    return parseVersioned(await this.kv.get(this.key(caseId, accountId)), ProgressRecordSchema);
  }
  saveIfMatch(record: ProgressRecord, etag: string | null): Promise<boolean> {
    return this.kv.setIfMatch(this.key(record.caseId, record.accountId), record, etag);
  }
  async delete(caseId: string, accountId: string): Promise<void> {
    await this.kv.delete(this.key(caseId, accountId));
  }
  private async listKeys(caseId?: string): Promise<string[]> {
    return this.kv.listKeys(caseId === undefined ? "progress:" : `progress:${caseId}:`);
  }
  /** True when any player has a progress record on the case (the answer-drift guard). */
  async hasAny(caseId: string): Promise<boolean> {
    return (await this.listKeys(caseId)).length > 0;
  }
  async list(caseId?: string): Promise<ProgressRecord[]> {
    const keys = await this.listKeys(caseId);
    const rows = await mapWithConcurrency(keys, async (key) => parseVersioned(await this.kv.get(key), ProgressRecordSchema)?.data ?? null);
    return rows.filter((r): r is ProgressRecord => r !== null);
  }
  /** Every progress record of these accounts (one key listing, then reads only for the matching keys). */
  async listForAccounts(accountIds: ReadonlySet<string>): Promise<ProgressRecord[]> {
    const keys = (await this.listKeys()).filter((k) => accountIds.has(k.slice(k.lastIndexOf(":") + 1)));
    const rows = await mapWithConcurrency(keys, async (key) => parseVersioned(await this.kv.get(key), ProgressRecordSchema)?.data ?? null);
    return rows.filter((r): r is ProgressRecord => r !== null);
  }
  async deleteMany(filter: { caseId?: string; accountId?: string }): Promise<void> {
    const keys = (await this.listKeys(filter.caseId)).filter((k) => filter.accountId === undefined || k.endsWith(`:${filter.accountId}`));
    await mapWithConcurrency(keys, (key) => this.kv.delete(key));
  }
}

/**
 * Event-run records (#253): `eventprogress:<classId>:<eventKey>:<caseId>:<accountId>`, the same shape as
 * `progress:`. Additive: a new prefix, written only by event runs; nothing else reads or writes it.
 */
/** One event-run record with the event occurrence it belongs to (#268). */
export type EventRunEntry = { readonly classId: string; readonly eventKey: string; readonly record: ProgressRecord };

export class EventProgressRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  private prefix(classId: string, eventKey: string): string {
    return `eventprogress:${classId}:${eventKey}:`;
  }
  /** The store of one event occurrence, for GameService. */
  forEvent(classId: string, eventKey: string): ProgressStore {
    const key = (caseId: string, accountId: string): string => `${this.prefix(classId, eventKey)}${caseId}:${accountId}`;
    return {
      get: async (caseId, accountId) => parseVersioned(await this.kv.get(key(caseId, accountId)), ProgressRecordSchema),
      saveIfMatch: (record, etag) => this.kv.setIfMatch(key(record.caseId, record.accountId), record, etag),
    };
  }
  /**
   * Every event-run record matching a case and/or an account (#268), with the event it belongs to: for account
   * deletes, progress resets and the hygiene sweep. One listing of the prefix, then reads only for matching keys.
   */
  async listMatching(filter: { caseId?: string; accountId?: string }): Promise<EventRunEntry[]> {
    const keys = (await this.kv.listKeys("eventprogress:")).flatMap((key) => {
      const [, classId, eventKey, caseId, accountId] = key.split(":");
      if (classId === undefined || eventKey === undefined || caseId === undefined || accountId === undefined) return [];
      if (filter.caseId !== undefined && caseId !== filter.caseId) return [];
      if (filter.accountId !== undefined && accountId !== filter.accountId) return [];
      return [{ key, classId, eventKey }];
    });
    const rows = await mapWithConcurrency(keys, async ({ key, classId, eventKey }): Promise<EventRunEntry | null> => {
      const record = parseVersioned(await this.kv.get(key), ProgressRecordSchema)?.data;
      return record === undefined ? null : { classId, eventKey, record };
    });
    return rows.filter((r): r is EventRunEntry => r !== null);
  }
  /** Deletes these records (after they went to the trash). */
  async deleteEntries(entries: readonly EventRunEntry[]): Promise<void> {
    await mapWithConcurrency(entries, (e) => this.kv.delete(`${this.prefix(e.classId, e.eventKey)}${e.record.caseId}:${e.record.accountId}`));
  }
  /** Puts a trashed record back unless a newer one exists; true when restored. */
  restoreEntry(entry: EventRunEntry): Promise<boolean> {
    return this.forEvent(entry.classId, entry.eventKey).saveIfMatch(entry.record, null);
  }
  /** Every record of one event occurrence (one key listing, then one read per record). */
  async listEvent(classId: string, eventKey: string): Promise<ProgressRecord[]> {
    const keys = await this.kv.listKeys(this.prefix(classId, eventKey));
    const rows = await mapWithConcurrency(keys, async (key) => parseVersioned(await this.kv.get(key), ProgressRecordSchema)?.data ?? null);
    return rows.filter((r): r is ProgressRecord => r !== null);
  }
  /** How many event runs each case of one event occurrence has (#284): one key listing, no reads. */
  async caseCounts(classId: string, eventKey: string): Promise<Map<string, number>> {
    const prefix = this.prefix(classId, eventKey);
    const counts = new Map<string, number>();
    for (const key of await this.kv.listKeys(prefix)) {
      const caseId = key.slice(prefix.length).split(":")[0];
      if (caseId !== undefined && caseId !== "") counts.set(caseId, (counts.get(caseId) ?? 0) + 1);
    }
    return counts;
  }
}

export const DEFAULT_SCHEDULE: Schedule = { timezone: "Asia/Jerusalem", defaultCaseId: null, days: {}, lockToToday: false };

export class ScheduleRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  async get(): Promise<Schedule> {
    return parseVersioned(await this.kv.get("config:schedule"), ScheduleSchema)?.data ?? DEFAULT_SCHEDULE;
  }
  async save(schedule: Schedule): Promise<void> {
    await this.kv.set("config:schedule", schedule);
  }
}

const HitsSchema = z.array(z.number());

export class RateLimitRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  async getHits(key: string): Promise<number[]> {
    return parseVersioned(await this.kv.get(`ratelimit:${key}`), HitsSchema)?.data ?? [];
  }
  async setHits(key: string, hits: number[]): Promise<void> {
    await this.kv.set(`ratelimit:${key}`, hits);
  }
  /** Every rate-limit window key (without the prefix). */
  async listKeys(): Promise<string[]> {
    return (await this.kv.listKeys("ratelimit:")).map((key) => key.slice("ratelimit:".length));
  }
  async delete(key: string): Promise<void> {
    await this.kv.delete(`ratelimit:${key}`);
  }
}

export type Repositories = {
  readonly accounts: AccountRepository;
  readonly usernames: UsernameIndexRepository;
  readonly sessions: SessionRepository;
  readonly progress: ProgressRepository;
  readonly eventProgress: EventProgressRepository;
  readonly schedule: ScheduleRepository;
  readonly rateLimits: RateLimitRepository;
  readonly scores: ScoreRepository;
  readonly globalBoard: GlobalBoardRepository;
  readonly classes: ClassRepository;
  readonly resetRequests: ResetRequestRepository;
  readonly notices: NoticeRepository;
};

export const createRepositories = (kv: KvStore): Repositories => ({
  accounts: new AccountRepository(kv),
  usernames: new UsernameIndexRepository(kv),
  sessions: new SessionRepository(kv),
  progress: new ProgressRepository(kv),
  eventProgress: new EventProgressRepository(kv),
  schedule: new ScheduleRepository(kv),
  rateLimits: new RateLimitRepository(kv),
  scores: new ScoreRepository(kv),
  globalBoard: new GlobalBoardRepository(kv),
  classes: new ClassRepository(kv),
  resetRequests: new ResetRequestRepository(kv),
  notices: new NoticeRepository(kv),
});
