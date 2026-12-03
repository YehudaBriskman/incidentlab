import { test } from "node:test";
import assert from "node:assert/strict";
import { gainsBetween, withOwnGains, type BoardScope, type OwnGain } from "./own-score.ts";
import type { ProgressView, StageProgress } from "../../shared/contract";

const stage = (over: Partial<StageProgress> = {}): StageProgress => ({
  status: "active",
  startedAt: "2026-11-30T10:00:00Z",
  finishedAt: null,
  hintsRevealed: 0,
  wrongAttempts: 0,
  points: 0,
  revealedAnswer: null,
  commandsRevealed: 0, tipRevealed: false,
  breakdown: null,
  solvedAnswer: null,
  ...over,
});
const locked = (): StageProgress => stage({ status: "locked", startedAt: null });

const progress = (stages: Partial<ProgressView["stages"]>, over: Partial<ProgressView> = {}): ProgressView => ({
  accountId: "acc-ada",
  username: "Ada",
  caseId: "alpha",
  startedAt: "2026-11-30T10:00:00Z",
  setupDoneAt: "2026-11-30T10:00:00Z",
  completedAt: null,
  score: 0,
  maxScore: 1000,
  completionBonus: 0,
  stages: { q1: stage(), q2: locked(), q3: locked(), q4: locked(), q5: locked(), q6: locked(), ...stages },
  commandsRevealed: {},
  unlocked: { hints: {}, tips: {}, notes: {}, commands: {} },
  run: null,
  ...over,
});

const breakdown = (firstBlood: number, total: number) => ({ base: total - firstBlood, hints: 0, commands: 0, wrong: 0, time: 0, clean: 0, firstBlood, total, solveSeconds: 60, targetSeconds: 600 });

test("gains: a newly solved stage, with its time and first blood; nothing for hints or repeats", () => {
  const before = progress({});
  const after = progress({ q1: stage({ status: "solved", finishedAt: "2026-11-30T10:05:00Z", points: 115, breakdown: breakdown(15, 115) }), q2: stage() }, { score: 115 });
  assert.deepEqual(gainsBetween(before, after), [
    { accountId: "acc-ada", caseId: "alpha", classId: null, at: "2026-11-30T10:05:00Z", points: 115, firstBlood: 15, stages: 1, completed: 0 },
  ]);
  assert.deepEqual(gainsBetween(after, after), [], "the same view twice is no gain");
  const hinted = progress({ q1: stage({ hintsRevealed: 1 }) });
  assert.deepEqual(gainsBetween(before, hinted), [], "a bought hint earns nothing yet");
  assert.deepEqual(gainsBetween(before, progress({}, { caseId: "beta" })), [], "another case is not compared");
});

test("gains: the completion bonus, and an event run names its class", () => {
  const run = { classId: "cls-1", className: "Night", eventKey: "k" };
  const before = progress({ q6: stage() }, { run });
  const after = progress({ q6: stage({ status: "solved", finishedAt: "2026-11-30T11:00:00Z", points: 100 }) }, { run, completedAt: "2026-11-30T11:00:00Z", completionBonus: 50 });
  const gains = gainsBetween(before, after);
  assert.equal(gains.length, 2);
  assert.deepEqual(gains[1], { accountId: "acc-ada", caseId: "alpha", classId: "cls-1", at: "2026-11-30T11:00:00Z", points: 50, firstBlood: 0, stages: 0, completed: 1 });
  assert.ok(gains.every((g) => g.classId === "cls-1"));
});

const gain = (over: Partial<OwnGain> = {}): OwnGain => ({ accountId: "acc-ada", caseId: "alpha", classId: null, at: "2026-11-30T10:05:00Z", points: 100, firstBlood: 15, stages: 1, completed: 0, ...over });
const entry = (rank: number, username: string, score: number) => ({ rank, username, score, stagesSolved: 1, casesCompleted: 0, firstBloods: 0, lastSolveAt: "2026-11-30T09:00:00Z" });
const me = { accountId: "acc-ada", username: "Ada" };
const globalBoard = (over: Partial<BoardScope> = {}): BoardScope => ({
  caseId: null,
  frozen: false,
  generatedAt: "2026-11-30T10:04:50Z",
  entries: [entry(1, "Bob", 300), entry(2, "Ada", 150), entry(3, "Cat", 120)],
  ...over,
});

