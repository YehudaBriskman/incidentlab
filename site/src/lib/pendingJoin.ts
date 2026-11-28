// A class join waiting for an account (#226): a visitor on a join link chose "Play as a guest first", and guests
// can't join classes. The code is kept in this browser and the join runs once the guest creates an account or
// signs in keeping the progress (views/guest.ts), or when the join link is opened again with an account.
// Per-viewer convenience only: blocked storage just means the player opens the link again.
import { z } from "zod";

const KEY = "il.pendingJoin";
const PendingJoinSchema = z.object({ code: z.string().min(1).max(64), name: z.string().max(200).nullable() });
export type PendingJoin = z.infer<typeof PendingJoinSchema>;

export function readPendingJoin(): PendingJoin | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === null) return null;
    const parsed = PendingJoinSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function savePendingJoin(join: PendingJoin): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(join));
  } catch {
    /* storage blocked: the join link still works when opened again */
  }
}

export function clearPendingJoin(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* nothing stored */
  }
}
