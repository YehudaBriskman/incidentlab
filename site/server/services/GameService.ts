// Staged gameplay for one account on one case: setup -> q1..q6 -> debrief. Answers are checked and scored
// here only, and paid content (hint texts, full commands) leaves the server only once it is paid for.
//
// Event runs (#253): a context with `run` plays that class event's own record (`eventprogress:`, through
// EventProgressRepository) with the same rules, idempotency and stale guards. An event run never claims
// `firstblood:` (the class board derives its own first solver from solve times) and never syncs `score:`, so it
// stays off the global board, achievements and streaks. EventRunService decides whether a run may be played.
import { QUESTION_ORDER, SCORING, normalizeAnswer } from "../../shared/contract.ts";
import type { AdminProgress, ProgressView, QuestionId, StageProgress } from "../../shared/contract.ts";
import { AppError, PROGRESS_SCHEMA_VERSION } from "../domain/types.ts";
import type { AccountRecord, CaseSecrets, ProgressRecord, Secrets } from "../domain/types.ts";
import type { FirstBloodRepository } from "../repositories/config-repositories.ts";
import type { EventProgressRepository, ProgressStore } from "../repositories/repositories.ts";
import type { EventRun } from "../domain/event-run.ts";
import type { Versioned } from "../repositories/KvStore.ts";
import type { ScoreService } from "./ScoreService.ts";
import { parScore, scoreStage } from "./scoring.ts";

const WRONG_ANSWER_WINDOW_MS = 60_000;
const MAX_WRONG_PER_WINDOW = 5;
const MAX_WRITE_RETRIES = 3;
const LAST_SEEN_RESOLUTION_MS = 15_000;
/** The answer field's own limit (maxlength in views/case.ts); the request body cap is larger. */
const MAX_SOLVED_ANSWER_CHARS = 200;

type Mutation<T> = { result: T; changed: boolean };
export type Player = Pick<AccountRecord, "id" | "username">;
export type Lang = "en" | "he";
/** Who is playing which case, and the language for paid content in responses; `run`: an event run (#253). */
export type PlayContext = { readonly player: Player; readonly caseId: string; readonly lang: Lang; readonly run?: EventRun | null };

const backoff = (attempt: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * 10 * (attempt + 1))));

export const emptyStage = (): StageProgress => ({
  status: "locked",
  startedAt: null,
  finishedAt: null,
  hintsRevealed: 0,
  wrongAttempts: 0,
  points: 0,
  revealedAnswer: null,
  commandsRevealed: 0,
  tipRevealed: false,
  breakdown: null,
  solvedAnswer: null,
});

/** Par score (see scoring.ts). Kept under this name for callers that only need "the max". */
export const maxScoreOf = (secrets: CaseSecrets): number => parScore(secrets);

export class GameService {
  private readonly repository: ProgressStore;
  private readonly eventProgress: EventProgressRepository | null;
  private readonly firstBlood: FirstBloodRepository;
  private readonly secrets: Secrets;
  private readonly scores: ScoreService | null;
  private readonly now: () => Date;

  constructor(deps: {
    repository: ProgressStore;
    /** event-run records (#253); left out only by tests that play no event run */
    eventProgress?: EventProgressRepository;
    firstBlood: FirstBloodRepository;
    secrets: Secrets;
    /** keeps the board's score summary in step (#175); left out only by tests that don't need it */
    scores?: ScoreService;
    now: () => Date;
  }) {
    this.repository = deps.repository;
    this.eventProgress = deps.eventProgress ?? null;
    this.firstBlood = deps.firstBlood;
    this.secrets = deps.secrets;
    this.scores = deps.scores ?? null;
    this.now = deps.now;
  }

  /** The record the context plays: the player's own run, or the event run's (#253). */
  private store(ctx: PlayContext): ProgressStore {
    if (!ctx.run) return this.repository;
    if (!this.eventProgress) throw new AppError(500, "event runs are not configured");
    return this.eventProgress.forEvent(ctx.run.classId, ctx.run.eventKey);
  }

