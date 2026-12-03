#!/usr/bin/env -S node --experimental-strip-types
// Leak scan for the `aiCoach` lines (#336): the per-stage guidance an AI assistant reads when it coaches a player.
//
//   node --experimental-strip-types scripts/check-ai-coach.mts
//
// `aiCoach` is public content: it ships in the case content like a stage's `lookFor`. So it may teach the way (which
// source, which idea, which tool family, what to ask), never the answer, and never more than the cheapest paid hint.
// This check fails when:
//   - a question in any case file (EN or HE) has no `aiCoach` line, or one longer than 400 characters;
//   - a line contains any answer of its case from build/truth/*answers.json (normalised like player input,
//     whole-token match; one-character answers are checked against their own stage's line only);
//   - a line contains a distinctive token from its own stage's paid content: hint texts, the sealed success note and
//     Explorer tip, and the runnable commands of the toolbox items the stage lists. Distinctive means IPv4
//     addresses, access key ids, numbers of 3 or more digits, clock times, camelCase or PascalCase identifiers
//     (event names, field names), hex ids, hyphenated ids with digits, and quoted or backticked strings. A token
//     that the case already shows for free (briefing, prompts, stage text, toolbox syntax) is not distinctive.
// It reads the answers from build/truth, so run it after the generators (scripts/build-all.sh does). Output never
// quotes an answer; set AI_COACH_VERBOSE=1 to print the offending paid token while editing locally.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeAnswer } from "../site/shared/normalize.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const CASES = process.env.CHECK_AI_COACH_CASES ?? join(ROOT, "site/src/content/cases");
const TRUTH = process.env.CHECK_AI_COACH_TRUTH ?? join(ROOT, "build/truth");
const VERBOSE = process.env.AI_COACH_VERBOSE === "1";
const MAX_LENGTH = 400;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strings = (v: unknown): string[] =>
  typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : isObject(v) ? Object.values(v).flatMap(strings) : [];

// ---- answers --------------------------------------------------------------------------------------------------
const answers = new Map<string, Map<string, string>>();
const addAnswers = (caseId: string, keys: unknown): void => {
  if (!isObject(keys)) return;
  const map = answers.get(caseId) ?? new Map<string, string>();
  for (const [q, a] of Object.entries(keys)) if (typeof a === "string" || typeof a === "number") map.set(q, String(a));
  answers.set(caseId, map);
};
if (existsSync(TRUTH)) {
  for (const file of readdirSync(TRUTH).filter((f) => f.endsWith("answers.json"))) {
    const data: unknown = JSON.parse(readFileSync(join(TRUTH, file), "utf8"));
    if (!isObject(data)) continue;
    if (typeof data["caseId"] === "string") addAnswers(data["caseId"], data["answers"]);
    if (isObject(data["cases"])) for (const [id, keys] of Object.entries(data["cases"])) addAnswers(id, keys);
  }
}

// ---- matching -------------------------------------------------------------------------------------------------
const norm = (s: string): string => normalizeAnswer(s.replace(/[‎‏]/g, ""));
type CharClass = "letter" | "digit" | "other";
const charClass = (ch: string | undefined): CharClass =>
  ch === undefined ? "other" : /\p{N}/u.test(ch) ? "digit" : /[\p{L}_]/u.test(ch) ? "letter" : "other";
const continues = (edge: string | undefined, outside: string | undefined): boolean => {
  const cls = charClass(edge);
  return cls !== "other" && cls === charClass(outside);
};
/** Whole-token containment, like createAnswerScan in site/shared/leak-scan.ts, on already-normalised text. */
const containsToken = (haystack: string, needle: string): boolean => {
  if (needle.length === 0) return false;
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    if (!continues(needle[0], haystack[at - 1]) && !continues(needle[needle.length - 1], haystack[end])) return true;
  }
  return false;
};

