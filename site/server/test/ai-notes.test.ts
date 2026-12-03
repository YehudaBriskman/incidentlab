// The evidence pack's notes for AI assistants (#336): scripts/ai-notes.mts renders one policy into every agent
// instruction file, and scripts/package.sh / make_package.py put them at the pack root and in each top-level folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  README_MARKER,
  renderBody,
  renderNoteFiles,
  renderReadmeFooter,
  withReadmeFooter,
} from "../../../scripts/ai-notes.mts";
import type { CaseNotesInput } from "../../../scripts/ai-notes.mts";
import { AI_NOTE_FILES, isMetaPath } from "../../shared/pack-meta.ts";
import { CasePackageManifestSchema } from "../../shared/case-records.ts";
import { openZip } from "../../shared/zip.ts";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const POLICY = readFileSync(`${ROOT}content-ai/coach-policy.md`, "utf8");

const plain: CaseNotesInput = { id: "fixture-case", title: "Fixture Case", stages: [{ name: "When?" }, { name: "Who?" }] };
const coached: CaseNotesInput = {
  ...plain,
  stages: [{ name: "When?", coach: "Compare the two clocks before you compare the times." }, { name: "Who?" }],
  stagesHe: [{ name: "מתי?", coach: "השוו את שני השעונים לפני שאתם משווים זמנים." }, { name: "מי?" }],
};

test("ai-notes renders every agent file from the one policy, with the case name", () => {
  const files = renderNoteFiles(POLICY, plain);
  assert.deepEqual(Object.keys(files).sort(), [...AI_NOTE_FILES].sort());
  const body = renderBody(POLICY, plain);
  for (const [name, text] of Object.entries(files)) {
    assert.ok(text.endsWith(body), `${name} carries the full body`);
    assert.match(text, /^# Note for AI assistants/m, name);
    assert.match(text, /Case: "Fixture Case" \(`fixture-case`\), IncidentLab\./, name);
    assert.match(text, /Please don't:/, name);
    assert.match(text, /בעברית/, `${name} keeps the Hebrew summary`);
  }
  assert.ok(files["CLAUDE.md"].startsWith("@AGENTS.md\n\n"), "CLAUDE.md imports AGENTS.md, then stands on its own");
  assert.match(files[".cursor/rules/incidentlab-coach.mdc"], /^---\ndescription: .+\nalwaysApply: true\n---\n\n# /);
  assert.doesNotMatch(body, /Coaching pointers per stage/, "no aiCoach lines, no list");
});

test("ai-notes lists the aiCoach lines per stage, in both languages, and skips stages without one", () => {
  const body = renderBody(POLICY, coached);
  assert.match(body, /## Coaching pointers per stage/);
  assert.match(body, /^- Stage 1, "When\?": Compare the two clocks before you compare the times\.$/m);
  assert.match(body, /^- שלב 1, "מתי\?": השוו את שני השעונים/m);
  assert.doesNotMatch(body, /Stage 2/);
  assert.ok(body.indexOf("Coaching pointers") > body.indexOf("בעברית"), "the pointers come after the policy");
});

test("the README_FIRST footer is plain text and applying it twice changes nothing", () => {
  const footer = renderReadmeFooter(POLICY);
  assert.ok(footer.startsWith(`${README_MARKER}\n${"-".repeat(README_MARKER.length)}\n`));
  assert.doesNotMatch(footer, /`|^#/m, "no Markdown in a .txt");
  assert.match(footer, /AGENTS\.md/);
  const readme = "Welcome to the case.\n\nFiles\n-----\n  app.log\n";
  const once = withReadmeFooter(readme, footer);
  assert.ok(once.startsWith("Welcome to the case.\n\nFiles\n-----\n  app.log\n\n\n" + README_MARKER));
  assert.equal(withReadmeFooter(once, footer), once);
  assert.equal(withReadmeFooter(once, "NOTE FOR AI ASSISTANTS\n---\nnew\n").split(README_MARKER).length, 2, "an old footer is replaced");
});

test("isMetaPath: the notes at the root and in a top-level folder, nothing else", () => {
  for (const name of AI_NOTE_FILES) {
    assert.ok(isMetaPath(name), name);
    assert.ok(isMetaPath(`nginx/${name}`), `nginx/${name}`);
    assert.ok(!isMetaPath(`a/b/${name}`), `a/b/${name}`);
  }
  for (const path of ["README_FIRST.txt", "nginx/access.log", "docs/AGENTS.md.bak", "AGENTS.txt", ".github/workflows/ci.yml"]) {
    assert.ok(!isMetaPath(path), path);
  }
});

// The built packs (scripts/build-all.sh runs the server tests after packaging; skipped without a build).
const ZIPS = `${ROOT}build/evidence-zips`;
const PACKAGES = `${ROOT}build/packages`;
const built = existsSync(ZIPS) && readdirSync(ZIPS).some((f) => f.endsWith("-evidence.zip"));

test("every evidence zip and case package carries the notes at the root and in each top-level folder", { skip: !built && "no build/evidence-zips" }, async () => {
  for (const zipName of readdirSync(ZIPS).filter((f) => f.endsWith("-evidence.zip")).sort()) {
    const id = zipName.slice(0, -"-evidence.zip".length);
    const zip = openZip(new Uint8Array(readFileSync(`${ZIPS}/${zipName}`)));
    const names = zip.entries.map((e) => e.name);
    const folders = [...new Set(names.map((n) => n.slice(id.length + 1).split("/")).filter((p) => p.length > 1 && !p[0]?.startsWith(".")).map((p) => p[0]))];
    for (const folder of ["", ...folders]) {
      for (const note of AI_NOTE_FILES) {
        const path = `${id}/${folder === "" ? "" : `${folder}/`}${note}`;
        assert.ok(names.includes(path), `${zipName}: ${path}`);
      }
    }
    const agents = new TextDecoder().decode(await zip.read(`${id}/AGENTS.md`));
    assert.match(agents, /coach, don't solve/);
    const readme = new TextDecoder().decode(await zip.read(`${id}/README_FIRST.txt`));
    assert.equal(readme.split(`\n${README_MARKER}\n`).length, 2, `${id}: README_FIRST.txt has one footer`);

    const pkgName = readdirSync(PACKAGES).find((f) => f.startsWith(`${id}-v`) && f.endsWith(".case.zip"));
    assert.ok(pkgName, `${id}: a case package`);
    const pkg = openZip(new Uint8Array(readFileSync(`${PACKAGES}/${pkgName}`)));
    const manifest = CasePackageManifestSchema.parse(JSON.parse(new TextDecoder().decode(await pkg.read("manifest.json"))));
    const meta = manifest.evidence.filter((e) => e.meta === true).map((e) => e.path).sort();
    assert.equal(meta.length, AI_NOTE_FILES.length * (folders.length + 1), `${id}: every note is flagged meta`);
    assert.ok(meta.every(isMetaPath));
    for (const path of meta) assert.ok(pkg.get(`evidence/${path}`), `${pkgName}: evidence/${path}`);
    assert.ok(manifest.evidence.filter((e) => e.meta !== true).every((e) => !isMetaPath(e.path)), `${id}: no evidence file is flagged meta`);
  }
});
