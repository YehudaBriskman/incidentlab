// When the kept copies are behind the inbox (#233, #245): a notice can report a decision about my classes (a join
// approved or declined) while the tab still holds a copy of them from before it.
import type { Notices } from "../../shared/contract";

const CLASS_KINDS: ReadonlySet<string> = new Set(["class-join-approved", "class-join-declined"]);

/**
 * True when `next` brings a class decision that `previous` (the tab's last copy of the inbox, or null when it has
 * none) did not. Without an earlier copy any unread one counts: the classes copy may be older than the decision.
 */
export function bringsClassNews(previous: Notices | null, next: Notices): boolean {
  const seen = new Set(previous?.items.map((n) => n.id));
  return next.items.some((n) => CLASS_KINDS.has(n.kind) && !seen.has(n.id) && (previous !== null || !n.read));
}