  caseSecrets(caseId: string): CaseSecrets {
    const found = this.secrets.cases[caseId];
    if (!found) throw new AppError(404, "unknown case", { code: "unknown-case" });
    return found;
  }

  /**
   * Opening a case creates its progress record (so the instructor sees the player at "setup"). Every published
   * case can always be played (#180): the case of the day and event windows decide what counts on a board, never
   * whether a player may play.
   */
  async progress(ctx: PlayContext): Promise<ProgressView> {
    this.caseSecrets(ctx.caseId); // 404 for unknown cases
    const store = this.store(ctx);
    const found = await store.get(ctx.caseId, ctx.player.id);
    if (found) {
      if (this.touch(found.data)) await store.saveIfMatch(found.data, found.etag);
      return this.toView(found.data, ctx);
    }
    const record = this.newRecord(ctx.player.id, ctx.caseId);
    if (!(await store.saveIfMatch(record, null))) return this.progress(ctx); // lost a race: re-read
    return this.toView(record, ctx);
  }

  async setupDone(ctx: PlayContext): Promise<ProgressView> {
    this.caseSecrets(ctx.caseId);
    const store = this.store(ctx);
    if (!(await store.get(ctx.caseId, ctx.player.id))) {
      await store.saveIfMatch(this.newRecord(ctx.player.id, ctx.caseId), null);
    }
    return this.mutate(ctx, (record) => {
      if (record.setupDoneAt !== null) return { result: this.toView(record, ctx), changed: false };
      const nowIso = this.now().toISOString();
      record.setupDoneAt = nowIso;
      // Stage 1, unless an event run already revealed it (C-12): then the first stage still open.
      this.activateFrom(record, 0, nowIso);
      return { result: this.toView(record, ctx), changed: true };
    });
  }

  async answer(ctx: PlayContext, input: { questionId: QuestionId; answer: string }): Promise<{ correct: boolean; progress: ProgressView }> {
    const secrets = this.caseSecrets(ctx.caseId);
    const { questionId } = input;
    const expected = secrets.answers[questionId];
    const isCorrect = expected !== undefined && normalizeAnswer(input.answer) === expected;

    const normalized = normalizeAnswer(input.answer);
    let solvedNow = false;
    const solved = await this.mutate(ctx, (record) => {
      solvedNow = false;
      // Idempotent: a double-submitted correct answer must not re-score or error.
      if (this.stage(record, questionId).status === "solved") {
        return { result: { correct: true, progress: this.toView(record, ctx) }, changed: false };
      }
      const stage = this.requireActive(record, ctx, questionId);
      // Idempotent too (#202): the same wrong answer again (a retried request, a double submit) is not counted
      // twice, and doesn't use up the rate limit. It answers exactly as the first one did.
      if (!isCorrect && record.lastWrongAnswers[questionId] === normalized) {
        return { result: { correct: false, progress: this.toView(record, ctx) }, changed: false };
      }
      const nowMs = this.now().getTime();
      const recent = (record.wrongAnswerTimestamps[questionId] ?? []).filter((t) => nowMs - t < WRONG_ANSWER_WINDOW_MS);
      const oldest = recent[0];
      if (recent.length >= MAX_WRONG_PER_WINDOW && oldest !== undefined) {
        const retryAfterSeconds = Math.max(1, Math.ceil((oldest + WRONG_ANSWER_WINDOW_MS - nowMs) / 1000));
        throw new AppError(429, "too many wrong answers, slow down", { code: "rate-limited", retryAfterSeconds });
      }
      if (isCorrect) {
        const question = secrets.questions[questionId];
        const solveSeconds = stage.startedAt ? (nowMs - Date.parse(stage.startedAt)) / 1000 : question.targetSeconds;
        const breakdown = scoreStage({
          basePoints: question.points,
          hintCosts: question.hintCosts,
          targetSeconds: question.targetSeconds,
          stage,
          solveSeconds,
          isFirstBlood: false,
          tipCost: secrets.tipCosts?.[questionId],
        });
        // The player's own answer, as typed, so the solved stage can show it back to them (#133).
        const solvedAnswer = input.answer.trim().slice(0, MAX_SOLVED_ANSWER_CHARS);
        this.finishStage(record, questionId, { ...stage, status: "solved", points: breakdown.total, breakdown, solvedAnswer });
        record.wrongAnswerTimestamps[questionId] = [];
        solvedNow = true;
      } else {
        record.stages[questionId] = { ...stage, wrongAttempts: stage.wrongAttempts + 1 };
        record.wrongAnswerTimestamps[questionId] = [...recent, nowMs];
        record.lastWrongAnswers[questionId] = normalized;
      }
      return { result: { correct: isCorrect, progress: this.toView(record, ctx) }, changed: true };
    });
    // First blood is claimed only once the solve is saved, so an answer refused by the rate limit, a stale stage or a
    // lost write never takes it (audit C-01). The claim is idempotent per account. An event run claims none: the
    // class board gives its own first-solver bonus from solve times (domain/class-board.ts).
    const outcome = solvedNow && !ctx.run ? await this.awardFirstBlood(ctx, questionId, solved) : solved;
    // Also on a repeated correct answer: the summary is re-derived, so this only repairs a lost earlier sync.
    if (outcome.correct) await this.syncScore(ctx);
    return outcome;
  }

