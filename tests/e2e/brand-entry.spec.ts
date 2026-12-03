// The branded entry (#332): the first-run welcome after a sign-up made with the form (once, skippable), the
// branded 404 with its ways back, the install row that only a real install prompt shows, and the browser chrome's
// colour following a theme chosen against the system.
import { expect, test } from "@playwright/test";
import { randomUsername } from "./support";

test("a sign-up made with the form shows the welcome once, after the recovery code; Skip closes it for good", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  await page.goto("/#/signup");
  await page.locator("#auth-username").fill(randomUsername("e2ewelcome"));
  await page.locator("#auth-password").fill("e2e-password-123");
  await page.locator("form.gate button[type=submit]").click();
  await page.getByRole("button", { name: /i've saved it, continue/i }).click();
  await expect(page).toHaveURL(/#\/home$/);
  const welcome = page.getByRole("dialog", { name: "Welcome to IncidentLab" });
  await expect(welcome).toBeVisible();
  await expect(welcome.getByRole("button", { name: "Start investigating" })).toBeFocused();
  // the primer goes to the spoiler-free file on GitHub, in a new tab
  const primer = welcome.getByRole("link", { name: /primer: who deleted prod/i });
  await expect(primer).toHaveAttribute("href", /\/docs\/primers\/who-deleted-prod\.md$/);
  await expect(primer).toHaveAttribute("target", "_blank");
  await welcome.getByRole("button", { name: "Skip" }).click();
  await expect(welcome).toBeHidden();
  await page.reload();
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("signing in never shows the welcome", async ({ page }) => {
  const username = randomUsername("e2enowelcome");
  expect((await page.request.post("/api/auth/register", { data: { username, password: "e2e-password-123", elapsedMs: 5000 } })).status()).toBe(201);
  await page.goto("/#/home");
  await expect(page.locator("main h1").first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the 404 is branded and has its ways back, Home among them", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  await page.goto("/#/no-such-page");
  const card = page.locator(".not-found.error-card");
  await expect(card).toBeVisible();
  await expect(card.locator(".error-card-mark svg.brand-mark")).toHaveCount(1);
  await expect(card.getByText("Not every line leads somewhere.")).toBeVisible();
  await card.getByRole("link", { name: "Go to Home" }).click();
  await expect(page).toHaveURL(/#\/home$/);
});

test("Settings > Display offers Install only while the browser holds an install prompt", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  await page.goto("/#/settings/display");
  const row = page.getByTestId("install-app");
  await expect(row).toBeHidden();
  // a stand-in for Chromium's BeforeInstallPromptEvent
  await page.evaluate(() => {
    const ev = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: () => Promise.resolve(),
      userChoice: Promise.resolve({ outcome: "dismissed" }),
    });
    window.dispatchEvent(ev);
  });
  await expect(row.getByRole("button", { name: "Install" })).toBeVisible();
  await row.getByRole("button", { name: "Install" }).click();
  await expect(row).toBeHidden(); // a prompt is used once
});

test("a theme chosen against the system's sets the browser chrome colour before first paint", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "light" });
  await context.addInitScript(() => localStorage.setItem("il.settings", JSON.stringify({ theme: "dark" })));
  const page = await context.newPage();
  await page.goto("/#/about");
  await expect(page.locator('meta[name="theme-color"][data-media*="dark"]')).toHaveAttribute("media", "all");
  await expect(page.locator('meta[name="theme-color"][data-media*="light"]')).toHaveAttribute("media", "not all");
  await context.close();
});
