// The case workspace polish of #300, #286 and #287: the Question tab's side column above 1200px (the stage tip
// with "Open in Evidence" landing on the tip's file and filters, this stage's commands, the bought hints), the
// Explorer's time field left to right in Hebrew, 44px targets on a touch screen across the workspace, and a full
// title on every ellipsised item. Every test makes its own player through the API (CI is unseeded).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { TAGS } from "./a11y-support";
import { randomUsername, scheduleToday } from "./support";

const CASE_ID = "3am-outage";
const PASSWORD = "e2e-password-123";
// Stage 1's tip: "Open `nginx/access.log` and add a **regex** filter `" 5\d\d ` …"
const TIP_FILE = "nginx/access.log";
const TIP_FILTER = '" 5\\d\\d ';

/** A new player with setup done (Stage 1 active), optionally with Stage 1's first hint and Explorer tip bought. */
async function newPlayer(page: Page, opts: { lang?: "en" | "he"; hint?: boolean; tip?: boolean } = {}): Promise<void> {
  expect((await page.request.post("/api/auth/register", { data: { username: randomUsername("side"), password: PASSWORD } })).status()).toBe(201);
  expect((await page.request.get(`/api/cases/${CASE_ID}/progress`)).status()).toBe(200);
  expect((await page.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  if (opts.hint === true) expect((await page.request.post(`/api/cases/${CASE_ID}/hint`, { data: { questionId: "q1", expectedHint: 0 } })).status()).toBe(200);
  if (opts.tip !== false) expect((await page.request.post(`/api/cases/${CASE_ID}/reveal-tip`, { data: { questionId: "q1" } })).status()).toBe(200);
  await page.addInitScript((l) => localStorage.setItem("il.lang", l), opts.lang ?? "en");
}

const side = (p: Page) => p.locator("aside.q-side");
const card = (p: Page) => p.locator(".q-col");
const quick = (p: Page) => p.getByRole("textbox", { name: "Step 1 filter text" });

test.beforeEach(async ({ request }) => {
  await scheduleToday(request, CASE_ID);
});

test.describe("the Question tab's side column (#300)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("sits beside the card at 1440 with the tip, this stage's commands and the bought hint; axe is clean", async ({ page }) => {
    await newPlayer(page, { hint: true });
    await page.goto(`/#/case/${CASE_ID}?tab=question`);
    await expect(side(page)).toBeVisible();
    const c = await card(page).boundingBox();
    const s = await side(page).boundingBox();
    if (c === null || s === null) throw new Error("no card or side column");
    expect(s.x).toBeGreaterThanOrEqual(c.x + c.width); // beside, not under
    expect(c.width).toBeLessThanOrEqual(760 + 1); // the card keeps the reading column (--read)
    await expect(side(page).getByRole("button", { name: "Open in Evidence" })).toBeVisible();
    await expect(side(page).locator(".q-side-cmd").first()).toBeVisible();
    await expect(side(page).locator(".q-side-hints .hint")).toHaveCount(1);
    // only free text: a command row shows its syntax with placeholders, never a runnable command
    await expect(side(page).locator(".q-side-cmd-line").first()).toContainText("<");

    const results = await new AxeBuilder({ page }).include(".ws-pane-question").withTags(TAGS).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ") ?? ""}`)).toEqual([]);
  });

  test("Hebrew, dark: the side column mirrors to the card's left and axe is clean", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await newPlayer(page, { lang: "he", hint: true });
    await page.goto(`/#/case/${CASE_ID}?tab=question`);
    await expect(side(page)).toBeVisible();
    const c = await card(page).boundingBox();
    const s = await side(page).boundingBox();
    if (c === null || s === null) throw new Error("no card or side column");
    expect(s.x + s.width).toBeLessThanOrEqual(c.x);
    const results = await new AxeBuilder({ page }).include(".ws-pane-question").withTags(TAGS).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ") ?? ""}`)).toEqual([]);
  });

  test("a command row opens its row on the Commands tab", async ({ page }) => {
    await newPlayer(page);
    await page.goto(`/#/case/${CASE_ID}?tab=question`);
    const row = side(page).locator(".q-side-cmd").first();
    const tool = await row.getAttribute("data-tool");
    await row.click();
    await expect(page.locator("#ws-tab-commands")).toHaveAttribute("aria-selected", "true");
    const opened = page.locator(`details.cmd[data-tool="${tool ?? ""}"]`);
    await expect(opened).toHaveAttribute("open", "");
    await expect(opened.locator("summary")).toBeFocused();
  });

  test("Open in Evidence lands on the tip's file and filter, on a fresh and on a mounted Explorer", async ({ page }) => {
    await newPlayer(page);
    await page.goto(`/#/case/${CASE_ID}?tab=question`);
    await side(page).getByRole("button", { name: "Open in Evidence" }).click();
    await expect(page.locator("#ws-tab-evidence")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".ex-title")).toHaveText(TIP_FILE);
    await expect(quick(page)).toHaveValue(TIP_FILTER);
    await expect(page.getByRole("combobox", { name: "Step 1 filter type" })).toHaveValue("regex");
    await expect(page.locator(".ex-count")).toHaveText(/ of [\d,]+ lines?/, { timeout: 60_000 });
    await expect(page).toHaveURL(/f=nginx%2Faccess\.log/);

    // The Explorer stays mounted: another file and filter, then the tip again replaces both.
    await page.goto(`/#/case/${CASE_ID}?tab=evidence&f=deploys/deploys.log&q=ci:checkout`);
    await expect(page.locator(".ex-title")).toHaveText("deploys/deploys.log");
    await expect(quick(page)).toHaveValue("checkout");
    await page.locator("#ws-tab-question").click();
    await side(page).getByRole("button", { name: "Open in Evidence" }).click();
    await expect(page.locator(".ex-title")).toHaveText(TIP_FILE);
    await expect(quick(page)).toHaveValue(TIP_FILTER);
    await expect(page.getByRole("textbox", { name: "Step 2 filter text" })).toHaveCount(0);
  });

  test("the tip stays hidden until bought for 50 points", async ({ page }) => {
    await newPlayer(page, { tip: false });
    await page.goto(`/#/case/${CASE_ID}?tab=question`);
    const buy = side(page).getByRole("button", { name: "Show how to do it (−50 pts)" });
    await expect(buy).toBeVisible();
    await expect(side(page).locator(".q-side-tip")).not.toContainText(TIP_FILE);
    await buy.click();
    await page.getByRole("button", { name: "Yes, spend 50 pts" }).click();
    await expect(side(page).locator(".q-side-tip")).toContainText(TIP_FILE);
    await expect(side(page).getByRole("button", { name: "Open in Evidence" })).toBeVisible();
    await expect(buy).toHaveCount(0);
  });

  test("below 1200px the page keeps one column: the tip under the card, no commands or hints", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await newPlayer(page, { hint: true });
    await page.goto(`/#/case/${CASE_ID}?tab=question`);
    await expect(side(page).locator(".q-side-tip")).toBeVisible();
    await expect(side(page).locator(".q-side-cmds")).toBeHidden();
    await expect(side(page).locator(".q-side-hints")).toBeHidden();
    const c = await card(page).boundingBox();
    const s = await side(page).boundingBox();
    if (c === null || s === null) throw new Error("no card or side column");
    expect(s.y).toBeGreaterThanOrEqual(c.y + c.height);
  });
});