  /** Claims the stage's first blood after a saved solve and, when this account won it, adds the bonus to the stage. */
  private async awardFirstBlood(
    ctx: PlayContext,
    questionId: QuestionId,
    solved: { correct: boolean; progress: ProgressView },
  ): Promise<{ correct: boolean; progress: ProgressView }> {
    const isFirstBlood = await this.firstBlood.claim({ caseId: ctx.caseId, questionId, accountId: ctx.player.id, at: this.now().toISOString() });
    if (!isFirstBlood) return solved;
    const progress = await this.mutate(ctx, (record) => {
      const stage = this.stage(record, questionId);
      const breakdown = stage.breakdown;
      if (stage.status !== "solved" || breakdown === null || breakdown.firstBlood > 0) return { result: this.toView(record, ctx), changed: false };
      const bonus = SCORING.FIRST_BLOOD_BONUS;
      record.stages[questionId] = { ...stage, points: stage.points + bonus, breakdown: { ...breakdown, firstBlood: bonus, total: breakdown.total + bonus } };
      return { result: this.toView(record, ctx), changed: true };
    });
    return { correct: true, progress };
  }

  /**
   * Buys the stage's next hint. With `expectedHint` (#202, #203) it buys only that one: when the server has
   * already sold it (another tab, a retried request) or the stage is no longer active, nothing is charged and the
   * answer is 409 "stale" with the current progress.
   */
  async hint(ctx: PlayContext, input: { questionId: QuestionId; expectedHint?: number | undefined }): Promise<ProgressView> {
    const secrets = this.caseSecrets(ctx.caseId);
    const { questionId, expectedHint } = input;
    const view = await this.mutate(ctx, (record) => {
      if (expectedHint !== undefined) {
        const current = this.stage(record, questionId);
        if (current.status !== "active" || current.hintsRevealed !== expectedHint) throw this.stale(record, ctx, "that hint was already bought");
      }
      const stage = this.requireActive(record, ctx, questionId);
      if (stage.hintsRevealed >= secrets.questions[questionId].hintCosts.length) throw new AppError(409, "no more hints");
      record.stages[questionId] = { ...stage, hintsRevealed: stage.hintsRevealed + 1 };
      return { result: this.toView(record, ctx), changed: true };
    });
    await this.carryToOwnRun(ctx, questionId, { hints: view.stages[questionId].hintsRevealed });
    return view;
  }

