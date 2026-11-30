// Small singleton records and append-only logs: settings, live event, first-blood claims, audit log.
//   config:settings                   Settings
//   config:event                      LiveEvent
//   firstblood:<caseId>:<questionId>  { accountId, at }   (claimed with onlyIfNew)
//   audit:<isoTimestamp>:<random>     AuditEntry
//   config:usage                      CachedUsageRecord (#235: the Netlify usage answer, kept for an hour)
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AuditEntrySchema, EventSchema, SettingsSchema } from "../../shared/contract.ts";
import type { AuditEntry, LiveEvent, QuestionId, Settings } from "../../shared/contract.ts";
import { mapWithConcurrency } from "./KvStore.ts";
import type { KvStore } from "./KvStore.ts";

export const DEFAULT_SETTINGS: Settings = { inviteCode: null };
export const DEFAULT_EVENT: LiveEvent = { name: "", startsAt: null, endsAt: null, freezeAt: null, enforceWindow: false, announcement: null };

const parse = <T>(schema: z.ZodType<T>, raw: unknown): T | null => {
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

export class SettingsRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  async get(): Promise<Settings> {
    return parse(SettingsSchema, (await this.kv.get("config:settings"))?.data) ?? DEFAULT_SETTINGS;
  }
  async save(settings: Settings): Promise<void> {
    await this.kv.set("config:settings", settings);
  }
}

export class EventRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  async get(): Promise<LiveEvent> {
    return parse(EventSchema, (await this.kv.get("config:event"))?.data) ?? DEFAULT_EVENT;
  }
  async save(event: LiveEvent): Promise<void> {
    await this.kv.set("config:event", event);
  }
}

const FirstBloodSchema = z.object({ accountId: z.string(), at: z.string() });

export class FirstBloodRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  /**
   * True when this account is the first to claim the stage (race-free: conditional create).
   * Idempotent per account, so a retried request by the winner still gets true.
   */
  async claim(input: { caseId: string; questionId: QuestionId; accountId: string; at: string }): Promise<boolean> {
    const key = `firstblood:${input.caseId}:${input.questionId}`;
    if (await this.kv.setIfMatch(key, { accountId: input.accountId, at: input.at }, null)) return true;
    return parse(FirstBloodSchema, (await this.kv.get(key))?.data)?.accountId === input.accountId;
  }
  /**
   * Hands a stage's first blood from one account to another (a guest merge, #227), only while `from` still holds
   * it: a conditional write on the key's etag, so a concurrent change is never overwritten. True when moved.
   */
  async transfer(input: { caseId: string; questionId: QuestionId; from: string; to: string }): Promise<boolean> {
    const key = `firstblood:${input.caseId}:${input.questionId}`;
    const found = await this.kv.get(key);
    const held = parse(FirstBloodSchema, found?.data);
    if (!found || held === null || held.accountId !== input.from) return false;
    return this.kv.setIfMatch(key, { accountId: input.to, at: held.at }, found.etag);
  }
  async clear(caseId?: string): Promise<void> {
    const keys = await this.kv.listKeys(caseId === undefined ? "firstblood:" : `firstblood:${caseId}:`);
    await mapWithConcurrency(keys, (key) => this.kv.delete(key));
  }
}

const MAX_AUDIT_READ = 500;

export class AuditRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  async append(entry: AuditEntry): Promise<void> {
    await this.kv.set(`audit:${entry.at}:${randomBytes(4).toString("hex")}`, entry);
  }
  /** Every audit key, oldest first (`audit:<isoTimestamp>:<random>`). */
  async listKeys(): Promise<string[]> {
    return (await this.kv.listKeys("audit:")).sort();
  }
  async delete(key: string): Promise<void> {
    if (key.startsWith("audit:")) await this.kv.delete(key);
  }
  /** Newest first. Keys sort by ISO timestamp, so the tail of the listing is the newest. */
  async latest(limit: number): Promise<AuditEntry[]> {
    return (await this.page(limit, null)).entries;
  }
  /**
   * One page, newest first, of the entries older than `before` (a key without its `audit:` prefix; null = from the
   * newest). `nextCursor` is the last key of the page, while older entries remain (#241). One key listing, then
   * one read per entry on the page.
   */
  async page(limit: number, before: string | null): Promise<{ entries: AuditEntry[]; nextCursor: string | null }> {
    const all = (await this.kv.listKeys("audit:")).sort();
    const end = before === null ? all.length : lowerBound(all, `audit:${before}`);
    const start = Math.max(0, end - Math.min(limit, MAX_AUDIT_READ));
    const keys = all.slice(start, end).reverse();
    const rows = await mapWithConcurrency(keys, async (key) => parse(AuditEntrySchema, (await this.kv.get(key))?.data));
    const last = keys[keys.length - 1];
    return {
      entries: rows.filter((r): r is AuditEntry => r !== null),
      nextCursor: start > 0 && last !== undefined ? last.slice("audit:".length) : null,
    };
  }
}

/** The index of the first key that is not below `key` in a sorted list (binary search). */
function lowerBound(sorted: readonly string[], key: string): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((sorted[mid] ?? "") < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The last Netlify usage answer (#235), so the owner overview asks the Netlify API at most once an hour. */
export const CachedUsageRecordSchema = z.object({
  fetchedAt: z.string(),
  status: z.enum(["ok", "not-reported", "error"]),
  functionCalls: z.number().int().min(0).nullable(),
  limit: z.number().int().min(0),
  bandwidthBytes: z.number().int().min(0).nullable(),
  bandwidthLimitBytes: z.number().int().min(0).nullable(),
  periodStart: z.string().nullable(),
  periodEnd: z.string().nullable(),
  error: z.string().nullable(),
});
export type CachedUsageRecord = z.infer<typeof CachedUsageRecordSchema>;

export class UsageCacheRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  async get(): Promise<CachedUsageRecord | null> {
    return parse(CachedUsageRecordSchema, (await this.kv.get("config:usage"))?.data);
  }
  async save(record: CachedUsageRecord): Promise<void> {
    await this.kv.set("config:usage", record);
  }
}
