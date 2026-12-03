// The accessibility statement is an in-app route, #/accessibility, in the interface language only; the old
// /accessibility.html is a redirect to it.
import { expect, test } from "@playwright/test";

test("accessibility statement: English", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  await page.goto("/#/accessibility");
  await expect(page.getByRole("heading", { level: 1, name: "Accessibility statement" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Known limitations" })).toBeVisible();
  await expect(page.locator(".info-page")).toContainText("TODO: accessibility contact email");
  await expect(page.locator(".info-page")).not.toContainText("הצהרת נגישות");
});

test("accessibility statement: Hebrew", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("il.lang", "he"));
  await page.goto("/#/accessibility");
  await expect(page.getByRole("heading", { level: 1, name: "הצהרת נגישות" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "מגבלות ידועות" })).toBeVisible();
  await expect(page.locator(".info-page")).not.toContainText("Known limitations");
});

test("the old accessibility.html redirects into the app", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  await page.goto("/accessibility.html");
  await expect(page).toHaveURL(/\/#\/accessibility$/);
  await expect(page.getByRole("heading", { level: 1, name: "Accessibility statement" })).toBeVisible();
});
