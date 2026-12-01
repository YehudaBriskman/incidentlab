// `notice:<accountId>:<isoTs>:<rand>` (#233): a small per-account inbox of in-app notices (a class join decided, a
// case review, an author-access request, a reset approved). Additive: a new prefix that only NoticeService reads.
// The key carries the time, so expiry and the cap need a listing and no reads; the account's `noticesAt` lets the
// session call skip even that listing when there is nothing to show.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { NoticeKindSchema } from "../../shared/contract.ts";
import type { KvStore } from "./KvStore.ts";
import { mapWithConcurrency } from "./KvStore.ts";

const PREFIX = "notice:";

export const NoticeRecordSchema = z.object({
  schemaVersion: z.number().int().min(1).default(1),
  accountId: z.string(),
  kind: NoticeKindSchema,
  createdAt: z.string(),
  classId: z.string().nullable().default(null),
  className: z.string().nullable().default(null),
  caseId: z.string().nullable().default(null),
  caseTitle: z.string().nullable().default(null),
  note: z.string().nullable().default(null),
});
export type NoticeRecord = z.infer<typeof NoticeRecordSchema>;

/** One stored notice and its key (the key's time is the write time; `id` is the part after the account id). */
export type StoredNotice = { readonly key: string; readonly id: string; readonly at: string; readonly record: NoticeRecord };

/** `<isoTs>:<rand>` -> the ISO time (ISO times contain colons, so the random part is after the last one). */
export const noticeKeyTime = (key: string): string | null => {
  if (!key.startsWith(PREFIX)) return null;
  const rest = key.slice(PREFIX.length);
  const first = rest.indexOf(":");
  const last = rest.lastIndexOf(":");
  if (first < 0 || last <= first) return null;
  const at = rest.slice(first + 1, last);
  return Number.isNaN(Date.parse(at)) ? null : at;
};

export class NoticeRepository {
  private readonly kv: KvStore;
  constructor(kv: KvStore) {
    this.kv = kv;
  }
  private prefixOf(accountId: string): string {
    return `${PREFIX}${accountId}:`;
  }
  async append(record: NoticeRecord): Promise<string> {
    const key = `${this.prefixOf(record.accountId)}${record.createdAt}:${randomBytes(4).toString("hex")}`;
    await this.kv.set(key, record);
    return key;
  }
  /** This account's notice keys, newest first (keys sort by their ISO time). */
  async keysOf(accountId: string): Promise<string[]> {
    return (await this.kv.listKeys(this.prefixOf(accountId))).sort().reverse();
  }
  async read(keys: readonly string[]): Promise<StoredNotice[]> {
    const rows = await mapWithConcurrency(keys, async (key): Promise<StoredNotice | null> => {
      const parsed = NoticeRecordSchema.safeParse((await this.kv.get(key))?.data);
      const at = noticeKeyTime(key);
      if (!parsed.success || at === null) return null;
      const id = key.slice(this.prefixOf(parsed.data.accountId).length);
      return { key, id, at, record: parsed.data };
    });
    return rows.filter((r): r is StoredNotice => r !== null);
  }
  async delete(key: string): Promise<void> {
    if (key.startsWith(PREFIX)) await this.kv.delete(key);
  }
  /** Every notice key of every account (the weekly hygiene sweep drops the expired ones). */
  async allKeys(): Promise<string[]> {
    return this.kv.listKeys(PREFIX);
  }
}
