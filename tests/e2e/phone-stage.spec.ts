// The case workspace on phones (#132, #218, #281): at 390px a segmented Question | Evidence | Commands | Hints control
// switches tabs, and a [input][Check] bar pinned to the bottom edge (the phone's answer dock) shows while the real
// answer field is off screen (another tab), answers through the same form, moves on in place after a solve and
// never covers a focused control; command rows show title and syntax and open for details (#214); the Evidence tab
// is the Explorer itself. Every test makes its own data through the API.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { adminHeaders, answerFor, approveAccount, randomUsername, scheduleToday } from "./support";

const CASE_ID = "ghost-in-the-network";
const PASSWORD = "e2e-password-123";

const ui = {
  bar: (p: Page) => p.getByRole("form", { name: "Answer this stage" }),
  barInput: (p: Page) => ui.bar(p).getByRole("textbox"),
  barCheck: (p: Page) => ui.bar(p).getByRole("button", { name: "Check" }),
  field: (p: Page) => p.locator("#stage .answer-form input"),
  tab: (p: Page, name: string) => p.getByRole("tablist", { name: "Case" }).getByRole("tab", { name: new RegExp(`^${name}`) }),
};

/** A signed-in player with Stage 1 active on today's case. */
async function onStageOne(page: Page, request: APIRequestContext, lang: "en" | "he" = "en"): Promise<void> {
  const username = randomUsername("phone");
  await scheduleToday(request, CASE_ID);
  expect((await request.post("/api/auth/register", { data: { username, password: PASSWORD } })).status()).toBe(201);
  await approveAccount(request, username);
  expect((await page.request.post("/api/auth/login", { data: { username, password: PASSWORD } })).status()).toBe(200);
  expect((await page.request.get(`/api/cases/${CASE_ID}/progress`)).status()).toBe(200);
  expect((await page.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  await page.addInitScript((l) => localStorage.setItem("il.lang", l), lang);
  await page.goto(`/#/case/${CASE_ID}`);
  await expect(ui.field(page)).toBeAttached();
}

test.describe("390px", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the pinned answer bar shows on the other panes, answers through the same form and never hides focus", async ({ page, request }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    await onStageOne(page, request);

    // The Question pane holds the real field: the bar stays out of the way.
    await expect(ui.tab(page, "Question")).toHaveAttribute("aria-selected", "true");
    await expect(ui.field(page)).toBeVisible();
    await expect(ui.bar(page)).toBeHidden();

    // On Commands the field is in a hidden pane: the bar is pinned to the bottom edge (#218).
    await ui.tab(page, "Commands").click();
    await expect(page).toHaveURL(/[?&]tab=commands/);
    await expect(ui.bar(page)).toBeVisible();
    await expect(ui.bar(page)).toBeInViewport();
    expect(await ui.bar(page).evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
    const barBox = await ui.bar(page).boundingBox();
    expect(barBox).not.toBeNull();
    if (barBox !== null) expect(844 - (barBox.y + barBox.height)).toBeLessThanOrEqual(16);

    // A focused control is never under the bar (WCAG 2.4.11): focus the last command row from the top of the page.
    await page.evaluate(() => document.querySelector(".app-content")?.scrollTo(0, 0));
    const last = page.locator(".ws-pane-commands .tool-list .cmd:not([hidden]) .cmd-sum").last();
    await last.focus();
    await expect(last).toBeFocused();
    const rowBox = await last.boundingBox();
    const barNow = await ui.bar(page).boundingBox();
    expect(rowBox !== null && barNow !== null && rowBox.y + rowBox.height <= barNow.y, `row ${JSON.stringify(rowBox)} vs bar ${JSON.stringify(barNow)}`).toBe(true);

    // Typing in the bar fills the real field (the same draft); a malformed answer is caught in the bar, for free.
    await ui.barInput(page).fill("not a time");
    await expect(ui.field(page)).toHaveValue("not a time");
    await ui.barCheck(page).click();
    await expect(ui.barInput(page)).toHaveAttribute("aria-invalid", "true");
    await expect(ui.bar(page)).toContainText(/nothing was charged/i);
    await expect(ui.barInput(page)).toBeFocused(); // focus stays in the bar, the page doesn't jump

    // Back on the Question pane the real field has the same draft, and the bar steps aside once focus leaves it.
    await ui.tab(page, "Question").click();
    await expect(ui.field(page)).toHaveValue("not a time");
    await expect(ui.bar(page)).toBeHidden();

    // The right answer from the bar on the Evidence tab solves the stage and moves on in place (#281): the same
    // tab, and the bar now answers Stage 2 and says Stage 1 was solved.
    await ui.tab(page, "Evidence").click();
    await expect(ui.bar(page)).toBeVisible();
    await ui.barInput(page).fill(answerFor(CASE_ID, "q1"));
    await ui.barInput(page).press("Enter");
    await expect(ui.bar(page)).toContainText(/Stage 1 solved/);
    await expect(ui.barInput(page)).toBeFocused();
    await expect(ui.barInput(page)).toHaveAccessibleName(/stage 2/);
    await expect(ui.tab(page, "Evidence")).toHaveAttribute("aria-selected", "true");
    expect(errors).toEqual([]);
  });

  test("command rows show title and syntax and open for details; Evidence leads into the Explorer", async ({ page, request }) => {
    await onStageOne(page, request);
    await ui.tab(page, "Commands").click();
    const row = page.locator(".ws-pane-commands .tool-list .cmd:not([hidden])").first();
    await expect(row.locator(".cmd-title")).toBeVisible();
    await expect(row.locator(".cmd-line")).toBeVisible();
    await expect(row.locator(".cmd-body")).toBeHidden();
    const summary = row.locator("summary");
    expect((await summary.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44); // a touch-sized row
    await summary.click();
    await expect(row).toHaveAttribute("open", "");
    await expect(row.locator(".cmd-body")).toBeVisible();
    await expect(row.locator(".btn-reveal")).toBeVisible();

    // The Evidence tab is the Explorer itself, with its files a tap away.
    await ui.tab(page, "Evidence").click();
    const evidence = page.getByRole("tabpanel", { name: /^Evidence/ });
    await expect(evidence.locator(".ex-files-btn")).toBeVisible();
    await expect(evidence.locator(".ex-toolbar")).toBeVisible();
    // the segments are touch-sized
    for (const tab of await page.getByRole("tablist", { name: "Case" }).getByRole("tab").all()) expect((await tab.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  test("Hebrew: the bar is right-to-left around an LTR answer field, with no horizontal overflow", async ({ page, request }) => {
    await onStageOne(page, request, "he");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.getByRole("tab", { name: /^פקודות/ }).click();
    await expect(page.getByRole("form", { name: "תשובה לשלב" })).toBeVisible();
    await expect(page.getByRole("form", { name: "תשובה לשלב" }).getByRole("textbox")).toHaveCSS("direction", "ltr");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test("desktop: no answer bar; command rows are one line each and start closed", async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await onStageOne(page, request);
  await expect(page.locator(".answer-bar")).toBeHidden();
  await page.getByRole("tablist", { name: "Case" }).getByRole("tab", { name: /^Commands/ }).click();
  await expect(page.locator(".answer-bar")).toBeHidden(); // the dock in the head answers above 640px
  const rows = page.locator(".ws-pane-commands .tool-list .cmd:not([hidden])");
  await expect(rows.first().locator(".cmd-body")).toBeHidden();
  // one shell switch for the list, no per-row tabs
  await expect(page.locator(".tool-list").getByRole("tab")).toHaveCount(0);
  await expect(page.locator(".ws-pane-commands").getByRole("radio", { name: "PowerShell", exact: true })).toHaveCount(1);
  for (const height of await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(height).toBeLessThan(64);
});

// A-01: a site announcement that arrives after the page is on screen docks at the bottom edge; on a phone it stacks
// above the answer bar instead of covering it, so the player can answer without dismissing it first.
for (const lang of ["en", "he"] as const) {
  test(`at 390px a late site announcement stacks above the answer bar, never over it (${lang})`, async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const before = await request.get("/api/admin/event", { headers: adminHeaders });
    expect(before.status()).toBe(200);
    const original = ((await before.json()) as { event: unknown }).event;
    const now = Date.now();
    const text = `e2e announcement over the answer bar ${now}, long enough to fold to one line on a phone`;
    const put = await request.put("/api/admin/event", {
      headers: adminHeaders,
      data: { name: "", startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now + 3_600_000).toISOString(), freezeAt: null, enforceWindow: false, announcement: { text, level: "info" } },
    });
    expect(put.status(), await put.text()).toBe(200);
    try {
      // the event answers late, so its announcement arrives on a painted page and docks
      await page.route("**/api/event", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });
      await onStageOne(page, request, lang);
      await page.evaluate((id) => (window.location.hash = `#/case/${id}?tab=evidence`), CASE_ID);
      const bar = page.locator(".answer-bar");
      await expect(bar).toBeVisible();
      const docked = page.locator(".announce-dock .announce");
      await expect(docked.locator(".banner-text-body")).toHaveText(text);
      const dockBox = await docked.boundingBox();
      const barBox = await bar.boundingBox();
      expect(dockBox !== null && barBox !== null && dockBox.y + dockBox.height <= barBox.y, `dock ${JSON.stringify(dockBox)} vs bar ${JSON.stringify(barBox)}`).toBe(true);
      // the answer field is the element under its own centre: nothing lies over it
      const input = page.locator(".answer-bar-input");
      expect(await input.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
      })).toBe(true);
      await input.fill("x");
      await expect(input).toHaveValue("x");
    } finally {
      await request.put("/api/admin/event", { headers: adminHeaders, data: original });
    }
  });
}
