// The case workspace's head and tabs (#213, #216, #281): one sticky head on every tab (the status line with the
// page's only h1, the stepper and the tab row), the APG tabs pattern (arrows, Home/End, RTL) with the tab in the
// URL, G then Q/E/C/H switching tabs unless "Shortcut keys" is off, "Costs so far", the Hints tab owning hints, and
// the player's class event. Every test makes its own data through the API (CI is unseeded).
import { expect, test, type Page } from "@playwright/test";
import { randomUsername, scheduleToday } from "./support";

const CASE_ID = "ghost-in-the-network";
const PASSWORD = "e2e-password-123";

const ui = {
  tablist: (p: Page) => p.getByRole("tablist", { name: "Case" }),
  tab: (p: Page, name: string) => ui.tablist(p).getByRole("tab", { name: new RegExp(`^${name}`) }),
  field: (p: Page) => p.locator(".ws-pane-question .answer-form input"),
  status: (p: Page) => p.locator("header.case-status"),
};

/** A new player on Stage 1 of today's case; `before` runs after sign-up, before the page opens. */
async function onStageOne(page: Page, opts: { lang?: "en" | "he"; before?: () => Promise<void>; hash?: string } = {}): Promise<void> {
  const username = randomUsername("bench");
  expect((await page.request.post("/api/auth/register", { data: { username, password: PASSWORD } })).status()).toBe(201);
  expect((await page.request.get(`/api/cases/${CASE_ID}/progress`)).status()).toBe(200);
  expect((await page.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  await opts.before?.();
  await page.addInitScript((l) => localStorage.setItem("il.lang", l), opts.lang ?? "en");
  await page.goto(`/#/case/${CASE_ID}${opts.hash ?? ""}`);
  await expect(ui.field(page)).toBeAttached();
}

/** A class with a live event, owned by the signed-in player. */
async function liveClassEvent(page: Page, name: string, night: string): Promise<void> {
  const created = await page.request.post("/api/classes", { data: { name } });
  expect(created.status(), await created.text()).toBe(201);
  const cls = ((await created.json()) as { class: { id: string } }).class;
  const now = Date.now();
  const patched = await page.request.patch(`/api/classes/${cls.id}`, {
    data: { event: { name: night, startsAt: new Date(now - 10 * 60_000).toISOString(), endsAt: new Date(now + 2 * 3600_000).toISOString(), freezeAt: null, announcement: null } },
  });
  expect(patched.status(), await patched.text()).toBe(200);
}

test.beforeEach(async ({ request }) => {
  await scheduleToday(request, CASE_ID);
});

test.describe("1280x800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the answer is above the fold, Need help points to the Hints tab, and the head has the only h1", async ({ page }) => {
    await onStageOne(page);
    const field = await ui.field(page).boundingBox();
    expect(field).not.toBeNull();
    if (field !== null) expect(field.y + field.height).toBeLessThan(800);
    // "Need help?" no longer sells hints in the Question tab: it opens the Hints tab (F5).
    const help = page.getByRole("group", { name: "Need help?" });
    await expect(help).toContainText("Hints (0 of 3 bought)");
    await expect(help.locator(".hint-trigger")).toHaveCount(0);
    await help.getByRole("button", { name: "Open Hints" }).click();
    await expect(ui.tab(page, "Hints")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".ws-pane-hints .hint-trigger")).toBeVisible();
    await expect(page.locator(".ws-pane-hints .reveal-trigger")).toBeVisible();

    await expect(page.locator("h1")).toHaveCount(1);
    await expect(ui.status(page).locator("h1")).toHaveText("Ghost in the Network");
    await expect(ui.status(page)).toContainText(/Stage 1 of 6/);
    const line = await ui.status(page).locator(".cs-line").boundingBox();
    expect(line?.height ?? 999).toBeLessThanOrEqual(48);
    // the head is the same on every tab
    for (const name of ["Evidence", "Commands", "Question"]) {
      await ui.tab(page, name).click();
      await expect(ui.status(page).locator("h1")).toHaveText("Ghost in the Network");
      await expect(page.getByRole("list", { name: "Investigation stages" })).toBeVisible();
    }

    // "Costs so far": a popover from lib/overlay.ts; Escape returns focus to its button.
    const costs = ui.status(page).getByRole("button", { name: "Costs so far" });
    await costs.click();
    await expect(page.getByRole("dialog", { name: "Costs so far" })).toContainText(/Nothing spent yet/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Costs so far" })).toBeHidden();
    await expect(costs).toBeFocused();
  });

  test("tabs: arrows, Home/End, the URL keeps the tab, and the tab shortcuts can be turned off", async ({ page }) => {
    await onStageOne(page);
    const question = ui.tab(page, "Question");
    await expect(question).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name: /^Question/ })).toBeVisible();
    // the debrief is shown, locked, and skipped by the arrows
    await expect(ui.tab(page, "Debrief")).toHaveAttribute("aria-disabled", "true");

    // One tab stop; arrows move and select (automatic activation).
    await question.focus();
    await page.keyboard.press("ArrowRight");
    await expect(ui.tab(page, "Evidence")).toBeFocused();
    await expect(ui.tab(page, "Evidence")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name: /^Evidence/ })).toBeVisible();
    await expect(page.getByRole("tabpanel", { name: /^Question/ })).toBeHidden();
    await expect(page).toHaveURL(/[?&]tab=evidence/);
    await page.keyboard.press("End");
    await expect(ui.tab(page, "Hints")).toBeFocused();
    await expect(page.getByRole("tabpanel", { name: /^Hints/ })).toContainText(/No hints bought/);
    await page.keyboard.press("ArrowRight"); // wraps, past the locked debrief
    await expect(question).toBeFocused();
    await page.keyboard.press("Home");
    await expect(question).toHaveAttribute("aria-selected", "true");
    await expect(ui.tablist(page).locator('[role="tab"][tabindex="0"]')).toHaveCount(1);

    // The tab in the URL survives a reload.
    await ui.tab(page, "Commands").click();
    await page.reload();
    await expect(ui.tab(page, "Commands")).toHaveAttribute("aria-selected", "true");

    // G then H shows the hints; not while typing in a field.
    await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
    await page.keyboard.press("g");
    await page.keyboard.press("h");
    await expect(ui.tab(page, "Hints")).toHaveAttribute("aria-selected", "true");
    await expect(ui.tab(page, "Hints")).toBeFocused();
    const dock = page.locator(".ws-dock input");
    await dock.focus();
    await page.keyboard.type("gc");
    await expect(ui.tab(page, "Hints")).toHaveAttribute("aria-selected", "true");
    await expect(dock).toHaveValue("gc");

    // Turned off in the display settings (WCAG 2.1.4): G then C does nothing.
    await page.evaluate(() => {
      const raw = localStorage.getItem("il.settings");
      const parsed: unknown = raw === null ? {} : JSON.parse(raw);
      localStorage.setItem("il.settings", JSON.stringify({ ...(typeof parsed === "object" && parsed !== null ? parsed : {}), keyShortcuts: false }));
    });
    await page.reload();
    await expect(ui.tab(page, "Hints")).toHaveAttribute("aria-selected", "true");
    await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
    await page.keyboard.press("g");
    await page.keyboard.press("c");
    await expect(ui.tab(page, "Hints")).toHaveAttribute("aria-selected", "true");
  });

  test("the Hints tab buys a hint, stays open and puts focus on it", async ({ page }) => {
    await onStageOne(page, { hash: "?tab=hints" });
    await page.locator(".ws-pane-hints .hint-trigger").click();
    await page.getByRole("alertdialog").getByRole("button", { name: /^yes, spend/i }).click();
    await expect(page.locator('.ws-pane-hints .hint[data-hint="0"]')).toBeFocused();
    await expect(ui.tab(page, "Hints")).toHaveAttribute("aria-selected", "true");
    await expect(ui.tab(page, "Hints")).toContainText("1/3");
    await expect(page).toHaveURL(/[?&]tab=hints/);
    // the penalty shows on the meter (Question tab) and in "Costs so far"
    await ui.tab(page, "Question").click();
    await expect(page.locator(".stage-meter .meter-item.is-minus")).toHaveCount(1);
    await expect(page.getByRole("group", { name: "Need help?" })).toContainText("Hints (1 of 3 bought)");
    await ui.status(page).getByRole("button", { name: "Costs so far" }).click();
    await expect(page.getByRole("dialog", { name: "Costs so far" })).toContainText(/1 of \d+ hints/);
  });

  test("the top bar shows the player's class event for this case, the status line no second clock (#283)", async ({ page }) => {
    await onStageOne(page, { before: () => liveClassEvent(page, "E2E bench class", "Bench night") });
    const chip = page.locator(".topbar .status-chip.is-class");
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("Class");
    await expect(chip).toContainText("Bench night");
    await expect(chip).toContainText(/ends in \d/);
    await expect(chip).toHaveAccessibleName(/E2E bench class/);
    await expect(ui.status(page).locator(".home-class-event")).toHaveCount(0);
    // the class is named once: the first visit's run choice card; after the choice, a status-line chip opens it (F6, #281)
    const card = page.getByRole("region", { name: "A class event is live on this case" });
    await expect(card).toContainText("E2E bench class");
    await expect(ui.status(page).locator(".cs-event-chip")).toHaveCount(0);
    await card.getByRole("button", { name: "Continue your own run" }).click();
    await expect(card).toHaveCount(0);
    await expect(ui.status(page).locator(".cs-event-chip")).toContainText("E2E bench class");
  });
});