  /**
   * Pay 5 points (on the active stage) to see a full command. Free if already paid for or the case is done. With
   * `expectedStage` (#203) a charge lands only on that stage: when another stage is active, nothing is charged and
   * the answer is 409 "stale" with the current progress.
   */
  async revealCommand(ctx: PlayContext, input: { toolId: string; expectedStage?: QuestionId | undefined }): Promise<ProgressView> {
    const secrets = this.caseSecrets(ctx.caseId);
    const { toolId, expectedStage } = input;
    if (!secrets.tools[toolId]) throw new AppError(404, "unknown command", { code: "unknown-command" });
    const view = await this.mutate(ctx, (record) => {
      if (record.completedAt !== null || record.commandsRevealed[toolId] !== undefined) {
        return { result: this.toView(record, ctx), changed: false };
      }
      const active = QUESTION_ORDER.find((q) => this.stage(record, q).status === "active");
      if (record.setupDoneAt === null || active === undefined) {
        throw new AppError(403, "start the case before revealing commands", { code: "locked" });
      }
      if (expectedStage !== undefined && expectedStage !== active) throw this.stale(record, ctx, "another stage is active now");
      // A command a stage lists is sold only on that stage (audit D-02): its output can print a later stage's answer.
      const owners = secrets.toolStages?.[toolId] ?? [];
      if (owners.length > 0 && !owners.includes(active)) {
        throw new AppError(403, "this command belongs to another stage; reveal it while that stage is active", { code: "command-other-stage" });
      }
      const stage = this.stage(record, active);
      record.stages[active] = { ...stage, commandsRevealed: stage.commandsRevealed + 1 };
      record.commandsRevealed[toolId] = active;
      return { result: this.toView(record, ctx), changed: true };
    });
    const paidOn = view.commandsRevealed[toolId];
    if (paidOn !== undefined) await this.carryToOwnRun(ctx, paidOn, { toolId });
    return view;
  }

  /** Buys the stage's Explorer tip on the active stage. Free if already bought or the case is done. */
  async revealTip(ctx: PlayContext, questionId: QuestionId): Promise<ProgressView> {
    const secrets = this.caseSecrets(ctx.caseId);
    if (!secrets.tips?.[questionId]) throw new AppError(404, "this stage has no Explorer tip", { code: "not-found" });
    const view = await this.mutate(ctx, (record) => {
      if (record.completedAt !== null || this.stage(record, questionId).tipRevealed) {
        return { result: this.toView(record, ctx), changed: false };
      }
      const stage = this.requireActive(record, ctx, questionId);
      record.stages[questionId] = { ...stage, tipRevealed: true };
      return { result: this.toView(record, ctx), changed: true };
    });
    if (view.stages[questionId].tipRevealed) await this.carryToOwnRun(ctx, questionId, { tip: true });
    return view;
  }

  async reveal(ctx: PlayContext, questionId: QuestionId): Promise<ProgressView> {
    const secrets = this.caseSecrets(ctx.caseId);
    const view = await this.mutate(ctx, (record) => {
      if (this.stage(record, questionId).status === "revealed") return { result: this.toView(record, ctx), changed: false };
      const stage = this.requireActive(record, ctx, questionId);
      const revealedAnswer = secrets.answers[questionId] ?? "";
      this.finishStage(record, questionId, { ...stage, status: "revealed", points: 0, revealedAnswer, breakdown: null });
      return { result: this.toView(record, ctx), changed: true };
    });
    // A reveal scores nothing, but revealing the last stage completes the case.
    await this.syncScore(ctx);
    const revealedAnswer = view.stages[questionId].revealedAnswer;
    if (revealedAnswer !== null) await this.carryToOwnRun(ctx, questionId, { revealedAnswer });
    return view;
  }