// ---- distinctive tokens ---------------------------------------------------------------------------------------
const TOKEN_PATTERNS: [string, RegExp][] = [
  ["IPv4", /\b\d{1,3}(?:\.\d{1,3}){3}\b/g],
  ["key id", /\b(?:AKIA|ASIA)[A-Z0-9]{8,}\b/g],
  ["number", /\b\d{3,}\b/g],
  ["time", /\b\d{1,2}:\d{2}(?::\d{2})?\b/g],
  ["identifier", /\b[A-Za-z][A-Za-z0-9]*[a-z0-9][A-Z][A-Za-z0-9]*\b/g],
  ["hex id", /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/gi],
  ["hyphenated id", /\b[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*-[A-Za-z0-9]*\d[A-Za-z0-9]*(?:-[A-Za-z0-9]+)*\b/g],
];
const QUOTED_MIN = 3;

/** Distinctive tokens of one paid text. `code` texts (commands, fenced blocks) also yield their quoted strings. */
function distinctive(text: string, code: boolean): Map<string, string> {
  const out = new Map<string, string>(); // normalised token -> kind
  const add = (kind: string, raw: string): void => {
    const token = norm(raw);
    if (token.length >= QUOTED_MIN || kind !== "quoted") out.set(token, kind);
  };
  let prose = text;
  if (!code) {
    prose = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_m, body: string) => {
      for (const [t, kind] of distinctive(body, true)) out.set(t, kind);
      return " ";
    });
    for (const m of prose.matchAll(/`([^`\n]+)`/g)) add("quoted", m[1] ?? "");
    for (const m of prose.matchAll(/"([^"\n]+)"/g)) add("quoted", m[1] ?? "");
  } else {
    for (const m of text.matchAll(/'([^'\n]+)'/g)) add("quoted", m[1] ?? "");
    for (const m of text.matchAll(/"([^"\n]+)"/g)) add("quoted", m[1] ?? "");
  }
  for (const [kind, re] of TOKEN_PATTERNS) for (const m of prose.matchAll(re)) add(kind, m[0]);
  return out;
}

// ---- cases ----------------------------------------------------------------------------------------------------
interface Stage { coach: Map<string, string>; paid: { label: string; text: string; code: boolean }[] }
interface Case { free: string; stages: Map<string, Stage> }
const cases = new Map<string, Case>();
const problems: string[] = [];

const caseFiles = readdirSync(CASES).filter((f) => f.endsWith(".json") && !f.startsWith("_")).sort();
for (const file of caseFiles) {
  const data: unknown = JSON.parse(readFileSync(join(CASES, file), "utf8"));
  if (!isObject(data) || typeof data["id"] !== "string" || !Array.isArray(data["questions"])) continue;
  const lang = file.endsWith(".he.json") ? "he" : "en";
  const entry = cases.get(data["id"]) ?? { free: "", stages: new Map<string, Stage>() };
  cases.set(data["id"], entry);

  // Free text: everything a player sees without paying, minus the coaching lines themselves.
  const tools = new Map<string, Json>();
  const free: string[] = [];
  for (const [key, value] of Object.entries(data)) if (key !== "questions" && key !== "toolbox" && key !== "debrief") free.push(...strings(value));
  for (const section of Array.isArray(data["toolbox"]) ? data["toolbox"] : []) {
    if (!isObject(section)) continue;
    free.push(str(section["category"]));
    for (const item of Array.isArray(section["items"]) ? section["items"] : []) {
      if (!isObject(item)) continue;
      if (typeof item["id"] === "string") tools.set(item["id"], item);
      for (const k of ["title", "syntax", "syntaxPowershell", "syntaxLab", "explain"]) free.push(str(item[k]));
    }
  }
  for (const q of data["questions"]) {
    if (!isObject(q)) continue;
    const id = str(q["id"]);
    for (const k of ["title", "prompt", "answerFormat", "placeholder"]) free.push(str(q[k]));
    const stage = isObject(q["stage"]) ? q["stage"] : {};
    for (const k of ["name", "goal", "lookFor"]) free.push(...strings(stage[k]));

    const s = entry.stages.get(id) ?? { coach: new Map<string, string>(), paid: [] };
    entry.stages.set(id, s);
    const coach = q["aiCoach"];
    if (typeof coach !== "string" || coach.trim() === "") problems.push(`MISSING ${file} ${id}: no aiCoach line`);
    else {
      if (coach.length > MAX_LENGTH) problems.push(`TOO LONG ${file} ${id}: ${coach.length} > ${MAX_LENGTH} characters`);
      s.coach.set(lang, coach);
    }
    const hints = Array.isArray(q["hints"]) ? q["hints"] : [];
    hints.forEach((h, i) => { if (isObject(h) && typeof h["text"] === "string") s.paid.push({ label: `${lang} hint ${i + 1}`, text: h["text"], code: false }); });
    if (typeof q["successNote"] === "string") s.paid.push({ label: `${lang} successNote`, text: q["successNote"], code: false });
    if (typeof stage["explorerTip"] === "string") s.paid.push({ label: `${lang} explorerTip`, text: stage["explorerTip"], code: false });
    for (const toolId of Array.isArray(stage["tools"]) ? stage["tools"] : []) {
      const item = tools.get(String(toolId));
      if (!item) continue;
      for (const k of ["command", "powershell", "lab"]) {
        if (typeof item[k] === "string") s.paid.push({ label: `${lang} ${k} ${String(toolId)}`, text: item[k], code: true });
      }
    }
  }
  entry.free += "\n" + norm(free.join("\n"));
}

let linesChecked = 0;
let tokensChecked = 0;
for (const [caseId, entry] of cases) {
  const keys = answers.get(caseId);
  if (!keys || keys.size === 0) {
    problems.push(`BLIND ${caseId}: no answers in ${TRUTH} (run scripts/build-all.sh first)`);
    continue;
  }
  for (const [qid, stage] of entry.stages) {
    // Paid tokens of this stage that the case does not already show for free.
    const paidTokens = new Map<string, string>();
    for (const p of stage.paid) {
      for (const [token, kind] of distinctive(p.text, p.code)) {
        if (!containsToken(entry.free, token)) paidTokens.set(token, `${kind} from ${p.label}`);
      }
    }
    tokensChecked += paidTokens.size;
    for (const [lang, line] of stage.coach) {
      linesChecked++;
      const hay = norm(line);
      for (const [q, answer] of keys) {
        const needle = norm(answer);
        if (needle.length < 2 && q !== qid) continue;
        if (containsToken(hay, needle)) problems.push(`ANSWER ${caseId} ${qid} (${lang}): contains the answer to ${q}`);
      }
      for (const [token, source] of paidTokens) {
        if (containsToken(hay, token)) problems.push(`PAID ${caseId} ${qid} (${lang}): ${source}${VERBOSE ? `: ${token}` : ""}`);
      }
    }
  }
}
if (linesChecked === 0) problems.push("BLIND: no aiCoach lines were read");

if (problems.length > 0) {
  for (const p of problems) console.error(`[check-ai-coach] ${p}`);
  console.error(`[check-ai-coach] FAIL: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log(
  `[check-ai-coach] OK: ${linesChecked} aiCoach lines in ${cases.size} cases carry no answer and none of ` +
    `${tokensChecked} distinctive paid tokens`,
);