test("Hebrew: the tabs run right to left (ArrowLeft is the next tab)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await onStageOne(page, { lang: "he" });
  const question = page.getByRole("tab", { name: /^שאלה/ });
  await question.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: /^ראיות/ })).toBeFocused();
  await expect(page.getByRole("tab", { name: /^ראיות/ })).toHaveAttribute("aria-selected", "true");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test.describe("phones (#275, #281)", () => {
  for (const width of [390, 360]) {
    test.describe(`${width}px`, () => {
      test.use({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });

      test("two rows, then four segments with Hints; the top bar names the event and nothing is cut off", async ({ page }) => {
        await onStageOne(page, { before: () => liveClassEvent(page, "E2E phone class", "Phone night") });
        const status = ui.status(page);
        // #283: the class event's clock is the top bar's chip, which keeps the event's name on phones
        await expect(page.locator(".topbar .status-chip.is-class .status-title")).toHaveText("Phone night");
        await expect(page.locator(".topbar .status-chip.is-class .status-title")).toBeVisible();
        const layout = await status.locator(".cs-line").evaluate((line) => ({
          clipped: [...line.querySelectorAll<HTMLElement>(".cs-item")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className),
          overflow: line.scrollWidth - line.clientWidth,
          height: line.getBoundingClientRect().height,
        }));
        expect(layout.clipped).toEqual([]);
        expect(layout.overflow).toBeLessThanOrEqual(0);
        expect(layout.height).toBeLessThanOrEqual(92); // two rows: the line, then the event chip (a 44px target)
        await expect(status.getByRole("button", { name: "Costs so far" })).toBeInViewport({ ratio: 1 });

        // the stepper is its own row, and the segments are Question, Evidence, Commands and Hints (44px each)
        const steps = await page.getByRole("list", { name: "Investigation stages" }).boundingBox();
        const tabs = await ui.tablist(page).boundingBox();
        expect(steps).not.toBeNull();
        expect(tabs).not.toBeNull();
        if (steps !== null && tabs !== null) expect(tabs.y).toBeGreaterThanOrEqual(steps.y + steps.height - 1);
        await expect(ui.tablist(page).getByRole("tab")).toHaveText([/^Question/, /^Evidence/, /^Commands/, /^Hints/]);
        for (const tab of await ui.tablist(page).getByRole("tab").all()) expect((await tab.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        await ui.tab(page, "Hints").click();
        await expect(page.locator(".ws-pane-hints .hint-trigger")).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      });
    });
  }
});
