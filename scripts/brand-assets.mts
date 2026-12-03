#!/usr/bin/env node
// Writes every static copy of the IncidentLab mark from its one source, site/src/brand/mark.ts (docs/BRAND.md).
//
//   node --experimental-strip-types scripts/brand-assets.mts           # SVGs + index.html's static loader
//   node --experimental-strip-types scripts/brand-assets.mts --png     # also the PNG icons, the OG image and the
//                                                                      # GitHub social preview (.github/social-preview.png)
//   node --experimental-strip-types scripts/brand-assets.mts --check   # fail if any SVG or index.html drifted
//
// --png renders with Playwright (tests/e2e/node_modules; run `npm ci` there). CHROMIUM_PATH picks a browser binary.
// The PNGs are not checked byte for byte (fonts and anti-aliasing differ per machine); look at them after a render.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { BRAND_COLORS as C, BRAND_NAME, MARK_BAR, MARK_GRID, MARK_LINES, MARK_RADIUS, MARK_X } from "../site/src/brand/mark.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const pub = `${root}site/public/`;
const args = new Set(process.argv.slice(2));
const check = args.has("--check");

/** The mark's rects, `k` px per unit, the grid's origin at (ox, oy); `fill(line)` gives a colour or a class. */
type Line = (typeof MARK_LINES)[number];
const rects = (attr: (l: Line) => string, k = 1, ox = 0, oy = 0): string =>
  MARK_LINES.map((l) => `<rect ${attr(l)}x="${ox + MARK_X * k}" y="${oy + l.y * k}" width="${l.width * k}" height="${MARK_BAR * k}" rx="${MARK_RADIUS * k}"/>`).join("");
const fill = (line: string, outlier = C.accent) => (l: Line) => `fill="${l.outlier ? outlier : line}" `;

const markSvg = (note: string, line: string, outlier = C.accent): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_GRID} ${MARK_GRID}" width="${MARK_GRID}" height="${MARK_GRID}">\n` +
  `  <!-- IncidentLab mark, "Outlier" (docs/BRAND.md). ${note} Written by scripts/brand-assets.mts from site/src/brand/mark.ts. -->\n` +
  `  ${rects(fill(line, outlier))}\n</svg>\n`;

/** The lockup, drawn at 176 x 40; `scale` sets the intrinsic size only (the README's logo is drawn at 2x). */
const lockupSvg = (line: string, ink: string, scale = 1): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 176 40" width="${176 * scale}" height="${40 * scale}">\n` +
  `  <!-- IncidentLab lockup (docs/BRAND.md): the mark at 40 and the wordmark in the system sans at 650. Written by\n` +
  `       scripts/brand-assets.mts. The wordmark is live text in the system font; outline it before print. -->\n` +
  `  <g transform="scale(2.5)">${rects(fill(line))}</g>\n` +
  `  <text x="44" y="27.5" fill="${ink}" font-family="system-ui, -apple-system, 'Segoe UI', 'Noto Sans', Roboto, Arial, sans-serif" font-size="22" font-weight="650" letter-spacing="-0.55" textLength="128" lengthAdjust="spacingAndGlyphs">${BRAND_NAME}</text>\n</svg>\n`;

const favicon =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_GRID} ${MARK_GRID}" width="${MARK_GRID}" height="${MARK_GRID}">\n` +
  `  <!-- IncidentLab mark (docs/BRAND.md), pixel-true at 16; the grey lines follow the browser's colour scheme.\n` +
  `       Written by scripts/brand-assets.mts from site/src/brand/mark.ts. -->\n` +
  `  <style>.g{fill:${C.lineLight}}@media (prefers-color-scheme:dark){.g{fill:${C.lineDark}}}</style>\n` +
  `  ${rects((l) => (l.outlier ? `fill="${C.accent}" ` : `class="g" `))}\n</svg>\n`;

/** index.html's static loader: the same markup brandLoader() draws (classes, no colours; the CSS colours it). */
const bootMark = `<svg class="brand-mark brand-loader-mark" viewBox="0 0 ${MARK_GRID} ${MARK_GRID}" width="24" height="24" aria-hidden="true" focusable="false">${rects((l) => `class="${l.cls}" `)}</svg>`;

const files: Record<string, string> = {
  "favicon.svg": favicon,
  "brand/mark.svg": markSvg("For light grounds: text-2 light and the accent.", C.lineLight),
  "brand/mark-dark.svg": markSvg("For dark grounds: text-2 dark and the accent.", C.lineDark),
  "brand/mark-mono-black.svg": markSvg("Mono, black: stamps, print, etching.", "#000", "#000"),
  "brand/mark-mono-white.svg": markSvg("Mono, white: on photos and solid dark fills.", "#fff", "#fff"),
  "brand/lockup.svg": lockupSvg(C.lineLight, C.inkLight),
  "brand/lockup-dark.svg": lockupSvg(C.lineDark, C.inkDark),
  // README.md's <picture>: GitHub's light and dark themes (#333, #334).
  "brand/readme-logo.svg": lockupSvg(C.lineLight, C.inkLight, 2),
  "brand/readme-logo-dark.svg": lockupSvg(C.lineDark, C.inkDark, 2),
};

const indexPath = `${root}site/index.html`;
const index = readFileSync(indexPath, "utf8");
const bootRe = /<svg class="brand-mark brand-loader-mark"[^]*?<\/svg>/;
if (!bootRe.test(index)) throw new Error("index.html has no static brand loader (<svg class=\"brand-mark brand-loader-mark\">)");
const nextIndex = index.replace(bootRe, bootMark);

