// Admin tables (#241, #251): the audit log reads as sentences and pages past 100 rows, table sort and filters
// survive a reload through the hash, the classes list shows members, event, today's case and owner, and the
// schedule's time zone is a select.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { ADMIN_KEY, ADMIN_USERNAME, adminHeaders, randomUsername } from "./support";

const PASSWORD = "e2e-password-123";

async function signInAdmin(page: Page): Promise<void> {
  const res = await page.request.post("/api/auth/login", { data: { username: ADMIN_USERNAME, password: ADMIN_KEY } });
  expect(res.ok()).toBe(true);
}

async function signUpOn(request: APIRequestContext, prefix: string): Promise<{ id: string; username: string }> {
  const username = randomUsername(prefix);
  const res = await request.post("/api/auth/register", { data: { username, password: PASSWORD } });
  expect(res.status(), await res.text()).toBe(201);
  return { id: ((await res.json()) as { account: { id: string } }).account.id, username };
}

test("audit log: readable sentences, the code in the detail row, and Load older past 100 entries", async ({ page, request }) => {
  // Enough owner writes that the log has more than one page: hiding and showing one account on the board.
  const player = await signUpOn(request, "e2eaudit");
  for (let i = 0; i < 52; i++) {
    for (const hidden of [true, false]) {
      const res = await request.put(`/api/admin/accounts/${player.id}/board-visibility`, { headers: adminHeaders, data: { hidden } });
      expect(res.status(), await res.text()).toBe(200);
    }
  }
  const first = (await (await request.get("/api/admin/audit?limit=100", { headers: adminHeaders })).json()) as { entries: unknown[]; nextCursor: string | null };
  expect(first.entries).toHaveLength(100);
  expect(first.nextCursor).not.toBeNull();

  await signInAdmin(page);
  await page.goto("/#/admin?tab=audit");
  const table = page.locator("table.audit-table");
  await expect(table).toBeVisible();
  // A sentence naming the actor and the target, not a raw code.
  const row = table.locator("tbody tr", { hasText: `Site owner put ${player.username} back on the leaderboard` }).first();
  await expect(row).toBeVisible();
  await expect(table.locator("tbody")).not.toContainText("account.board-show");
  await row.locator(".audit-toggle").click();
  await expect(table.locator("tr.acct-detail .audit-detail")).toContainText("account.board-show");
  await expect(table.locator("tr.acct-detail .audit-detail")).toContainText(player.id);

  const status = page.locator(".audit-more-status");
  await expect(status).toHaveText("100 entries loaded");
  await page.getByRole("button", { name: "Load older entries" }).click();
  await expect(status).not.toHaveText("100 entries loaded");
  const loaded = Number((await status.textContent())?.match(/^([\d,]+)/)?.[1]?.replace(/,/g, ""));
  expect(loaded).toBeGreaterThan(100);
  expect(await table.locator("tbody > tr:not(.acct-detail)").count()).toBe(loaded);
});

test("tables: sort and filters live in the hash and survive a reload", async ({ page }) => {
  await signInAdmin(page);
  await page.goto("/#/admin?tab=accounts");
  const table = page.locator("table.acct-table");
  await expect(table).toBeVisible();
  // The kind filter and a header sort.
  const kind = page.locator("select[aria-label]").filter({ has: page.locator('option[value="guest"]') }).first();
  await kind.selectOption("user");
  await expect(page).toHaveURL(/users\.kind=user/);
  await table.locator('th[data-col="name"] .dt-sort').click();
  await expect(page).toHaveURL(/users\.sort=name%3Aasc/);
  await page.reload();
  await expect(page.locator("table.acct-table")).toBeVisible();
  await expect(page.locator("select[aria-label]").filter({ has: page.locator('option[value="guest"]') }).first()).toHaveValue("user");
  await expect(page.locator('table.acct-table th[data-col="name"]')).toHaveAttribute("aria-sort", "ascending");

  // The audit log's search, too.
  await page.goto("/#/admin?tab=audit");
  await page.getByRole("searchbox", { name: "Search the log" }).fill("leaderboard");
  await expect(page).toHaveURL(/audit\.q=leaderboard/);
  await page.reload();
  await expect(page.getByRole("searchbox", { name: "Search the log" })).toHaveValue("leaderboard");
});

test("classes list: members, today's case, the event, owner and status", async ({ page }) => {
  const owner = await signUpOn(page.request, "e2elist");
  const created = await page.request.post("/api/classes", { data: { name: `List ${owner.username}` } });
  expect(created.status(), await created.text()).toBe(201);
  await page.goto("/#/classes");
  const table = page.locator("table.classes-table");
  await expect(table).toBeVisible();
  for (const header of ["Class", "Role", "Members", "Today's case", "Event", "Owner", "Status"]) {
    await expect(table.locator("thead th", { hasText: header }).first()).toBeAttached();
  }
  const row = table.locator("tbody tr", { hasText: `List ${owner.username}` });
  await expect(row.locator("td.num")).toHaveText("1");
  await expect(row).toContainText(owner.username);
  await expect(row).toContainText("Active");
  // The members column sorts, and the sort is in the URL.
  await table.locator('th[data-col="members"] .dt-sort').click();
  await expect(page).toHaveURL(/classes\.sort=members%3Adesc/);
});

test("schedule: the time zone is a select with the saved zone first", async ({ page }) => {
  await signUpOn(page.request, "e2etz");
  const created = await page.request.post("/api/classes", { data: { name: "Time zone class" } });
  expect(created.status()).toBe(201);
  const id = ((await created.json()) as { class: { id: string; schedule?: { timezone: string } } }).class.id;
  await page.goto(`/#/class/${id}/manage?tab=schedule`);
  const tz = page.locator("select#sched-tz");
  await expect(tz).toBeVisible();
  const saved = await tz.inputValue();
  expect(await tz.locator("option").first().getAttribute("value")).toBe(saved);
  expect(await tz.locator("option").count()).toBeGreaterThan(100);
  const other = saved === "Europe/London" ? "Asia/Tokyo" : "Europe/London";
  await tz.selectOption(other);
  await page.locator("#sched-save").click();
  await expect.poll(async () => ((await (await page.request.get(`/api/classes/${id}`)).json()) as { class: { schedule?: { timezone: string } } }).class.schedule?.timezone).toBe(other);
});
