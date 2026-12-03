#!/usr/bin/env node
// Takes the README's screenshots (docs/images/*) from a local server seeded with invented demo data (#333).
//
//   node scripts/readme-screenshots.mjs                  # starts tests/local-server.ts on :8977, seeds it, shoots
//   node scripts/readme-screenshots.mjs --port 8978      # another port for the server it starts
//   node scripts/readme-screenshots.mjs --url <base>     # use a running, FRESH local server (it gets seeded here)
//
// Needs `./scripts/build-all.sh` once (build/packages, build/truth for the seed), a built site/dist, and Playwright
// in tests/e2e (`npm ci` there). CHROMIUM_PATH picks a browser binary. Rerun it after any visible UI change.
//
// No spoilers: every shot is of a player at stage 1 (the seeded יוסי_בן, who has just started the incident of the
// day) or of a public page. No answer, hint text or paid command is ever on screen. Look at the shots before
// committing them.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, statSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = `${root}docs/images/`;
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const port = Number(arg("--port") ?? 8977);
let base = arg("--url")?.replace(/\/$/, "");
const WIDTH = 1440;
const HEIGHT = 900;
/** GitHub serves the README images as they are; keep each one light. Over this, the shot is written as JPEG. */
const MAX_BYTES = 250 * 1024;
const PLAYER = "יוסי_בן"; // tests/seed-demo.mjs: ghost-in-the-network just started, q1 active, no hints
const PASSWORD = "demo-password-1";
const CASE_ID = "ghost-in-the-network";

let server;
if (!base) {
  base = `http://localhost:${port}`;
  server = spawn(process.execPath, ["--experimental-strip-types", "tests/local-server.ts", String(port)], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    server.on("exit", (code) => reject(new Error(`local server exited (${code})`)));
    server.stdout.on("data", (b) => /IncidentLab local:/.test(String(b)) && resolve(undefined));
  });
}
const stop = () => server?.kill();
process.on("exit", stop);

try {
  // Every case package is uploaded at startup; wait until the catalog has the one we shoot.
  for (let i = 0; ; i++) {
    const res = await fetch(`${base}/api/cases`).catch(() => null);
    const body = res?.ok ? await res.text() : "";
    if (body.includes(CASE_ID)) break;
    if (i > 120) throw new Error(`${base}/api/cases never listed ${CASE_ID}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  const seed = JSON.parse(execFileSync(process.execPath, ["tests/seed-demo.mjs", base], { cwd: root, encoding: "utf8" }));

  const require = createRequire(`${root}tests/e2e/`);
  const { chromium } = require("playwright");
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  mkdirSync(out, { recursive: true });

  /** A fresh context in one language and theme, optionally signed in as the stage-1 player. */
  const open = async ({ lang = "en", theme = "dark", signedIn = true } = {}) => {
    const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, baseURL: base, reducedMotion: "reduce", colorScheme: theme });
    await context.addInitScript(([l, t]) => {
      localStorage.setItem("il.lang", l);
      localStorage.setItem("il.settings", JSON.stringify({ theme: t }));
    }, [lang, theme]);
    const page = await context.newPage();
    if (signedIn) {
      const res = await page.request.post("/api/auth/login", { data: { username: PLAYER, password: PASSWORD } });
      if (res.status() !== 200) throw new Error(`login ${PLAYER}: ${res.status()}`);
    }
    return page;
  };
  /** The seeded class night asks which run to play; keep the player's own run (still at stage 1). */
  const ownRun = async (page) => {
    const own = page.locator(".run-choice-own");
    if (await own.waitFor({ timeout: 5000 }).then(() => true, () => false)) await own.click();
  };
  /** This box's headless Chromium has almost no frame clock: poll by hand, never on rAF. */
  const ready = (page, selector) => page.waitForFunction((s) => document.querySelector(s) !== null, selector, { polling: 500, timeout: 60_000 });
  const shots = [];
  const shoot = async (page, name) => {
    await page.waitForTimeout(1200); // fonts, lazy views and the last fetches settle
    // The seeded site event's announcement banner would cover the shot, and so would a hover card.
    await page.addStyleTag({ content: ".toast-host, .announce-stack, .announce-dock { display: none !important; }" });
    await page.mouse.move(0, HEIGHT - 1);
    await page.waitForTimeout(400);
    const png = `${out}${name}.png`;
    const jpg = `${out}${name}.jpg`;
    rmSync(png, { force: true });
    rmSync(jpg, { force: true });
    await page.screenshot({ path: png });
    if (statSync(png).size > MAX_BYTES) {
      rmSync(png);
      await page.screenshot({ path: jpg, type: "jpeg", quality: 85 });
      shots.push(`${name}.jpg (${Math.round(statSync(jpg).size / 1024)} KB)`);
    } else shots.push(`${name}.png (${Math.round(statSync(png).size / 1024)} KB)`);
    await page.context().close();
  };

  // 1. The landing hero, signed out (light).
  let page = await open({ theme: "light", signedIn: false });
  await page.goto("/#/");
  await ready(page, "main h1");
  await shoot(page, "landing");

  // 2. Home: today's incident, the class, where to continue (dark).
  page = await open();
  await page.goto("/#/home");
  await ready(page, "main h1");
  await shoot(page, "home");

  // 3. The case workspace with the Evidence Explorer on one raw log, unfiltered (dark).
  page = await open();
  await page.goto(`/#/case/${CASE_ID}/explorer?f=app/manifest-sync.log`);
  await ownRun(page);
  await page.waitForFunction(() => / of [\d,]+ lines?/.test(document.querySelector(".ex-count")?.textContent ?? ""), null, { polling: 500, timeout: 60_000 });
  await shoot(page, "workspace");

  // 4. The class board on the projector, as a room sees it (dark, no session).
  page = await open();
  await page.goto(`/#/class/${seed.class.id}`);
  const projector = page.getByRole("link", { name: "Projector", exact: true });
  await projector.waitFor({ timeout: 60_000 });
  const href = await projector.getAttribute("href");
  await page.context().close();
  page = await open({ signedIn: false });
  await page.goto(`/${href}`);
  await ready(page, ".lb-page.is-projector");
  await shoot(page, "projector");

  // 5. The same workspace in Hebrew, right to left (light).
  page = await open({ lang: "he", theme: "light" });
  await page.goto(`/#/case/${CASE_ID}`);
  await ready(page, "main h1");
  await ownRun(page);
  await shoot(page, "workspace-he");

  await browser.close();
  console.log(`readme-screenshots: wrote ${shots.length} shots to docs/images/\n  ${shots.join("\n  ")}`);
} finally {
  stop();
}
