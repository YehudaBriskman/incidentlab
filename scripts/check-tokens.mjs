#!/usr/bin/env node
// Fails when a stylesheet, view or the first paint uses a retired token name, or a corner radius that is not a
// role (DESIGN.md "Tokens" and "Shapes"). public/accessibility.html is standalone, with its own few variables.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("../site/", import.meta.url));
const RETIRED = new RegExp(
  "--(canvas|bg|surface|surface-[23]|sunken|text|text-muted|muted|border|border-strong|accent-strong|accent-line|" +
    "accent-ink|hover|ok|ok-soft|bad|bad-soft|sans|mono|radius|radius-(base|xs|sm|md|lg|xl|full|inner-lg|inner-xl)|" +
    "shadow|shadow-(sm|md|lg)|elev-[0-4]|step--?[0-9]|leading-body|leading-tight|track-display|page-narrow|" +
    "motion-(dur|ease)-[a-z]+)(?![a-z0-9-])",
  "g",
);
/** A radius value may be a role token (or a calc of them), 0, 50% or a keyword. */
const RADIUS = /(?<![a-z-])border(-[a-z]+)*-radius\s*:\s*([^;}"]+)/g;
const allowed = (value) =>
  value.replace(/var\(--radius-(mark|control|card|surface|pill)\)/g, "").replace(/\b(50%|0|inherit|initial|unset)(?![\w.%])/g, "")
    .replace(/(max|calc)\(|var\(--(space-\d|edge-width)\)|!important|\b2(?= \*)|[\s(),/*+-]/g, "") === "";

const files = [
  join(site, "index.html"),
  ...readdirSync(join(site, "src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.(css|ts)$/.test(f) && !f.endsWith(".test.ts")).map((f) => join(site, "src", f)),
];
const problems = [];
for (const file of files) {
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    const at = `${relative(process.cwd(), file)}:${i + 1}`;
    for (const m of line.matchAll(RETIRED)) problems.push(`${at} retired token ${m[0]}`);
    for (const m of line.matchAll(RADIUS)) if (!allowed(m[2])) problems.push(`${at} raw radius "${m[2].trim()}"`);
  });
}
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`check-tokens: ${problems.length} problem(s). Use the role tokens in DESIGN.md.`);
  process.exit(1);
}
console.log(`check-tokens: ${files.length} files use role tokens only`);
