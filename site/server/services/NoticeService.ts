// In-app notices (#233): a small per-account inbox that tells a player or an author what someone decided for them
// (a class join, a case review, an author-access request, a teacher-vouched reset).
//
// Cost (docs/DATA.md): writing a notice is one record, one account write (`noticesAt`) and one key listing to keep
// the cap. Reading rides on GET /api/session, which the browser makes once per page load anyway: no request of its
// own and no polling. An account whose `noticesAt` is empty or older than NOTICE_TTL_DAYS costs no storage operation
// at all; otherwise one key listing plus one read per live notice (at most NOTICE_CAP). "Mark all read" is one
// account write (`noticesReadAt`), not a write per notice.
//
// Notifying is best effort: the decision it reports has already been saved, so a failed notice never fails it.
import { EMPTY_NOTICES, NOTICE_CAP, NOTICE_TTL_DAYS } from "../../shared/contract.ts";
import type { Notice, NoticeKind, Notices } from "../../shared/contract.ts";
import type { AccountRecord } from "../domain/types.ts";
import { noticeKeyTime } from "../repositories/notice-repository.ts";
import type { StoredNotice } from "../repositories/notice-repository.ts";
import type { Repositories } from "../repositories/repositories.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_WRITE_RETRIES = 3;

/** What a notice says besides its kind; every field is optional and plain text (the browser uses textContent). */
export type NoticeInput = {
  readonly kind: NoticeKind;
  readonly classId?: string | null;
  readonly className?: string | null;
  readonly caseId?: string | null;
  readonly caseTitle?: string | null;
  readonly note?: string | null;
};

/** What services that create notices depend on (tests may pass a spy). */
export type Notifier = { notify(accountId: string, input: NoticeInput): Promise<void> };

export class NoticeService implements Notifier {
  private readonly repos: Pick<Repositories, "accounts" | "notices">;
  private readonly now: () => Date;

  constructor(deps: { repos: Pick<Repositories, "accounts" | "notices">; now: () => Date }) {
    this.repos = deps.repos;
    this.now = deps.now;
  }

  private cutoffIso(): string {
    return new Date(this.now().getTime() - NOTICE_TTL_DAYS * DAY_MS).toISOString();
  }

  /** Read, change, conditional write (retried): the account record is shared with sign-in and the owner's tools. */
  private async updateAccount(accountId: string, change: (a: AccountRecord) => AccountRecord): Promise<AccountRecord | null> {
    for (let attempt = 0; attempt < MAX_WRITE_RETRIES; attempt++) {
      const found = await this.repos.accounts.get(accountId);
      if (!found) return null;
      const next = change(found.data);
      if (await this.repos.accounts.saveIfMatch(next, found.etag)) return next;
    }
    return null;
  }

  /** Adds a notice to a full account's inbox (guests and unknown ids get none). Never throws. */
  async notify(accountId: string, input: NoticeInput): Promise<void> {
    try {
      const found = await this.repos.accounts.get(accountId);
      if (!found || found.data.kind !== "user") return;
      const createdAt = this.now().toISOString();
      await this.repos.notices.append({
        schemaVersion: 1,
        accountId,
        kind: input.kind,
        createdAt,
        classId: input.classId ?? null,
        className: input.className ?? null,
        caseId: input.caseId ?? null,
        caseTitle: input.caseTitle ?? null,
        note: input.note ?? null,
      });
      await this.updateAccount(accountId, (a) => ({ ...a, noticesAt: a.noticesAt !== null && a.noticesAt > createdAt ? a.noticesAt : createdAt }));
      await this.prune(accountId);
    } catch {
      /* best effort: the decision itself is saved; the player just isn't told in-app */
    }
  }

  /** Keeps the newest NOTICE_CAP live notices of the account; older and expired ones go (one listing, no reads). */
  private async prune(accountId: string): Promise<void> {
    const cutoff = this.cutoffIso();
    const keys = await this.repos.notices.keysOf(accountId);
    const drop = keys.filter((key, i) => i >= NOTICE_CAP || (noticeKeyTime(key) ?? "") <= cutoff);
    for (const key of drop) await this.repos.notices.delete(key);
  }

  /** The inbox for the session call: newest first, at most NOTICE_CAP, none older than NOTICE_TTL_DAYS. */
  async forAccount(account: AccountRecord): Promise<Notices> {
    const cutoff = this.cutoffIso();
    if (account.kind !== "user" || account.noticesAt === null || account.noticesAt <= cutoff) return EMPTY_NOTICES;
    const keys = (await this.repos.notices.keysOf(account.id)).filter((key) => (noticeKeyTime(key) ?? "") > cutoff).slice(0, NOTICE_CAP);
    const stored = await this.repos.notices.read(keys);
    const items = stored.map((n) => toNotice(n, account.noticesReadAt));
    return { unread: items.filter((n) => !n.read).length, items };
  }

  /** "Mark all read": one account write; returns the inbox as it now reads. */
  async markAllRead(accountId: string): Promise<Notices> {
    const at = this.now().toISOString();
    const updated = await this.updateAccount(accountId, (a) => ({ ...a, noticesReadAt: at }));
    return updated === null ? EMPTY_NOTICES : this.forAccount(updated);
  }
}

const toNotice = (n: StoredNotice, readAt: string | null): Notice => ({
  id: n.id,
  kind: n.record.kind,
  createdAt: n.record.createdAt,
  read: readAt !== null && n.record.createdAt <= readAt,
  classId: n.record.classId,
  className: n.record.className,
  caseId: n.record.caseId,
  caseTitle: n.record.caseTitle,
  note: n.record.note,
});
