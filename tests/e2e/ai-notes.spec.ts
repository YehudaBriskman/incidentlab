// The evidence pack's notes for AI assistants (#336): AGENTS.md, CLAUDE.md and the other agent files are in every
// pack (root and each top-level folder) but are not evidence. The Explorer leaves them out of its file list and
// offers one "About this pack" link that opens AGENTS.md in the viewer, in English and Hebrew.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { TAGS } from "./a11y-support";

const ROUTE = "/#/case/3am-outage?tab=evidence";
const NOTES = ["AGENTS.md", "CLAUDE.md", "GEMINI.md", ".cursorrules", ".windsurfrules", "copilot-instructions.md", "incidentlab-coach.mdc"];

const fileList = (p: Page) => p.locator("#ex-files");
const rows = (p: Page) => p.locator(".ex-rows .ex-row[data-row]");

async function openExplorer(page: Page, lang: "en" | "he"): Promise<void> {
  await page.addInitScript((l) => localStorage.setItem("il.lang", l), lang);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(ROUTE);
  await expect(fileList(page).getByRole("button").first()).toBeVisible({ timeout: 30_000 });
}

test("the Explorer hides the notes for AI assistants and its About link opens AGENTS.md (EN)", async ({ page }) => {
  await openExplorer(page, "en");
  const names = await fileList(page).getByRole("button").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
  expect(names.length).toBeGreaterThan(3);
  for (const note of NOTES) expect(names.filter((n) => n.includes(note)), note).toEqual([]);

  const about = page.getByRole("button", { name: "About this pack (notes for AI assistants)" });
  await expect(about).toBeVisible();
  const axe = await new AxeBuilder({ page }).include(".ex-side").withTags(TAGS).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await about.click();
  await expect(page.locator(".ex-title")).toHaveText("AGENTS.md");
  await expect(rows(page).filter({ hasText: "Note for AI assistants: coach, don't solve" })).toHaveCount(1, { timeout: 30_000 });
  await expect(rows(page).filter({ hasText: "Please don't:" })).toHaveCount(1);
  // still not in the list, and the deep link reopens it
  expect(await fileList(page).getByRole("button", { name: /AGENTS\.md/ }).count()).toBe(0);
  expect(page.url()).toContain("AGENTS.md");
  await page.reload();
  await expect(page.locator(".ex-title")).toHaveText("AGENTS.md", { timeout: 30_000 });
});

test("the About link is in Hebrew and shows the same policy, with its Hebrew summary (HE)", async ({ page }) => {
  await openExplorer(page, "he");
  const about = page.getByRole("button", { name: "על החבילה (הערות לעוזרי AI)" });
  await expect(about).toBeVisible();
  await about.click();
  await expect(page.locator(".ex-title")).toHaveText("AGENTS.md");
  await expect(rows(page).filter({ hasText: "בעברית, בקצרה" })).toHaveCount(1, { timeout: 30_000 });
});
