// The case route's progress, asked for early (#244). A player who is likely signed in (lib/session.ts likelyFrame)
// gets GET /api/cases/:id/progress started by the router, beside the case's content and code, instead of after
// them and the account gate. The case page takes it (once, if still young) instead of asking again, so the call
// count stays the same. Never stored: it lives in this module until the page takes it or it ages out.
import type { ProgressView } from "../../shared/contract";
import { getProgress } from "./api";
import { runClassOf } from "./case-run";

/** Older than this, the page asks again rather than trust what the router started. */
const MAX_AGE_MS = 15_000;

type Early = { readonly caseId: string; readonly run: string | null; readonly at: number; readonly progress: Promise<ProgressView> };
let early: Early | null = null;

/** Starts the progress fetch for `caseId` unless one for it (and the same run) is already waiting. */
export function startProgress(caseId: string, now = Date.now()): void {
  const run = runClassOf(caseId);
  if (early !== null && early.caseId === caseId && early.run === run && now - early.at < MAX_AGE_MS) return;
  const progress = getProgress(caseId);
  progress.catch(() => undefined); // the page sees the error when it takes it; nobody else should
  early = { caseId, run, at: now, progress };
}

/** The early fetch for `caseId`, handed over once; null when there is none (or it is stale or for another run). */
export function takeProgress(caseId: string, now = Date.now()): Promise<ProgressView> | null {
  const e = early;
  early = null;
  if (e === null || e.caseId !== caseId || e.run !== runClassOf(caseId) || now - e.at >= MAX_AGE_MS) return null;
  return e.progress;
}
