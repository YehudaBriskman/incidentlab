// Loading and speed (#237, #244): while the API is slow a route shows its own skeleton (never a page-blocking
// "Loading…" card), keeps the signed-in frame from the last visit, and fills in without shifting the page; the
// remembered announcement holds its place from the first paint; a case link the pointer rests on is fetched ahead,
// so the click opens the case without asking for its content again. Every test makes its own data (CI is unseeded).
import { expect, test, type Page } from "@playwright/test";
import { adminHeaders, randomUsername } from "./support";

const PASSWORD = "e2e-password-123";
const SLOW_MS = 1500;

/** Collects layout shifts (no recent input) from the first paint on: read with `cls(page)`. */
async function watchShifts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as typeof window & { __cls?: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
        if (!shift.hadRecentInput) w.__cls = (w.__cls ?? 0) + shift.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}
const cls = (page: Page): Promise<number> => page.evaluate(() => (window as typeof window & { __cls?: number }).__cls ?? 0);

/** Every API answer arrives `ms` late (the request still reaches the server). */
async function slowApi(page: Page, ms = SLOW_MS): Promise<void> {
  await page.route("**/api/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue();
  });
}

/** A new player with no class: a returning visitor whose last visit left the hints, the frame and the snapshots. */
async function returningPlayer(page: Page): Promise<void> {
  expect((await page.request.post("/api/auth/register", { data: { username: randomUsername("load"), password: PASSWORD } })).status()).toBe(201);
  await page.goto("/#/home");
  await expect(page.locator(".home-case-row").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => [localStorage.getItem("il.frame"), localStorage.getItem("il.snap.catalog") !== null])).toEqual(["p", true]);
}

/** A public case the catalog lists (the first one). */
async function someCaseId(page: Page): Promise<string> {
  const res = await page.request.get("/api/cases");
  const { cases } = (await res.json()) as { cases: { en: { id: string } }[] };
  const id = cases[0]?.en.id;
  if (id === undefined) throw new Error("the catalog is empty");
  return id;
}

test("a slow case load shows the workspace skeleton, not a loading card, and fills in without shifting", async ({ page }) => {
  await returningPlayer(page);
  const caseId = await someCaseId(page);
  await watchShifts(page);
  await slowApi(page);
  await page.goto(`/#/case/${caseId}`);
  await page.reload(); // a cold load of the case link, with the last visit's storage

  const app = page.locator("#app");
  // The workspace's own layout while the content and the progress load: the case head and the stage card.
  await expect(app.locator(".sk-case-head").first()).toBeVisible();
  await expect(app.locator(".sk-stage").first()).toBeVisible();
  await expect(app).toHaveAttribute("aria-busy", "true");
  await expect(app.getByRole("status")).toHaveCount(1);
  await expect(app.locator(".center-card")).toHaveCount(0);
  // The signed-in frame from the last visit, not a flash of "Sign in" while /api/session is on its way.
  await expect(page.locator("header.topbar .account-signin")).toHaveCount(0);
  await expect(page.locator("#app-nav .nav-item-stats")).toBeVisible();

  // Then the case itself: its title, the stepper and the stage, with #app no longer busy.
  await expect(page.locator(".cs-title")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".ws-steps")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".ws-pane-question .sk-stage")).toHaveCount(0, { timeout: 20_000 });
  await expect(app).not.toHaveAttribute("aria-busy", "true");
  await page.waitForTimeout(500);
  expect(await cls(page)).toBeLessThan(0.05);
});

test("a slow home load fills in its own skeleton rows without shifting", async ({ page }) => {
  await returningPlayer(page);
  await watchShifts(page);
  await slowApi(page);
  await page.reload();
  await expect(page.locator(".home-row.is-skeleton").first()).toBeVisible();
  await expect(page.locator("#app .center-card")).toHaveCount(0);
  await expect(page.locator("header.topbar .account-signin")).toHaveCount(0);
  await expect(page.locator("#app-nav .nav-item-stats")).toBeVisible();
  await expect(page.locator(".home-case-row").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".home-row.is-skeleton")).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(500);
  expect(await cls(page)).toBeLessThan(0.05);
});

test("a fast route switch shows no skeleton at all", async ({ page }) => {
  await returningPlayer(page);
  const caseId = await someCaseId(page);
  // The case's code and content are in the caches after one visit: the next visit mounts within the 150 ms delay.
  await page.evaluate((id) => (window.location.hash = `#/case/${id}`), caseId);
  await expect(page.locator(".cs-title")).toBeVisible();
  await page.evaluate(() => (window.location.hash = "#/home"));
  await expect(page.locator(".home-case-row").first()).toBeVisible();
  const sawSkeleton = await page.evaluate(async (id) => {
    let seen = false;
    const observer = new MutationObserver(() => {
      const sk = document.querySelector("#app .sk");
      if (sk !== null && getComputedStyle(sk).visibility !== "hidden") seen = true;
    });
    observer.observe(document.getElementById("app") ?? document.body, { childList: true, subtree: true });
    window.location.hash = `#/case/${id}`;
    await new Promise((resolve) => setTimeout(resolve, 600));
    observer.disconnect();
    return seen;
  }, caseId);
  expect(sawSkeleton).toBe(false);
});