test("Hebrew: the Explorer's time field is left to right, its placeholder starts at its start (#286)", async ({ page }) => {
  await newPlayer(page, { lang: "he" });
  await page.goto(`/#/case/${CASE_ID}?tab=evidence`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const time = page.locator("#ex-time");
  await expect(time).toHaveAttribute("dir", "ltr");
  expect(await time.evaluate((el) => getComputedStyle(el).direction)).toBe("ltr");
  expect(await page.locator("#ex-year").evaluate((el) => getComputedStyle(el).direction)).toBe("ltr");
});

/**
 * Interactive elements in the case workspace whose target is under `min` px: an input counts its label (the label
 * is its target), and a hit-area ::after (the info dot's) counts too. Inline links inside a sentence are exempt
 * (WCAG 2.5.8's inline exception).
 */
async function smallTargets(page: Page, min: number): Promise<string[]> {
  return page.evaluate((limit) => {
    const out: string[] = [];
    const sel = "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=tab], [tabindex]:not([tabindex='-1'])";
    for (const el of document.querySelectorAll<HTMLElement>(`.case-ws :is(${sel})`)) {
      if (el.getClientRects().length === 0 || el.closest("[hidden]") !== null) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || el.closest(".visually-hidden") !== null) continue;
      if (el.tagName === "A" && style.display === "inline" && el.closest("p, li, .prose") !== null) continue;
      const r = el.getBoundingClientRect();
      let w = r.width;
      let h = r.height;
      const after = getComputedStyle(el, "::after");
      if (after.content !== "none" && after.position === "absolute") {
        w = Math.max(w, parseFloat(after.width) || 0);
        h = Math.max(h, parseFloat(after.height) || 0);
      }
      const label = el instanceof HTMLInputElement ? (el.closest("label") ?? (el.id !== "" ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null)) : null;
      if (label !== null) {
        const lr = label.getBoundingClientRect();
        w = Math.max(w, lr.width);
        h = Math.max(h, lr.height);
      }
      if (w < limit - 0.5 || h < limit - 0.5) out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join(".")} "${(el.textContent ?? "").trim().slice(0, 24)}" ${Math.round(w)}x${Math.round(h)}`);
    }
    return out;
  }, min);
}

for (const width of [390, 360, 1280]) {
  test.describe(`touch targets at ${width}px on a coarse pointer (#287)`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true, isMobile: width < 700 });

    test("nothing interactive in the case workspace is under 44px", async ({ page }) => {
      await newPlayer(page, { hint: true });
      const found: string[] = [];
      for (const tab of ["question", "evidence", "commands", "hints"]) {
        await page.goto(`/#/case/${CASE_ID}?tab=${tab}${tab === "evidence" ? `&f=${TIP_FILE}` : ""}`);
        await expect(page.locator(`#ws-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
        if (tab === "evidence") await expect(page.locator(".ex-count")).toHaveText(/ of [\d,]+ lines?/, { timeout: 60_000 });
        for (const s of await smallTargets(page, 44)) found.push(`${tab}: ${s}`);
      }
      expect(found).toEqual([]);
    });
  });
}

/** Elements cut off with an ellipsis that carry no full title (on themselves or the control they sit in). */
async function untitledEllipses(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(".case-ws *, #app-nav *")) {
      if (el.getClientRects().length === 0) continue;
      const s = getComputedStyle(el);
      if (s.textOverflow !== "ellipsis" || el.scrollWidth <= el.clientWidth + 1) continue;
      const titled = el.closest<HTMLElement>("[title]");
      if (titled === null || titled.title.trim() === "") out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join(".")} "${(el.textContent ?? "").trim().slice(0, 30)}"`);
    }
    return out;
  });
}

test("every ellipsised item in the workspace and the nav has its full text as a title (#287)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await newPlayer(page, { lang: "he" });
  const found: string[] = [];
  for (const tab of ["question", "commands", "evidence"]) {
    await page.goto(`/#/case/${CASE_ID}?tab=${tab}`);
    await expect(page.locator(`#ws-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
    for (const s of await untitledEllipses(page)) found.push(`${tab}: ${s}`);
  }
  // the command rows' syntax lines do ellipsise here, so the check above saw some
  expect(await page.locator(".ws-pane-commands .cmd-line[title]").count()).toBeGreaterThan(0);
  expect(found).toEqual([]);
});

test("every evidence file has docs: the Explorer's Docs sheet names the source and the fields (#311)", async ({ page }) => {
  await newPlayer(page);
  await page.goto(`/#/case/${CASE_ID}?tab=evidence&f=${encodeURIComponent(TIP_FILE)}`);
  await expect(page.locator(".ex-title")).toHaveText(TIP_FILE);
  await page.getByRole("button", { name: "Docs", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: `Docs: ${TIP_FILE}` });
  await expect(sheet.locator(".ev-doc-source")).not.toBeEmpty();
  await expect(sheet.locator(".ev-doc-fields tbody tr").first()).toBeVisible();
  // inside the viewport, no sideways scroll on the sheet itself (polled: the sheet slides in from the edge)
  await expect
    .poll(async () => {
      const box = await sheet.boundingBox();
      return box !== null && box.x >= 0 && box.x + box.width <= (page.viewportSize()?.width ?? 0) + 1;
    })
    .toBe(true);
});