  /**
   * Owner decision on C-12: whatever an event run buys or reveals also counts in the player's own run of the case, so
   * an event run is never a free way to see help. Hints (up to the count bought), the Explorer tip and a command land
   * on the same stage of the own run, and a revealed answer reveals that stage there (0 points). Only a stage the own
   * run has not finished takes them: points already earned there stay. Idempotent (a retried purchase adds nothing),
   * and a failure here never fails the event-run action, which is already saved: it is logged, and the next purchase
   * carries again.
   */
  private async carryToOwnRun(
    ctx: PlayContext,
    questionId: QuestionId,
    carry: { hints?: number; tip?: boolean; toolId?: string; revealedAnswer?: string },
  ): Promise<void> {
    if (!ctx.run) return;
    const own: PlayContext = { player: ctx.player, caseId: ctx.caseId, lang: ctx.lang, run: null };
    try {
      if (!(await this.repository.get(ctx.caseId, ctx.player.id))) await this.repository.saveIfMatch(this.newRecord(ctx.player.id, ctx.caseId), null);
      const changed = await this.mutate(own, (record) => {
        const stage = this.stage(record, questionId);
        if (record.completedAt !== null || stage.status === "solved" || stage.status === "revealed") return { result: false, changed: false };
        const next: StageProgress = { ...stage };
        let isChanged = false;
        if (carry.hints !== undefined && carry.hints > next.hintsRevealed) {
          next.hintsRevealed = carry.hints;
          isChanged = true;
        }
        if (carry.tip === true && !next.tipRevealed) {
          next.tipRevealed = true;
          isChanged = true;
        }
        if (carry.toolId !== undefined && record.commandsRevealed[carry.toolId] === undefined) {
          record.commandsRevealed[carry.toolId] = questionId;
          next.commandsRevealed += 1;
          isChanged = true;
        }
        if (carry.revealedAnswer !== undefined) {
          const revealed: StageProgress = { ...next, status: "revealed", points: 0, revealedAnswer: carry.revealedAnswer, breakdown: null };
          if (stage.status === "active") this.finishStage(record, questionId, revealed);
          else record.stages[questionId] = { ...revealed, finishedAt: this.now().toISOString() }; // locked: stays out of the way
          return { result: true, changed: true };
        }
        if (isChanged) record.stages[questionId] = next;
        return { result: isChanged, changed: isChanged };
      });
      if (changed) await this.syncScore(own);
    } catch (error) {
      console.error("[incidentlab-api] event-run carry-over to the own run failed", ctx.player.id, ctx.caseId, questionId, error);
    }
  }

  async debrief(ctx: PlayContext): Promise<{ markdown: string }> {
    const secrets = this.caseSecrets(ctx.caseId);
    const found = await this.store(ctx).get(ctx.caseId, ctx.player.id);
    if (!found || found.data.completedAt === null) throw new AppError(403, "debrief is locked until every stage is finished", { code: "locked" });
    return { markdown: ctx.lang === "he" && secrets.debriefHe ? secrets.debriefHe : secrets.debrief };
  }

  // ---- admin --------------------------------------------------------------

