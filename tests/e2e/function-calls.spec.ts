// Function calls per signed-in route (#245), and the player's own fresh score on the boards.
//
// The budget is the legacy Netlify Free plan's function calls (docs/DATA.md), and every no-store /api route is one
// call however often it is asked. A player in two classes: the first load asks for the session, My stats and my
// classes once; moving between home, the catalog, My stats, the leaderboard, Classes and Settings within a minute
// asks for none of them again, and My stats reads the class boards without a class detail call per class.
//
// The boards are CDN-cached and a solve doesn't purge them, so right after a solve the cached board still shows the
// old score. The local server has no CDN: the test serves the pre-solve answer itself, the way the CDN would.
import { expect, test, type APIRequestContext, type Browser, type Page, type Response } from "@playwright/test";
import { answerFor, randomUsername, scheduleToday } from "./support";

const PASSWORD = "e2e-password-123";
const CASE_ID = "ghost-in-the-network";

/** Every /api response the page got, with whether a CDN could have answered it (public) or the function had to. */
function trackApi(page: Page): { readonly calls: string[]; readonly take: () => string[] } {
  const calls: string[] = [];
  page.on("response", (res: Response) => {
    const url = new URL(res.url());
    if (!url.pathname.startsWith("/api/")) return;
    const cache = res.headers()["cache-control"] ?? "";
    if (!cache.includes("public")) calls.push(`${res.request().method()} ${url.pathname}`);
  });
  return { calls, take: () => calls.splice(0) };
}

/** Lets the route's requests finish (the views load in parallel and nothing polls faster than 30 s). */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
}

async function register(request: APIRequestContext, prefix: string): Promise<string> {
  const username = randomUsername(prefix);
  const res = await request.post("/api/auth/register", { data: { username, password: PASSWORD } });
  expect(res.status(), await res.text()).toBe(201);
  return username;
}

/** Two classes owned by someone else, both joined by a new player (in their own browser context). */
async function playerInTwoClasses(browser: Browser, baseURL: string): Promise<{ classIds: string[]; codes: string[] }> {
  const owner = await browser.newContext({ baseURL });
  await register(owner.request, "e2ecallown");
  const classIds: string[] = [];
  const codes: string[] = [];
  for (const name of ["E2E calls A", "E2E calls B"]) {
    const res = await owner.request.post("/api/classes", { data: { name } });
    expect(res.status(), await res.text()).toBe(201);
    const body = (await res.json()) as { class: { id: string; admin: { joinCode: string } } };
    classIds.push(body.class.id);
    codes.push(body.class.admin.joinCode);
  }
  await owner.close();
  return { classIds, codes };
}

async function join(request: APIRequestContext, codes: readonly string[]): Promise<void> {
  for (const code of codes) expect((await request.post("/api/classes/join", { data: { code } })).status()).toBe(200);
}

test("a signed-in navigation asks for the session, stats and classes once", async ({ page, browser, baseURL }) => {
  const { classIds, codes } = await playerInTwoClasses(browser, baseURL ?? "");
  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  await register(page.request, "e2ecalls");
  await join(page.request, codes);
  const api = trackApi(page);

  await page.goto("/#/home");
  await expect(page.getByRole("region", { name: "Your classes" })).toContainText("E2E calls A");
  await settle(page);
  expect(api.take().sort()).toEqual(["GET /api/classes", "GET /api/me/stats", "GET /api/session"]);

  // Before #245: 1, 4, 0, 1, 1, 1 and 4 more function calls for these seven route changes.
  const seen: Record<string, string[]> = {};
  for (const route of ["#/cases", "#/me", "#/leaderboard", "#/classes", "#/settings", "#/home", "#/me"]) {
    await page.evaluate((hash) => (location.hash = hash), route);
    if (route === "#/me") await expect(page.locator(".stats-classes tbody tr")).toHaveCount(2);
    await settle(page);
    seen[route] = [...(seen[route] ?? []), ...api.take()];
  }
  expect(seen).toEqual({ "#/cases": [], "#/me": [], "#/leaderboard": [], "#/classes": [], "#/settings": [], "#/home": [] });

  // A class page still reads its own detail (one call): it's the page.
  await page.evaluate((hash) => (location.hash = hash), `#/class/${classIds[0] ?? ""}`);
  await expect(page.locator(".lb-page")).toBeVisible();
  await settle(page);
  expect(api.take()).toEqual([`GET /api/classes/${classIds[0] ?? ""}`]);

  // Coming back to the app within the minute (here from a static page) needs no session, stats or classes call.
  await page.goto("/accessibility.html");
  await page.goto("/#/home");
  await expect(page.getByRole("region", { name: "Your classes" })).toContainText("E2E calls A");
  await settle(page);
  expect(api.take()).toEqual([]);

  // A reload is a request for fresh data: it asks again.
  await page.reload();
  await expect(page.getByRole("region", { name: "Your classes" })).toContainText("E2E calls A");
  await settle(page);
  expect(api.take().sort()).toEqual(["GET /api/classes", "GET /api/me/stats", "GET /api/session"]);
});