test("the own row takes the unseen gain, moves up and the ranks follow", () => {
  const { entries, updating } = withOwnGains(globalBoard(), me, [gain({ points: 200 })]);
  assert.equal(updating, true);
  assert.deepEqual(
    entries.map((e) => [e.rank, e.username, e.score]),
    [
      [1, "Ada", 350],
      [2, "Bob", 300],
      [3, "Cat", 120],
    ],
  );
  const ada = entries[0];
  assert.equal(ada?.stagesSolved, 2);
  assert.equal(ada?.firstBloods, 1, "the site's first blood counts on the global board");
  assert.equal(ada?.lastSolveAt, "2026-11-30T10:05:00Z");
});

test("a tie lands below the earlier solver and shares the rank; a first solve adds a row", () => {
  const tie = withOwnGains(globalBoard(), me, [gain({ points: 150 })]);
  assert.deepEqual(
    tie.entries.map((e) => [e.rank, e.username]),
    [
      [1, "Bob"],
      [1, "Ada"],
      [3, "Cat"],
    ],
  );
  const fresh = withOwnGains(globalBoard({ entries: [entry(1, "Bob", 300)] }), me, [gain({ points: 100 })]);
  assert.deepEqual(
    fresh.entries.map((e) => [e.rank, e.username, e.score]),
    [
      [1, "Bob", 300],
      [2, "Ada", 100],
    ],
  );
});

test("the next answer that agrees ends it: a board generated after the solve is the truth", () => {
  const later = withOwnGains(globalBoard({ generatedAt: "2026-11-30T10:05:01Z" }), me, [gain()]);
  assert.equal(later.updating, false);
  assert.deepEqual(later.entries, globalBoard().entries);
});

test("scope: another case, a frozen board, another account and event-run points stay off the global board", () => {
  assert.equal(withOwnGains(globalBoard({ caseId: "beta" }), me, [gain()]).updating, false);
  assert.equal(withOwnGains(globalBoard({ caseId: "alpha" }), me, [gain()]).updating, true);
  assert.equal(withOwnGains(globalBoard({ frozen: true }), me, [gain()]).updating, false);
  assert.equal(withOwnGains(globalBoard(), { accountId: "acc-bob", username: "Bob" }, [gain()]).updating, false);
  assert.equal(withOwnGains(globalBoard(), me, [gain({ classId: "cls-1" })]).updating, false);
});

test("class boards: the class's window, its cases and its runs decide", () => {
  const classBoard = (over: Partial<BoardScope> = {}): BoardScope =>
    globalBoard({ classId: "cls-1", caseIds: [], event: { startsAt: "2026-11-30T10:00:00Z", endsAt: "2026-11-30T12:00:00Z" }, ...over });
  const inWindow = withOwnGains(classBoard(), me, [gain({ points: 115, firstBlood: 15 })]);
  assert.equal(inWindow.updating, true);
  // The site's first solver is the class's first solver too: the same bonus.
  assert.equal(inWindow.entries.find((e) => e.username === "Ada")?.score, 265);
  assert.equal(inWindow.entries.find((e) => e.username === "Ada")?.firstBloods, 1);
  assert.equal(withOwnGains(classBoard({ event: { startsAt: "2026-11-30T11:00:00Z", endsAt: "2026-11-30T12:00:00Z" } }), me, [gain()]).updating, false, "before the window");
  assert.equal(withOwnGains(classBoard({ caseIds: ["beta"] }), me, [gain()]).updating, false, "not an assigned case");
  assert.equal(withOwnGains(classBoard(), me, [gain({ classId: "cls-1" })]).updating, true, "this class's event run");
  assert.equal(withOwnGains(classBoard(), me, [gain({ classId: "cls-2" })]).updating, false, "another class's event run");
  assert.equal(withOwnGains(classBoard({ event: { startsAt: null, endsAt: null } }), me, [gain()]).updating, true, "no window: any time counts");
});