test("the remembered announcement holds its place in the first paint", async ({ page, request }) => {
  const before = await request.get("/api/admin/event", { headers: adminHeaders });
  expect(before.status()).toBe(200);
  const original = ((await before.json()) as { event: unknown }).event;
  const text = `e2e loading announcement ${Date.now()}, long enough to wrap on a phone screen`;
  const put = await request.put("/api/admin/event", {
    headers: adminHeaders,
    data: { name: "", startsAt: null, endsAt: null, freezeAt: null, enforceWindow: false, announcement: { text, level: "info" } },
  });
  expect(put.status(), await put.text()).toBe(200);
  try {
    const caseId = await someCaseId(page);
    // a case route folds the banner to one line (#228), and the held place folds with it
    for (const [width, hash] of [[1280, "#/leaderboard"], [390, "#/leaderboard"], [1280, `#/case/${caseId}`], [390, `#/case/${caseId}`]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/${hash}`);
      await page.reload(); // the app itself (the last pass left only the static first paint)
      await expect(page.locator(".announce .banner-text-body")).toHaveText(text); // fetched once, then remembered
      const live = await page.locator(".app-notice").boundingBox();
      // The static first paint alone (the app's code never arrives): the place is already taken, at the same size.
      await page.route("**/assets/index-*.js", (route) => route.abort());
      await page.reload();
      await expect(page.locator(".boot-notice")).toBeVisible();
      const still = await page.locator(".app-notice").boundingBox();
      expect(still?.height ?? 0).toBeGreaterThan(20);
      expect(Math.abs((still?.height ?? 0) - (live?.height ?? 0))).toBeLessThanOrEqual(2);
      await page.unroute("**/assets/index-*.js");
    }
    // A dismissed announcement holds no place: the first paint reads the app's own record of it (#228).
    await page.reload();
    await page.locator(".announce .banner-close").click();
    await expect(page.locator(".announce:not([hidden])")).toHaveCount(0);
    await page.route("**/assets/index-*.js", (route) => route.abort());
    await page.reload();
    await expect(page.locator(".boot-sk-case").first()).toBeAttached();
    await expect(page.locator(".boot-notice")).toBeHidden();
    await page.unroute("**/assets/index-*.js");
  } finally {
    await request.put("/api/admin/event", { headers: adminHeaders, data: original });
  }
});

test("an announcement the first paint can't show to this route holds no place", async ({ page, request }) => {
  const before = await request.get("/api/admin/event", { headers: adminHeaders });
  expect(before.status()).toBe(200);
  const original = ((await before.json()) as { event: unknown }).event;
  const caseId = await someCaseId(page);
  const base = { name: "", startsAt: null, endsAt: null, freezeAt: null, enforceWindow: false };
  const en = `e2e scoped announcement ${Date.now()}`;
  const he = "הודעה לבדיקת הציור הראשון";
  try {
    // scoped to one case: held on that case only, in the reader's language
    const put = await request.put("/api/admin/event", { headers: adminHeaders, data: { ...base, announcement: { text: en, textHe: he, level: "info", caseId } } });
    expect(put.status(), await put.text()).toBe(200);
    await page.goto(`/#/case/${caseId}`);
    await expect(page.locator(".announce .banner-text-body")).toHaveText(en); // fetched once, then remembered
    await page.route("**/assets/index-*.js", (route) => route.abort());
    await page.reload();
    await expect(page.locator(".boot-notice")).toBeVisible();
    await page.evaluate(() => localStorage.setItem("il.lang", "he"));
    await page.reload();
    await expect.poll(() => page.locator(".boot-notice .banner-text-body").evaluate((el) => getComputedStyle(el, "::before").content)).toContain(he);
    await page.goto("/#/leaderboard");
    await page.reload();
    await expect(page.locator(".boot-sk-page").first()).toBeAttached();
    await expect(page.locator(".boot-notice")).toBeHidden();
  } finally {
    await request.put("/api/admin/event", { headers: adminHeaders, data: original });
  }
});

test("a resting pointer on a case link fetches it ahead: the click opens the case without a content request", async ({ page }) => {
  await page.goto("/#/cases");
  const link = page.locator(".home-case-link").first();
  await expect(link).toBeVisible();
  const href = (await link.getAttribute("href")) ?? "";
  const caseId = decodeURIComponent(href.replace("#/case/", ""));
  const contentRequests: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes(`/api/cases/${encodeURIComponent(caseId)}/content`)) contentRequests.push(req.url());
  });
  const prefetched = page.waitForRequest((req) => req.url().includes(`/api/cases/${encodeURIComponent(caseId)}/content`));
  await link.hover();
  await prefetched;
  await page.waitForLoadState("networkidle");
  const before = contentRequests.length;
  expect(before).toBeGreaterThan(0);
  await link.click();
  await expect(page.locator(".cs-title")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(contentRequests.length).toBe(before); // the click asked for nothing the hover hadn't
  // never paid content or personal data ahead of a click
  expect(contentRequests.every((u) => !u.includes("/progress") && !u.includes("/hint"))).toBe(true);
});
