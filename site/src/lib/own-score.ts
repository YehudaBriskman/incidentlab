// The player's own fresh score on the boards (#245). The global and class boards are CDN-cached and solves don't
// purge them, so for up to about half a minute after a solve the solver's own row can still show the old score.
// This tab already knows what the solve earned (the progress the write answered with), so it notes each newly
// solved stage as a gain, and the board view adds the gains its answer can't have seen yet (the board was
// generated before the solve) to the player's own row, marked "updating…". The next answer generated after the
// solve is the truth again, and the gain stops counting. Nothing here calls the server.
import { z } from "zod";
import { usernameKey, type LeaderboardResponse, type ProgressView } from "../../shared/contract.ts";

type LeaderboardEntry = LeaderboardResponse["entries"][number];

/** Points one write earned on one case: a solved stage, or the completion bonus. */
export const OwnGainSchema = z.object({
  accountId: z.string(),
  caseId: z.string(),
  /** the class whose event run earned it (counts on that class's board only), or null for the player's own run */
  classId: z.string().nullable(),
  /** when it was earned (the server's time, from the progress) */
  at: z.string(),
  points: z.number().int(),
  /** the site-wide first-blood bonus inside `points` (0 when this was not the site's first solve) */
  firstBlood: z.number().int().min(0),
  stages: z.number().int().min(0),
  completed: z.number().int().min(0),
});
export type OwnGain = z.infer<typeof OwnGainSchema>;

/** What a board answer says about its scope (a leaderboard or a class board response). */
export type BoardScope = {
  readonly caseId: string | null;
  readonly frozen: boolean;
  readonly generatedAt: string;
  readonly entries: readonly LeaderboardEntry[];
  /** class boards only */
  readonly classId?: string;
  readonly caseIds?: readonly string[];
  readonly event?: { readonly startsAt: string | null; readonly endsAt: string | null };
};

/** The gains between two views of one run: newly solved stages, and the completion. */
export function gainsBetween(prev: ProgressView, next: ProgressView): OwnGain[] {
  if (prev.accountId !== next.accountId || prev.caseId !== next.caseId || (prev.run?.classId ?? null) !== (next.run?.classId ?? null)) return [];
  const base = { accountId: next.accountId, caseId: next.caseId, classId: next.run?.classId ?? null };
  const gains: OwnGain[] = [];
  const before = new Map(Object.entries(prev.stages));
  for (const [id, stage] of Object.entries(next.stages)) {
    if (stage.status !== "solved" || before.get(id)?.status === "solved" || stage.finishedAt === null) continue;
    gains.push({ ...base, at: stage.finishedAt, points: stage.points, firstBlood: Math.max(0, stage.breakdown?.firstBlood ?? 0), stages: 1, completed: 0 });
  }
  if (next.completedAt !== null && prev.completedAt === null) {
    gains.push({ ...base, at: next.completedAt, points: next.completionBonus, firstBlood: 0, stages: 0, completed: 1 });
  }
  return gains;
}

/** Whether a gain counts on this board, and is newer than the board's answer. */
function counts(gain: OwnGain, board: BoardScope): boolean {
  if (Date.parse(gain.at) <= Date.parse(board.generatedAt)) return false; // the board already saw it
  if (board.frozen) return false; // frozen standings don't move
  if (board.caseId !== null && board.caseId !== gain.caseId) return false;
  if (board.classId === undefined) return gain.classId === null; // event-run points count on their class's board only
  if (gain.classId !== null && gain.classId !== board.classId) return false;
  const assigned = board.caseIds ?? [];
  if (assigned.length > 0 && !assigned.includes(gain.caseId)) return false;
  const startsAt = board.event?.startsAt ?? null;
  const endsAt = board.event?.endsAt ?? null;
  if (startsAt !== null && endsAt !== null) {
    const t = Date.parse(gain.at);
    if (t < Date.parse(startsAt) || t >= Date.parse(endsAt)) return false;
  }
  return true;
}

