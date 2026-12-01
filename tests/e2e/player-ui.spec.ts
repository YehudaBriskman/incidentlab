// Player UI locks: 44px touch targets on coarse pointers (#126), no home layout shift at 390px (#124), the
// "not you? switch" link asks before it signs out (#134) and the skip link stays hidden at 200% text (#136).
import { expect, test, type Page } from "@playwright/test";
import { approveAccount, randomUsername } from "./support";

const CASE_ID = "who-deleted-prod";
const PASSWORD = "e2e-password-123";

async function signedInPlayer(page: Page, prefix: string): Promise<string> {
  const username = randomUsername(prefix);
  const reg = await page.request.post("/api/auth/register", { data: { username, password: PASSWORD } });
  expect(reg.status(), await reg.text()).toBe(201);
  await approveAccount(page.request, username);
  const login = await page.request.post("/api/auth/login", { data: { username, password: PASSWORD } });
  expect(login.status()).toBe(200);
  return username;
}

test.describe("phone with touch (390x844)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("case page: small buttons are 44px tall on a coarse pointer", async ({ page }) => {
    await signedInPlayer(page, "touch");
    await page.goto(`/#/case/${CASE_ID}`);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    const costs = page.locator(".case-status .btn-sm"); // "Costs so far" in the status line (#216)
    await expect(costs).toBeVisible();
    const box = await costs.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  test("landing, signed out: cumulative layout shift stays under 0.1 while the API is slow", async ({ page }) => {
    // Production answers in about a second; the local server in a few milliseconds. Hold every API call back so
    // the late answers (who is signed in, today's case, the catalog) land after the first paint, as they do there.
    await page.route("**/api/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.continue();
    });
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
          if (!shift.hadRecentInput) w.__cls += shift.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    // the landing (#279): the static hero, then the cases arrive below it
    await page.goto("/#/");
    await expect(page.locator(".lp-hero")).toBeVisible();
    await expect(page.locator(".lp-case:not(.is-skeleton)").first()).toBeVisible();
    await expect(page.locator(".lp-proof")).not.toBeEmpty();
    await page.waitForTimeout(500); // let the last answer's redraw settle
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect(cls).toBeLessThan(0.1);
  });
});

test("case page: \"not you? switch\" asks before it signs out", async ({ page }) => {
  await signedInPlayer(page, "switch");
  await page.goto(`/#/case/${CASE_ID}`);
  const link = page.getByRole("button", { name: "not you? switch" });

  await link.click();
  const prompt = page.getByRole("alertdialog");
  await expect(prompt).toContainText(/progress is saved/i);
  await prompt.getByRole("button", { name: /cancel/i }).click();
  await expect(prompt).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`#/case/${CASE_ID}(\\?tab=\\w+)?$`));
  expect((await page.request.get("/api/me")).status(), "still signed in after Cancel").toBe(200);

  await link.click();
  await page.getByRole("alertdialog").getByRole("button", { name: /^sign out$/i }).click();
  await expect(page).toHaveURL(/#\/login$/);
});

test("skip link stays off screen at 200% text and shows on focus", async ({ page }) => {
  await page.goto("/#/");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const skip = page.locator(".skip-link");
  const hidden = await skip.boundingBox();
  expect((hidden?.y ?? 0) + (hidden?.height ?? 0)).toBeLessThanOrEqual(0);
  await skip.focus();
  const shown = await skip.boundingBox();
  expect(shown?.y ?? -1).toBeGreaterThanOrEqual(0);
});

test.describe("skip link in Hebrew", () => {
  test.use({ locale: "he-IL" });
  test("leaves no edge at the top of the page", async ({ page }) => {
    await page.goto("/#/");
    await expect(page.locator("html")).toHaveAttribute("lang", "he");
    const box = await page.locator(".skip-link").boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan(0);
  });
});
