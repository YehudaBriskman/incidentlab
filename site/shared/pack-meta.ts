// The "meta" files of an evidence pack (#336): notes for AI assistants, written by scripts/ai-notes.mts from
// content-ai/coach-policy.md. They are not evidence. They sit at the pack root and in each top-level folder
// (coding agents load the nearest instruction file); the case manifest marks them `meta: true`, the Explorer
// leaves them out of its file list, and the per-file docs check skips them.
//
// Keep AI_NOTE_FILES in step with AI_NOTE_FILES in scripts/make_package.py (scripts/check-packages.mts checks
// every manifest entry's `meta` flag against isMetaPath()).

/** Every meta file, relative to the folder it sits in. */
export const AI_NOTE_FILES = [
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  ".cursorrules",
  ".cursor/rules/incidentlab-coach.mdc",
  ".github/copilot-instructions.md",
  ".windsurfrules",
] as const;

/** The one the Explorer's "About this pack" link opens. */
export const ABOUT_PACK_PATH = "AGENTS.md";

/** True for a pack path that is one of the AI notes: at the root (`AGENTS.md`) or in a top-level folder (`nginx/AGENTS.md`). */
export function isMetaPath(path: string): boolean {
  const slash = path.indexOf("/");
  const inFolder = slash >= 0 ? path.slice(slash + 1) : null;
  return AI_NOTE_FILES.some((name) => path === name || inFolder === name);
}