/** Ranks like the server: by score, ties share a rank. */
const reRank = (rows: readonly LeaderboardEntry[]): LeaderboardEntry[] => {
  const scores = rows.map((r) => r.score);
  return rows.map((r) => ({ ...r, rank: scores.indexOf(r.score) + 1 }));
};

/**
 * The board's entries with the player's own unseen gains added to their row (a new row when they had none), moved
 * to its place by score and re-ranked. `updating` says the row includes gains the board hasn't seen yet.
 */
export function withOwnGains(board: BoardScope, me: { readonly accountId: string; readonly username: string }, gains: readonly OwnGain[]): { entries: LeaderboardEntry[]; updating: boolean } {
  const mine = gains.filter((g) => g.accountId === me.accountId && counts(g, board));
  if (mine.length === 0) return { entries: [...board.entries], updating: false };
  const key = usernameKey(me.username);
  const others = board.entries.filter((e) => usernameKey(e.username) !== key);
  const current = board.entries.find((e) => usernameKey(e.username) === key);
  let row: LeaderboardEntry = current ?? { rank: 0, username: me.username, score: 0, stagesSolved: 0, casesCompleted: 0, firstBloods: 0, lastSolveAt: null };
  for (const g of mine) {
    // A class board swaps the site's first-blood bonus for the class's own. The site's first solver is surely the
    // class's first too (the same bonus), so the points stand; a class-only first blood shows once the board has it.
    row = {
      ...row,
      score: row.score + g.points,
      stagesSolved: row.stagesSolved + g.stages,
      casesCompleted: row.casesCompleted + g.completed,
      firstBloods: row.firstBloods + (g.firstBlood > 0 ? 1 : 0),
      lastSolveAt: row.lastSolveAt === null || g.at > row.lastSolveAt ? g.at : row.lastSolveAt,
    };
  }
  // Below every row with more points, and below the ties (they got there first): the server's order.
  const at = others.findIndex((e) => e.score < row.score);
  const placed = at < 0 ? [...others, row] : [...others.slice(0, at), row, ...others.slice(at)];
  return { entries: reRank(placed), updating: true };
}

/* ---------- this tab's record of gains (sessionStorage, so a reload within the window keeps it) ---------- */

const STORE_KEY = "il.ownGains";
/** A board answer is at most about 30 s behind; after this a gain is surely on every board. */
const KEEP_MS = 3 * 60_000;

const baselines = new Map<string, ProgressView>();
const runKey = (p: ProgressView): string => `${p.accountId}|${p.caseId}|${p.run?.classId ?? ""}`;

function readGains(now: number): OwnGain[] {
  try {
    const raw = sessionStorage.getItem(STORE_KEY);
    if (raw === null) return [];
    const parsed = z.array(OwnGainSchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.filter((g) => now - Date.parse(g.at) < KEEP_MS) : [];
  } catch {
    return [];
  }
}

function writeGains(gains: readonly OwnGain[]): void {
  try {
    if (gains.length === 0) sessionStorage.removeItem(STORE_KEY);
    else sessionStorage.setItem(STORE_KEY, JSON.stringify(gains));
  } catch {
    /* storage blocked: the boards show the server's numbers */
  }
}

/** Every progress this tab sees (a read or a write's answer): a newly solved stage since the last one is a gain. */
export function noteProgress(next: ProgressView): void {
  const prev = baselines.get(runKey(next));
  baselines.set(runKey(next), next);
  if (prev === undefined) return;
  const added = gainsBetween(prev, next);
  if (added.length > 0) writeGains([...readGains(Date.now()), ...added]);
}

/** My gains a board may not have seen yet. */
export function ownGains(accountId: string): OwnGain[] {
  return readGains(Date.now()).filter((g) => g.accountId === accountId);
}

/** Signed out or someone else: forget the gains. */
export function forgetOwnGains(): void {
  baselines.clear();
  writeGains([]);
}