const drift: string[] = [];
mkdirSync(`${pub}brand`, { recursive: true });
for (const [name, text] of Object.entries(files)) {
  let current = "";
  try {
    current = readFileSync(pub + name, "utf8");
  } catch {
    /* missing */
  }
  if (current === text) continue;
  if (check) drift.push(`site/public/${name}`);
  else writeFileSync(pub + name, text);
}
if (nextIndex !== index) {
  if (check) drift.push("site/index.html (the static brand loader)");
  else writeFileSync(indexPath, nextIndex);
}
if (check) {
  if (drift.length > 0) {
    console.error(`brand-assets: out of step with site/src/brand/mark.ts:\n  ${drift.join("\n  ")}\nRun: node --experimental-strip-types scripts/brand-assets.mts`);
    process.exit(1);
  }
  console.log(`brand-assets: ${Object.keys(files).length} SVGs and index.html's loader match site/src/brand/mark.ts`);
  process.exit(0);
}
console.log(`brand-assets: wrote ${Object.keys(files).length} SVGs and index.html's loader`);

if (args.has("--png")) await renderPngs();

/** The icons and the OG card, rendered in Chromium from the same rects. */
async function renderPngs(): Promise<void> {
  const require = createRequire(`${root}tests/e2e/`);
  const { chromium } = require("playwright") as typeof import("playwright");
  const glow = (size: number, radius: number): string =>
    `<defs><radialGradient id="g" cx="30%" cy="0%" r="120%"><stop offset="0" stop-color="${C.nightGlow}"/><stop offset="1" stop-color="${C.night}"/></radialGradient></defs><rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/>`;
  // the drawn part of the grid is 12 x 11 units from (2, 2); centre it, whole pixels per unit
  const icon = (size: number, radius: number, k: number): string => {
    const ox = Math.round((size - 12 * k) / 2) - MARK_X * k;
    const oy = Math.round((size - 11 * k) / 2) - 2 * k;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${glow(size, radius)}${rects(fill(C.lineDark), k, ox, oy)}</svg>`;
  };
  const icons: [string, number, string][] = [
    ["apple-touch-icon.png", 180, icon(180, 0, 9)], // full bleed: iOS rounds it
    ["icon-192.png", 192, icon(192, 44, 9)],
    ["icon-512.png", 512, icon(512, 118, 24)],
    ["icon-maskable-512.png", 512, icon(512, 0, 16)], // inside the 40% safe circle
  ];
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  for (const [name, size, svg] of icons) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><body style="margin:0;background:transparent">${svg}</body>`);
    await page.screenshot({ path: pub + name, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
  }
  // the Open Graph card: lockup, tagline and a log pane whose one long line is the outlier. No case text, no answers.
  const widths = [62, 48, 70, 41, 55, 66, 94, 37, 58, 45, 64, 50];
  const rows = widths.map((w, i) => `<i${i === 6 ? ' class="o"' : ""} style="width:${w}%"></i>`).join("");
  const card = (w: number, h: number): string => `<!doctype html><html><head><style>
    *{box-sizing:border-box} body{margin:0}
    .c{width:${w}px;height:${h}px;display:grid;grid-template-columns:1fr 470px;gap:64px;align-items:center;padding:0 80px;
       background:radial-gradient(120% 90% at 20% 0%,${C.nightGlow},${C.night});color:${C.inkDark};
       font-family:system-ui,-apple-system,"Segoe UI","Noto Sans",Roboto,Arial,sans-serif}
    .lk{display:flex;align-items:center;gap:20px} .wm{font-size:56px;font-weight:650;letter-spacing:-0.025em}
    h1{margin:56px 0 0;white-space:nowrap;font-size:74px;line-height:1.02;font-weight:650;letter-spacing:-0.03em}
    p{margin:24px 0 0;font-size:30px;line-height:1.35;color:${C.lineDark};max-width:560px}
    .pane{border-radius:20px;background:#1c1916;border:1px solid #3b3631;box-shadow:0 24px 60px -20px #000;overflow:hidden}
    .bar{height:44px;border-bottom:1px solid #3b3631;display:flex;align-items:center;gap:8px;padding:0 18px}
    .bar b{width:12px;height:12px;border-radius:50%;background:#4a443e} .bar b:first-child{background:${C.accent}}
    .rows{display:flex;flex-direction:column;gap:14px;padding:26px 26px 30px}
    .rows i{display:block;height:14px;border-radius:7px;background:#5b544d} .rows i.o{background:${C.accent}}
  </style></head><body><div class="c"><div>
    <div class="lk"><svg width="80" height="80" viewBox="0 0 ${MARK_GRID} ${MARK_GRID}">${rects(fill(C.lineDark))}</svg><span class="wm">${BRAND_NAME}</span></div>
    <h1>Find the line.</h1>
    <p>Real outages as puzzles. Open the evidence, answer six questions, name the root cause.</p>
  </div><div class="pane"><div class="bar"><b></b><b></b><b></b></div><div class="rows">${rows}</div></div></div></body></html>`;
  // The Open Graph image (1200 x 630) and GitHub's social preview (1280 x 640; uploaded by hand in the repo's
  // Settings > Social preview, as the API cannot set it).
  const cards: [string, number, number][] = [[`${pub}og-image.png`, 1200, 630], [`${root}.github/social-preview.png`, 1280, 640]];
  for (const [path, w, h] of cards) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.setContent(card(w, h));
    await page.screenshot({ path });
    await page.close();
  }
  await browser.close();
  console.log(`brand-assets: rendered ${icons.length} icons, og-image.png and .github/social-preview.png`);
}
