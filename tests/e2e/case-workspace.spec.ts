// One case workspace (#281): one route with the tab in it (old /explorer and /toolbox links redirect with their
// queries), one mounted page whose panes keep their state across tab switches (the Explorer's file and filters, the
// Commands search and open rows, the answer drafts, the scroll per tab), setup in reading order, the debrief's next
// step for a guest and for a player, the run choice as a chip after the first visit, and axe on every tab.
// Every test makes its own data through the API (CI is unseeded).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { TAGS } from "./a11y-support";
import { answerFor, randomUsername, scheduleToday } from "./support";

const CASE_ID = "ghost-in-the-network";
const PASSWORD = "e2e-password-123";
const STAGES = ["q1", "q2", "q3", "q4", "q5", "q6"] as const;

const ui = {
  tab: (p: Page, name: string | RegExp) => p.getByRole("tablist").first().getByRole("tab", { name: typeof name === "string" ? new RegExp(`^${name}`) : name }),
  count: (p: Page) => p.locator(".ex-count"),
  quick: (p: Page) => p.getByRole("textbox", { name: "Step 1 filter text" }),
};
const LOADED = / of [\d,]+ lines?/;

/** A new player (registered through the API); `started` also runs setup so Stage 1 is active. */
async function newPlayer(page: Page, started = true, lang: "en" | "he" = "en"): Promise<void> {
  expect((await page.request.post("/api/auth/register", { data: { username: randomUsername("ws"), password: PASSWORD } })).status()).toBe(201);
  expect((await page.request.get(`/api/cases/${CASE_ID}/progress`)).status()).toBe(200);
  if (started) expect((await page.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  await page.addInitScript((l) => localStorage.setItem("il.lang", l), lang);
}

async function finishCase(api: APIRequestContext): Promise<void> {
  for (const q of STAGES) {
    const res = await api.post(`/api/cases/${CASE_ID}/answer`, { data: { questionId: q, answer: answerFor(CASE_ID, q) } });
    expect(res.status(), await res.text()).toBe(200);
  }
}

/** Clicks a tab where a pointer would: Playwright's own click scrolls the sticky head into view first. */
async function pressTab(page: Page, name: string): Promise<void> {
  const box = await ui.tab(page, name).boundingBox();
  if (box === null) throw new Error(`no ${name} tab`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

const contentTop = (page: Page): Promise<number> => page.evaluate(() => document.querySelector(".app-content")?.scrollTop ?? -1);

test.beforeEach(async ({ request }) => {
  await scheduleToday(request, CASE_ID);
});

test.use({ viewport: { width: 1280, height: 800 } });

test("old Explorer and Toolbox links redirect to their tab and keep the Explorer's query; ?pane= becomes ?tab=", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  await page.goto(`/#/case/${CASE_ID}/explorer?f=app/manifest-sync.log&q=ci:sync`);
  await expect(page).toHaveURL(new RegExp(`#/case/${CASE_ID}\\?tab=evidence&f=app%2Fmanifest-sync\\.log&q=ci%3Async$`));
  await expect(ui.count(page)).toHaveText(LOADED, { timeout: 60_000 });
  await expect(ui.quick(page)).toHaveValue("sync");
  await expect(ui.tab(page, "Evidence")).toHaveAttribute("aria-selected", "true");
  // Back does not return to the old address: the redirect replaced it.
  await page.goto(`/#/case/${CASE_ID}/toolbox`);
  await expect(page).toHaveURL(new RegExp(`#/case/${CASE_ID}\\?tab=commands$`));
  await expect(ui.tab(page, "Commands")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("h1:visible")).toHaveCount(1);
  await expect(page.locator("h1:visible")).toHaveText("Ghost in the Network");
  await page.goto(`/#/case/${CASE_ID}?pane=commands`);
  await expect(page).toHaveURL(/\?tab=commands$/);
});

test("switching tabs keeps the Explorer's file and filters, the Commands search and open rows, the draft and the scroll", async ({ page }) => {
  await newPlayer(page);
  await page.goto(`/#/case/${CASE_ID}?tab=evidence&f=app/manifest-sync.log`);
  await expect(ui.count(page)).toHaveText(LOADED, { timeout: 60_000 });
  await ui.quick(page).fill("error");
  await expect(page).toHaveURL(/tab=evidence&f=app%2Fmanifest-sync\.log&q=ci%3Aerror/);
  // the count reads "filtering…" until the worker answers: wait for the filtered count before keeping it
  await expect(ui.count(page)).toHaveText(/ of [\d,]+ lines?/, { timeout: 60_000 });
  const filtered = await ui.count(page).textContent();
  await page.locator(".ex-viewport").evaluate((el) => (el.scrollTop = 300));

  await pressTab(page, "Commands");
  await expect(page).toHaveURL(/tab=commands&f=app%2Fmanifest-sync\.log&q=ci%3Aerror/);
  const search = page.getByRole("searchbox", { name: "Filter commands" });
  await search.fill("grep");
  const row = page.locator(".ws-pane-commands details.cmd:not([hidden])").first();
  await row.locator("summary").click();
  await expect(row).toHaveAttribute("open", "");

  await pressTab(page, "Question");
  await page.locator(".ws-pane-question .answer-form input").fill("12:34:56");
  await page.evaluate(() => {
    const el = document.querySelector(".app-content");
    if (el !== null) el.scrollTop = 200;
  });
  const questionTop = await contentTop(page);
  expect(questionTop).toBeGreaterThan(0);

  await pressTab(page, "Evidence");
  await expect(page.locator(".ex-title")).toContainText("manifest-sync.log");
  await expect(ui.quick(page)).toHaveValue("error");
  await expect(ui.count(page)).toHaveText(filtered ?? "");
  expect(await page.locator(".ex-viewport").evaluate((el) => el.scrollTop)).toBe(300);
  await expect(page.locator(".ws-dock .dock-form input")).toHaveValue("12:34:56");

  await pressTab(page, "Commands");
  await expect(search).toHaveValue("grep");
  await expect(row).toHaveAttribute("open", "");

  await pressTab(page, "Question");
  await expect.poll(() => contentTop(page)).toBe(questionTop);
  await expect(page.locator(".ws-pane-question .answer-form input")).toHaveValue("12:34:56");

  // The last tab per case: a plain case link opens where the player left it (this browser tab).
  await pressTab(page, "Commands");
  await page.goto("/#/cases");
  await page.goto(`/#/case/${CASE_ID}`);
  await expect(ui.tab(page, "Commands")).toHaveAttribute("aria-selected", "true");
});

test("Commands: This stage by default, All sections one choice away, and a reveal keeps focus on the row", async ({ page }) => {
  await newPlayer(page);
  await page.goto(`/#/case/${CASE_ID}?tab=commands`);
  const stage = page.getByRole("radio", { name: /^This stage \(\d+\)/ });
  const all = page.getByRole("radio", { name: "All sections" });
  await expect(stage).toBeChecked();
  const visible = page.locator(".ws-pane-commands details.cmd:not([hidden])");
  const stageRows = await visible.count();
  expect(stageRows).toBeGreaterThan(0);
  await expect(ui.tab(page, "Commands")).toContainText(String(stageRows));
  await all.check();
  await expect.poll(() => visible.count()).toBeGreaterThan(stageRows);
  await stage.check();
  await expect.poll(() => visible.count()).toBe(stageRows);

  const row = visible.first();
  await row.locator("summary").click();
  await row.getByRole("button", { name: /^Reveal/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: /^yes, spend/i }).click();
  await expect(page.locator(".ws-pane-commands details.cmd.is-revealed .btn-copy")).toBeFocused();
  await expect(ui.tab(page, "Commands")).toHaveAttribute("aria-selected", "true");
});

test("setup reads in order: a briefing lead, one action row, the path as step 1, then the checklist", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await newPlayer(page, false);
  await page.goto(`/#/case/${CASE_ID}`);
  const stage = page.locator("#stage .stage.setup");
  await expect(stage).toBeVisible();
  const order = await stage.evaluate((el) =>
    [".setup-lead", ".setup-actions", ".setup-briefing", ".setup-paths", ".checklist"].map((sel) => {
      const node = el.querySelector(sel);
      return node === null ? -1 : [...el.querySelectorAll("*")].indexOf(node);
    }),
  );
  expect(order.every((n) => n >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  // The lead is at most three lines, and the checklist is no longer ~1700px down on a phone (F9).
  const lead = await stage.locator(".setup-lead").boundingBox();
  expect(lead?.height ?? 999).toBeLessThanOrEqual(3 * 30);
  const checklist = await stage.locator(".checklist").boundingBox();
  expect(checklist?.y ?? 9999).toBeLessThan(1400);
  // The action row: Open evidence opens the Evidence tab, then I'm ready starts Stage 1.
  await stage.getByRole("button", { name: "Open evidence" }).click();
  await expect(ui.tab(page, "Evidence")).toHaveAttribute("aria-selected", "true");
  await ui.tab(page, "Question").click();
  await stage.getByRole("button", { name: /I'm ready/ }).click();
  await expect(page.locator("#stage .stage-kicker")).toContainText(/Stage 1 of 6/);
});

test("debrief: a player's next step is the next case; the leaderboard comes second", async ({ page }) => {
  await newPlayer(page);
  await finishCase(page.request);
  await page.goto(`/#/case/${CASE_ID}`);
  // a finished case opens on its debrief; the run choice card never shows there
  await expect(ui.tab(page, "Debrief")).toHaveAttribute("aria-selected", "true");
  const actions = page.locator(".debrief-next");
  const primary = actions.locator(".btn-primary");
  await expect(primary).toHaveText("Next case →");
  await expect(primary).toHaveAttribute("href", /^#\/case\/(?!ghost-in-the-network)/);
  await expect(actions.getByRole("link", { name: "See the leaderboard →" })).not.toHaveClass(/btn-primary/);
  // one reading column: the points sit next to their labels in both languages
  const card = await page.locator(".debrief-card .score-card").boundingBox();
  expect(card?.width ?? 9999).toBeLessThanOrEqual(760);
});

test("debrief: a guest's first step is the save card", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  expect((await page.request.post("/api/guest", { data: {} })).status()).toBe(201);
  expect((await page.request.get(`/api/cases/${CASE_ID}/progress`)).status()).toBe(200);
  expect((await page.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  await finishCase(page.request);
  await page.goto(`/#/case/${CASE_ID}?tab=debrief`);
  // the save card (#227) is the first step, before the next steps; there is no "Next case" primary for a guest
  const keep = page.getByRole("region", { name: "Keep this result" });
  await expect(keep.getByRole("button", { name: "Create account" })).toBeVisible();
  await expect(page.locator(".debrief-next .btn-primary")).toHaveCount(0);
  const order = await page.locator(".debrief-card").evaluate((el) => [...el.children].map((c) => c.className));
  expect(order.indexOf("guest-save")).toBeLessThan(order.findIndex((c) => c.includes("debrief-next")));
  await keep.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("run choice: a full card on the first visit only, then the event chip opens the same choice", async ({ page, playwright, baseURL }) => {
  const owner = await playwright.request.newContext({ baseURL });
  expect((await owner.post("/api/auth/register", { data: { username: randomUsername("wsowner"), password: PASSWORD } })).status()).toBe(201);
  const created = await owner.post("/api/classes", { data: { name: "E2E chip class" } });
  expect(created.status()).toBe(201);
  const cls = ((await created.json()) as { class: { id: string; admin: { joinCode: string } } }).class;
  const now = Date.now();
  const event = { name: "Chip night", startsAt: new Date(now - 10 * 60_000).toISOString(), endsAt: new Date(now + 2 * 3600_000).toISOString(), freezeAt: null, announcement: null };
  expect((await owner.patch(`/api/classes/${cls.id}`, { data: { caseIds: [CASE_ID], event } })).status()).toBe(200);
  await newPlayer(page);
  expect((await page.request.post("/api/classes/join", { data: { code: cls.admin.joinCode } })).status()).toBe(200);

  await page.goto(`/#/case/${CASE_ID}`);
  const card = page.getByRole("region", { name: "A class event is live on this case" });
  await expect(card).toBeVisible();
  await page.reload();
  const chip = page.locator("header.case-status .cs-event-chip");
  await expect(chip).toContainText("E2E chip class");
  await expect(card).toHaveCount(0);
  await chip.click();
  const choice = page.getByRole("dialog", { name: "Which run counts" });
  await choice.getByRole("button", { name: /Play the event run for E2E chip class/ }).click();
  await expect(page.locator("header.case-status .cs-run")).toContainText("Event run");
  await owner.dispose();
});

for (const lang of ["en", "he"] as const) {
  for (const width of [1280, 390] as const) {
    test(`axe: every tab, ${lang} at ${width}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const phone = width < 600;
      const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      const page = await context.newPage();
      await newPlayer(page, true, lang);
      const failing: string[] = [];
      const scan = async (label: string): Promise<void> => {
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(400);
        const results = await new AxeBuilder({ page }).withTags([...TAGS, "best-practice"]).analyze();
        for (const v of results.violations) {
          if (v.impact === "moderate" || v.impact === "serious" || v.impact === "critical") failing.push(`${label} [${v.impact}] ${v.id}: ${v.help} e.g. ${v.nodes[0]?.target.join(" ") ?? ""}`);
        }
      };
      for (const tab of ["question", "evidence", "commands", "hints"]) {
        await page.goto(`/#/case/${CASE_ID}?tab=${tab}`);
        await expect(page.locator(`#ws-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
        await scan(tab);
      }
      await finishCase(page.request);
      // the page heard of the finish only through the API: load it again, then open the (now open) debrief
      await page.reload();
      await page.goto(`/#/case/${CASE_ID}?tab=debrief`);
      await expect(page.locator("#ws-tab-debrief")).toHaveAttribute("aria-selected", "true");
      await scan("debrief");
      await context.close();
      expect(failing, failing.join("\n")).toEqual([]);
    });
  }
}