test("a write is never hidden by the copy: a joined class and a solve show at once", async ({ page, browser, baseURL }) => {
  const { codes } = await playerInTwoClasses(browser, baseURL ?? "");
  await scheduleToday(page.request, CASE_ID);
  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  await register(page.request, "e2ecallw");
  await join(page.request, codes.slice(0, 1));
  const api = trackApi(page);
  await page.goto("/#/me");
  await expect(page.getByRole("region", { name: "Your stats start with your first stage" })).toBeVisible();
  await page.evaluate(() => (location.hash = "#/classes"));
  await expect(page.locator(".classes-list tbody tr")).toHaveCount(1);

  // Joining from the Classes page drops the copy: the list asks again and shows both.
  await page.locator("#class-code").fill(codes[1] ?? "");
  await page.locator(".classes-join form button[type=submit]").click();
  await expect(page.locator(".classes-list tbody tr")).toHaveCount(2);

  // My stats again within the minute: no call. After a solve from the case page: asked again.
  await settle(page);
  api.take();
  await page.evaluate(() => (location.hash = "#/me"));
  await expect(page.locator(".stats-classes tbody tr")).toHaveCount(2);
  await settle(page);
  expect(api.take()).toEqual([]);
  expect((await page.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  await page.goto(`/#/case/${CASE_ID}`);
  const input = page.locator(".answer-form input");
  await input.fill(answerFor(CASE_ID, "q1"));
  await page.getByRole("button", { name: /check answer/i }).click();
  await expect(page.locator(".result-title")).toBeVisible();
  await settle(page);
  api.take();
  await page.evaluate(() => (location.hash = "#/me"));
  await expect(page.locator(".stat-tile").filter({ hasText: "Total score" })).toBeVisible();
  await settle(page);
  expect(api.take()).toContain("GET /api/me/stats");
});

test("after a solve, the player's own row shows the new score on the cached boards, then the server's", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  await scheduleToday(page.request, CASE_ID);
  const { classIds, codes } = await playerInTwoClasses(browser, baseURL ?? "");
  const classId = classIds[0] ?? "";
  const play = (request: APIRequestContext, q: string) => request.post(`/api/cases/${CASE_ID}/answer`, { data: { questionId: q, answer: answerFor(CASE_ID, q) } });

  // A rival in the class solves first, so the player's solve carries no first blood on either board.
  const rival = await browser.newContext({ baseURL });
  await register(rival.request, "e2erival");
  await join(rival.request, codes.slice(0, 1));
  expect((await rival.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  for (const q of ["q1", "q2"]) expect((await play(rival.request, q)).status()).toBe(200);
  await rival.close();

  await page.addInitScript(() => localStorage.setItem("il.lang", "en"));
  const username = await register(page.request, "e2efresh");
  await join(page.request, codes.slice(0, 1));
  expect((await page.request.put("/api/me/board", { data: { show: true } })).status()).toBe(200);
  expect((await page.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  expect((await play(page.request, "q1")).status()).toBe(200);

  // Stand in for the CDN: while `stale`, each board URL gets the answer it had before the solve.
  let stale = false;
  const cached = new Map<string, string>();
  await page.route(/\/api\/(leaderboard|classboard\/)/, async (route) => {
    const key = route.request().url();
    const kept = cached.get(key);
    if (stale && kept !== undefined) return route.fulfill({ status: 200, contentType: "application/json", body: kept });
    const res = await route.fetch();
    const body = await res.text();
    cached.set(key, body);
    return route.fulfill({ response: res, body });
  });

  const myRow = (p: Page) => p.locator(".lb-table tr.is-me");
  await page.goto("/#/leaderboard");
  await expect(myRow(page)).toBeVisible();
  const before = Number((await myRow(page).locator(".lb-score").textContent())?.replace(/\D/g, ""));
  await page.evaluate((hash) => (location.hash = hash), `#/class/${classId}`);
  await expect(myRow(page)).toBeVisible();
  stale = true;

  // Solve q2 in the case page.
  await page.goto(`/#/case/${CASE_ID}`);
  await page.locator(".answer-form input").fill(answerFor(CASE_ID, "q2"));
  await page.getByRole("button", { name: /check answer/i }).click();
  await expect(page.locator(".result-title")).toBeVisible();

  // What the boards say once they catch up (read past the stand-in CDN).
  type Board = { entries: { username: string; score: number }[] };
  const scoreOn = async (path: string): Promise<number> => ((await (await page.request.get(path)).json()) as Board).entries.find((e) => e.username === username)?.score ?? -1;
  const detail = (await (await page.request.get(`/api/classes/${classId}`)).json()) as { class: { boardToken: string } };
  const globalScore = await scoreOn("/api/leaderboard");
  const classScore = await scoreOn(`/api/classboard/${detail.class.boardToken}`);
  expect(globalScore).toBeGreaterThan(before);

  // The cached global board: the row already shows the new score, marked "updating…".
  await page.evaluate(() => (location.hash = "#/leaderboard"));
  await expect(myRow(page).locator(".lb-updating")).toHaveText("updating…");
  await expect(myRow(page).locator(".lb-score")).toHaveText(String(globalScore));
  // The cached class board, the same.
  await page.evaluate((hash) => (location.hash = hash), `#/class/${classId}`);
  await expect(myRow(page).locator(".lb-updating")).toHaveText("updating…");
  await expect(myRow(page).locator(".lb-score")).toHaveText(String(classScore));

  // The next answer generated after the solve agrees: the mark goes, the number stays.
  stale = false;
  await page.evaluate(() => (location.hash = "#/leaderboard"));
  await expect(myRow(page).locator(".lb-score")).toHaveText(String(globalScore));
  await expect(myRow(page).locator(".lb-updating")).toHaveCount(0);
  await page.evaluate((hash) => (location.hash = hash), `#/class/${classId}`);
  await expect(myRow(page).locator(".lb-score")).toHaveText(String(classScore));
  await expect(myRow(page).locator(".lb-updating")).toHaveCount(0);
});