  toAdminView(record: ProgressRecord, player: Player & { lastSeenAt: string | null }): AdminProgress {
    const now = this.now();
    const view = this.toView(record, { player, caseId: record.caseId, lang: "en" }, { includeUnlocked: false, includeOwnAnswers: false });
    let currentStage: AdminProgress["currentStage"];
    let since: string | null;
    if (record.setupDoneAt === null) {
      currentStage = "setup";
      since = record.startedAt;
    } else if (record.completedAt !== null) {
      currentStage = "done";
      since = null;
    } else {
      const active = QUESTION_ORDER.find((q) => view.stages[q].status === "active");
      currentStage = active ?? "done";
      since = active ? view.stages[active].startedAt : null;
    }
    const stuckMinutes = since ? Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / 60_000)) : 0;
    const lastSeenAt = [record.lastSeenAt, player.lastSeenAt].filter((v): v is string => v !== null).sort().at(-1) ?? record.lastSeenAt;
    return { ...view, lastSeenAt, currentStage, stuckMinutes };
  }

  /**
   * One record as a view. `includeOwnAnswers: false` blanks every stage's `solvedAnswer` and `revealedAnswer`:
   * only the player themselves may see what they answered (#133) or the answer key they gave up their points for
   * (audit C-03: a class admin is often a student too).
   */
  toView(
    record: ProgressRecord,
    ctx: PlayContext,
    options: { includeUnlocked: boolean; includeOwnAnswers: boolean } = { includeUnlocked: true, includeOwnAnswers: true },
  ): ProgressView {
    const secrets = this.caseSecrets(record.caseId);
    const stageView = (q: QuestionId): StageProgress => {
      const stage = this.stage(record, q);
      return options.includeOwnAnswers ? stage : { ...stage, solvedAnswer: null, revealedAnswer: null };
    };
    const stages = Object.fromEntries(QUESTION_ORDER.map((q) => [q, stageView(q)])) as Record<QuestionId, StageProgress>;
    const isComplete = record.completedAt !== null;
    const hints: ProgressView["unlocked"]["hints"] = {};
    const commands: ProgressView["unlocked"]["commands"] = {};
    const tips: ProgressView["unlocked"]["tips"] = {};
    const notes: ProgressView["unlocked"]["notes"] = {};
    if (options.includeUnlocked) {
      for (const q of QUESTION_ORDER) {
        // A stage's success note once it is finished (audit D-01): it can name the answer.
        const note = secrets.notes?.[q];
        if (note && (isComplete || stages[q].status === "solved" || stages[q].status === "revealed")) notes[q] = ctx.lang === "he" && note.he ? note.he : note.en;
        const tip = secrets.tips?.[q];
        if (tip && (isComplete || stages[q].tipRevealed)) tips[q] = ctx.lang === "he" && tip.he ? tip.he : tip.en;
        const texts = secrets.hints[q] ?? [];
        const shown = isComplete ? texts.length : stages[q].hintsRevealed;
        if (shown > 0) hints[q] = texts.slice(0, shown).map((t) => (ctx.lang === "he" && t.he ? t.he : t.en));
      }
      const toolIds = isComplete ? Object.keys(secrets.tools) : Object.keys(record.commandsRevealed);
      for (const id of toolIds) {
        const tool = secrets.tools[id];
        // One paid reveal unlocks every variant of the item (bash, PowerShell, lab).
        if (tool) commands[id] = { command: tool.command, powershell: tool.powershell, lab: tool.lab };
      }
    }
    return {
      accountId: ctx.player.id,
      username: ctx.player.username,
      caseId: record.caseId,
      startedAt: record.startedAt,
      setupDoneAt: record.setupDoneAt,
      completedAt: record.completedAt,
      score: QUESTION_ORDER.reduce((sum, q) => sum + stages[q].points, 0) + record.completionBonus,
      maxScore: parScore(secrets),
      completionBonus: record.completionBonus,
      stages,
      commandsRevealed: record.commandsRevealed,
      unlocked: { hints, tips, notes, commands },
      run: ctx.run ? { classId: ctx.run.classId, className: ctx.run.className, eventKey: ctx.run.eventKey } : null,
    };
  }

  // ---- helpers ------------------------------------------------------------

  /**
   * Updates the score summary after the progress write has landed. A failure here never fails the answer
   * (the progress is saved): the next solve, a repeated answer or migration 003 re-derives it.
   */
  private async syncScore(ctx: PlayContext): Promise<void> {
    if (!this.scores || ctx.run) return; // an event run never touches `score:` (#253)
    try {
      await this.scores.syncCase(ctx.player.id, ctx.caseId);
    } catch (error) {
      console.error("[incidentlab-api] score summary update failed", ctx.player.id, ctx.caseId, error);
    }
  }

  private newRecord(accountId: string, caseId: string): ProgressRecord {
    const nowIso = this.now().toISOString();
    return {
      schemaVersion: PROGRESS_SCHEMA_VERSION,
      accountId,
      caseId,
      startedAt: nowIso,
      lastSeenAt: nowIso,
      setupDoneAt: null,
      completedAt: null,
      stages: Object.fromEntries(QUESTION_ORDER.map((q) => [q, emptyStage()])) as Record<QuestionId, StageProgress>,
      wrongAnswerTimestamps: {},
      commandsRevealed: {},
      completionBonus: 0,
      lastWrongAnswers: {},
    };
  }

  private async load(ctx: PlayContext): Promise<Versioned<ProgressRecord>> {
    const found = await this.store(ctx).get(ctx.caseId, ctx.player.id);
    if (!found) throw new AppError(403, "open the case first", { code: "locked" });
    return found;
  }

  /** Returns true when lastSeenAt is stale enough to be worth a write. */
  private touch(record: ProgressRecord): boolean {
    const now = this.now();
    if (now.getTime() - Date.parse(record.lastSeenAt) < LAST_SEEN_RESOLUTION_MS) return false;
    record.lastSeenAt = now.toISOString();
    return true;
  }

  /** Optimistic read-modify-write with etag check and bounded retries. */
  private async mutate<T>(ctx: PlayContext, fn: (record: ProgressRecord) => Mutation<T>): Promise<T> {
    for (let attempt = 0; attempt <= MAX_WRITE_RETRIES; attempt++) {
      const { data: record, etag } = await this.load(ctx);
      const { result, changed } = fn(record);
      const touched = this.touch(record);
      if (!changed && !touched) return result;
      if (await this.store(ctx).saveIfMatch(record, etag)) return result;
      if (!changed) return result; // only lastSeenAt lost the race
      await backoff(attempt);
    }
    throw new AppError(409, "concurrent update, please retry");
  }

  private stage(record: ProgressRecord, questionId: QuestionId): StageProgress {
    return record.stages[questionId] ?? emptyStage();
  }

  /** A finished stage answers 409 "stale" with the progress, so a tab showing it as active redraws (#203). */
  private requireActive(record: ProgressRecord, ctx: PlayContext, questionId: QuestionId): StageProgress {
    const stage = this.stage(record, questionId);
    if (stage.status === "locked") throw new AppError(403, "stage is locked", { code: "locked" });
    if (stage.status !== "active") throw this.stale(record, ctx, "stage already finished");
    return stage;
  }

  /** 409 "stale": the client acted on old state. Nothing was charged; the body carries the current progress. */
  private stale(record: ProgressRecord, ctx: PlayContext, message: string): AppError {
    return new AppError(409, message, { code: "stale", progress: this.toView(record, ctx) });
  }

  private finishStage(record: ProgressRecord, questionId: QuestionId, finished: StageProgress): void {
    const nowIso = this.now().toISOString();
    record.stages[questionId] = { ...finished, finishedAt: nowIso };
    this.activateFrom(record, QUESTION_ORDER.indexOf(questionId) + 1, nowIso);
  }

  /**
   * Activates the first stage from `index` on that is not finished yet (an event run can have revealed a later one,
   * C-12), or completes the case when none is left.
   */
  private activateFrom(record: ProgressRecord, index: number, nowIso: string): void {
    const next = QUESTION_ORDER.slice(index).find((q) => this.stage(record, q).status === "locked");
    if (next) {
      record.stages[next] = { ...this.stage(record, next), status: "active", startedAt: nowIso };
      return;
    }
    record.completedAt = nowIso;
    const isFlawless = QUESTION_ORDER.every((q) => this.stage(record, q).status === "solved");
    record.completionBonus = isFlawless ? SCORING.COMPLETION_BONUS : 0;
  }
}

