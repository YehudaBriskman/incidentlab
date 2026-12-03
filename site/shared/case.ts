// Case schemas shared by the browser, the server and the case-upload validator.
//
// `CaseSchema` is the authored per-language case file (site/src/content/cases/<id>(.he).json). It still
// carries the paid fields (hint texts, runnable commands); vite.config.ts strips those before the browser
// ever sees them. Case JSON validates against it; docs/CASE_CONTRACT.md is the author-facing contract.
//
// The public, sealed, record and package schemas built on it are in ./case-records.ts. They are a separate
// module because the browser imports this one: zod schema definitions are not tree-shaken, so anything
// defined here ships in the entry chunk.
import { z } from "zod";

export const HintSchema = z.object({
  cost: z.number().int().nonnegative(), // points deducted when revealed
  // markdown. Authored in the JSON, but STRIPPED from the browser bundle (vite.config.ts) and served by
  // the API only after the hint is paid for.
  text: z.string().optional(),
});

export const StageSchema = z.object({
  name: z.string(),                     // short stage name, e.g. "When did it start?"
  goal: z.string(),                     // ONE sentence: what to find
  lookFor: z.array(z.string()).max(4),  // 2–4 short bullet pointers (no answers)
  tools: z.array(z.string()),           // toolbox item ids relevant to this stage
  explorerTip: z.string(),              // how to do it in the in-browser Evidence Explorer
  // Paid content: the API serves `explorerTip` empty and sets this when the stage has one to buy
  // (SCORING.EXPLORER_TIP_COST); the text then arrives in `progress.unlocked.tips`.
  hasExplorerTip: z.boolean().optional(),
  // Optional (audit D-04): what this stage's tip costs, when not SCORING.EXPLORER_TIP_COST. Public: the buy button
  // states it; the server charges it from the same content.
  tipCost: z.number().int().min(0).max(1000).optional(),
});

export const QuestionSchema = z.object({
  stage: StageSchema.optional(),
  id: z.string(),                       // "q1".."q6" — must match flags.json keys
  title: z.string(),
  prompt: z.string(),                   // markdown
  answerFormat: z.string(),             // e.g. "HH:MM:SS (UTC)"
  placeholder: z.string(),
  points: z.number().int().positive(),
  targetMinutes: z.number().positive().optional(), // time-bonus target for this stage (default estMinutes / 6)
  hints: z.array(HintSchema).min(1).max(4), // ordered, revealed one at a time
  successNote: z.string(),              // markdown shown after correct answer ("why this matters")
  // Optional (#336): one coaching pointer for AI assistants. Technique only (which source, field or tool family),
  // never the answer. scripts/ai-notes.mts lists it in the pack's AGENTS.md and the other agent files.
  aiCoach: z.string().max(400).optional(),
});

export const ToolItemSchema = z.object({
  id: z.string().optional(),            // referenced by QuestionSchema.stage.tools
  title: z.string(),
  // Free to view: the command's shape with <placeholders> instead of the concrete pattern/field/file.
  syntax: z.string().optional(),
  syntaxPowershell: z.string().optional(),
  // The lab track (#149): the same item in the lab image's shell (lab/README.md), run from /case, where
  // tcpdump, dig, jq and gawk exist. `syntaxLab` is free like `syntax`; `lab` is paid like `command`.
  syntaxLab: z.string().optional(),
  // The runnable commands. Authored in the JSON, STRIPPED from the browser bundle, and served by the
  // API only after the player pays (5 points) or finishes the case.
  command: z.string().optional(),
  powershell: z.string().optional(),    // Windows PowerShell equivalent (no installs needed)
  lab: z.string().optional(),           // lab image command; paid, stripped and served like `command`
  explain: z.string(),                  // markdown
});

export const ToolboxSectionSchema = z.object({
  category: z.string(),                 // e.g. "grep & friends", "jq", "Time zones", "git"
  items: z.array(ToolItemSchema).min(1),
});

/**
 * The file's documentation, as the team that owns the source would write it (#311): who writes the file, what
 * one record looks like, and what each field means. Free to every player: it explains the format, never where
 * the answer is. Examples are made-up shapes (`2026-11-18T09:12:03Z`), never values a stage asks for.
 */
export const EvidenceDocFieldSchema = z.object({
  name: z.string(),                     // the field as it appears in the file: `ts`, `$remote_addr`, column 3
  example: z.string(),                  // a sample value or the value set: `"connect"` / `"response"` / `"retry"`
  meaning: z.string(),                  // markdown inline: what it is, its unit, its clock
});
export const EvidenceDocSchema = z.object({
  source: z.string(),                   // markdown inline: who writes it, on which hosts, when it rotates
  record: z.string().optional(),        // one sample record or line, as in the file (shortened with …)
  fields: z.array(EvidenceDocFieldSchema).max(40).default([]),
  notes: z.array(z.string()).max(8).default([]), // conventions: clocks, units, what a missing field means
});
export type EvidenceDoc = z.infer<typeof EvidenceDocSchema>;

export const EvidenceFileSchema = z.object({
  path: z.string(),                     // path inside the zip
  format: z.string(),                   // short label, e.g. "nginx log (UTC)"
  description: z.string(),
  doc: EvidenceDocSchema.optional(),
});

export const CaseSchema = z.object({
  setupChecklist: z.array(z.string()).optional(), // stage 0 checklist items (markdown inline)
  id: z.string(),
  title: z.string(),
  subtitle: z.string(),
  difficulty: z.enum(["easy", "medium", "hard"]),
  estMinutes: z.number().int().positive(),
  tags: z.array(z.string()),
  inspiredBy: z.object({ title: z.string(), year: z.number().int(), summary: z.string() }),
  briefing: z.string(),                 // markdown
  evidenceZip: z.string(),              // "/evidence/3am-outage-evidence.zip"
  evidence: z.array(EvidenceFileSchema),
  rules: z.array(z.string()),
  questions: z.array(QuestionSchema).min(1),
  toolbox: z.array(ToolboxSectionSchema).min(1),
  debrief: z.string(),                  // markdown, unlocked after all questions solved
});

export type Case = z.infer<typeof CaseSchema>;
export type Question = z.infer<typeof QuestionSchema>;
