// The class UI (#182) end to end in the browser: create a class, copy its join link, join through #/join/<code>,
// assigned cases and an event window from Manage, a solve on the embedded class board and on the projector,
// approval mode (a request, then approve) and the class limit on the 4th class.
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { answerFor, randomUsername } from "./support";

const PASSWORD = "e2e-password-123";
const CASE_ID = "3am-outage";

/** A signed-in player in a fresh browser context (cookie set through the API, then the page uses it). */
async function signedIn(browser: Browser, prefix: string): Promise<{ context: BrowserContext; page: Page; username: string }> {
  const context = await browser.newContext();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  const username = randomUsername(prefix);
  const res = await page.request.post("/api/auth/register", { data: { username, password: PASSWORD } });
  expect(res.status(), await res.text()).toBe(201);
  return { context, page, username };
}

test("classes: create, share the link, join, assign cases and an event, solve, board, projector, approval, limit", async ({ browser }) => {
  test.setTimeout(150_000);
  const owner = await signedIn(browser, "e2euio");
  const member = await signedIn(browser, "e2euim");
  const asker = await signedIn(browser, "e2euia");

  // The owner creates a class from #/classes: the dialog lands on its management page.
  await owner.page.goto("/#/classes");
  await expect(owner.page.getByRole("heading", { level: 1, name: "Classes" })).toBeVisible();
  await owner.page.getByRole("button", { name: "Create class" }).click();
  const dialog = owner.page.getByRole("dialog", { name: "Create a class" });
  await dialog.getByLabel("Class name").fill("E2E UI class");
  await dialog.getByRole("button", { name: "Create class" }).click();
  await expect(owner.page).toHaveURL(/#\/class\/[0-9A-Za-z]{12}\/manage/);
  await expect(owner.page.locator(".admin-title")).toHaveText("E2E UI class");
  const classId = /#\/class\/([0-9A-Za-z]{12})\//.exec(owner.page.url())?.[1] ?? "";

  // Settings: copy the join link.
  await owner.page.locator(".nav-sub").getByRole("link", { name: "Settings" }).click();
  await owner.page.getByRole("button", { name: "Copy link" }).click();
  const link = await owner.page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#\/join\/[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  const code = link.split("/join/")[1] ?? "";

  // A second player opens the link: it names the class and its owner, and one click joins (#226).
  await member.page.goto(`/#/join/${code}`);
  await expect(member.page.getByRole("heading", { level: 1, name: "E2E UI class" })).toBeVisible();
  await expect(member.page.locator(".join-invite-meta")).toContainText(owner.username);
  await expect(member.page.locator(".join-as")).toContainText(member.username);
  await member.page.getByRole("button", { name: "Join this class" }).click();
  await expect(member.page.getByRole("heading", { name: "You joined E2E UI class" })).toBeVisible();
  await expect(member.page.getByRole("link", { name: "Start playing" })).toHaveAttribute("href", /^#\/case\//);
  await member.page.getByRole("link", { name: "Open the class" }).click();
  await expect(member.page.getByRole("heading", { level: 1, name: "E2E UI class" })).toBeVisible();
  await expect(member.page.getByRole("heading", { name: "Class board" })).toBeVisible();

  // The owner assigns a case and opens an event window from Manage.
  await owner.page.locator(".nav-sub").getByRole("link", { name: "Cases" }).click();
  await owner.page.locator(`#class-case-${CASE_ID}`).check();
  await owner.page.getByRole("button", { name: "Save" }).click();
  await expect(owner.page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await owner.page.locator(".nav-sub").getByRole("link", { name: "Event" }).click();
  await owner.page.getByRole("button", { name: "Start now (60 min)" }).click();
  await expect(owner.page.locator("#admin-panel-event, #class-panel-event").getByText(/Live/).first()).toBeVisible();
  await expect.poll(async () => {
    const res = await owner.page.request.get(`/api/classes/${classId}`);
    const body = (await res.json()) as { class: { caseIds?: string[]; event?: { startsAt: string | null; endsAt: string | null } } };
    return [body.class.caseIds, body.class.event?.startsAt !== null, body.class.event?.endsAt !== null];
  }).toEqual([[CASE_ID], true, true]);

  // The member solves a stage; the class page lists the case and the board shows them.
  expect((await member.page.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  const solved = await member.page.request.post(`/api/cases/${CASE_ID}/answer`, { data: { questionId: "q1", answer: answerFor(CASE_ID, "q1") } });
  expect(((await solved.json()) as { correct: boolean }).correct).toBe(true);
  await member.page.reload();
  await expect(member.page.getByRole("heading", { name: "Assigned cases" })).toBeVisible();
  await expect(member.page.locator(".class-case-list")).toContainText("The 3 AM Outage");
  const boardRow = member.page.locator(".class-board .lb-table tbody tr").filter({ hasText: member.username });
  await expect(boardRow).toBeVisible({ timeout: 20_000 });

  // The projector: the board URL in big-screen mode, without any session.
  const projectorHref = await member.page.getByRole("link", { name: "Projector", exact: true }).getAttribute("href");
  expect(projectorHref).toMatch(/^#\/classboard\/.+\?projector=1$/);
  const room = await browser.newContext();
  const screen = await room.newPage();
  await screen.goto(`/${projectorHref ?? ""}`);
  await expect(screen.locator(".lb-page.is-projector")).toBeVisible();
  await expect(screen.getByRole("heading", { level: 1, name: "E2E UI class" })).toBeVisible();
  await expect(screen.locator(".lb-table")).toContainText(member.username);
  await room.close();

  // Approval mode: a request waits until the owner approves it.
  await owner.page.locator(".nav-sub").getByRole("link", { name: "Settings" }).click();
  await owner.page.getByLabel("A class admin approves each request").check();
  await expect(owner.page.getByText("Join mode saved.")).toBeVisible();
  await asker.page.goto(`/#/join/${code}`);
  await asker.page.getByRole("button", { name: "Join this class" }).click();
  // Not a dead end (#226): it says what happens next, and playing is the next step.
  await expect(asker.page.getByRole("heading", { name: "Waiting for approval" })).toBeVisible();
  await expect(asker.page.locator(".class-note")).toContainText("You'll see the class on your home page");
  await expect(asker.page.getByRole("link", { name: "Start playing meanwhile" })).toBeVisible();
  await owner.page.locator(".nav-sub").getByRole("link", { name: "Members" }).click();
  const request = owner.page.locator(".class-request").filter({ hasText: asker.username });
  await expect(request).toBeVisible();
  await request.getByRole("button", { name: "Approve" }).click();
  await expect(request).toHaveCount(0);
  await expect(owner.page.locator(".class-members-table, .acct-cards").getByText(asker.username)).toBeVisible();
  await asker.page.goto(`/#/class/${classId}`);
  await expect(asker.page.getByRole("heading", { name: "Class board" })).toBeVisible();

  // The class limit: two more classes, then the 4th says how many one may own.
  for (const name of ["E2E second", "E2E third"]) expect((await owner.page.request.post("/api/classes", { data: { name } })).status()).toBe(201);
  await owner.page.goto("/#/classes");
  await expect(owner.page.locator(".classes-table")).toContainText("E2E third");
  await owner.page.getByRole("button", { name: "Create class" }).click();
  const again = owner.page.getByRole("dialog", { name: "Create a class" });
  await again.getByLabel("Class name").fill("E2E fourth");
  await again.getByRole("button", { name: "Create class" }).click();
  await expect(again.getByText("You already own 3 active classes")).toBeVisible();

  for (const p of [owner, member, asker]) await p.context.close();
});

test("classes: guests see the upgrade note and visitors the sign-in links", async ({ browser }) => {
  const visitor = await browser.newContext();
  const page = await visitor.newPage();
  await page.goto("/#/classes");
  await expect(page.getByRole("heading", { name: "Sign in to see your classes" })).toBeVisible();
  await expect(page.locator(".class-note").getByRole("link", { name: "Sign in" })).toBeVisible();
  expect((await page.request.post("/api/guest", { data: {} })).status()).toBe(201);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Create an account to join classes" })).toBeVisible();
  await page.locator(".class-note").getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("dialog", { name: "Create your account" })).toBeVisible();
  await visitor.close();
});

/** A class made through the API by a fresh signed-in owner: its id, join code and owner's username. */
async function apiClass(browser: Browser, name: string): Promise<{ owner: BrowserContext; ownerName: string; id: string; code: string }> {
  const owner = await signedIn(browser, "e2euco");
  const res = await owner.page.request.post("/api/classes", { data: { name } });
  expect(res.status(), await res.text()).toBe(201);
  const body = (await res.json()) as { class: { id: string; admin?: { joinCode: string } } };
  return { owner: owner.context, ownerName: owner.username, id: body.class.id, code: body.class.admin?.joinCode ?? "" };
}

test("a guest upgrading on a join link keeps the recovery code until it is acknowledged (#205)", async ({ browser }) => {
  const cls = await apiClass(browser, "E2E recovery class");
  const context = await browser.newContext();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  expect((await page.request.post("/api/guest", { data: {} })).status()).toBe(201);
  await page.goto(`/#/join/${cls.code}`);
  await page.locator(".class-note").getByRole("button", { name: "Create account" }).click();
  const dialog = page.getByRole("dialog", { name: "Create your account" });
  await dialog.getByLabel(/username/i).fill(randomUsername("e2eucg"));
  await dialog.getByLabel(/^password$/i).fill(PASSWORD);
  await dialog.getByRole("button", { name: /create account/i }).click();
  const code = dialog.getByTestId("recovery-code");
  await expect(code).toBeVisible();

  // The upgrade re-renders the join route under the dialog (it joins the class now); the code stays.
  await expect.poll(async () => JSON.stringify(await (await page.request.get("/api/classes")).json()), { timeout: 10_000 }).toContain(cls.id);
  await page.waitForTimeout(1_000);
  await expect(code).toBeVisible();

  // Escape and × without Copy or Download ask first; "Show the code" keeps it open.
  const ask = page.getByRole("alertdialog", { name: "Did you save your recovery code?" });
  await page.keyboard.press("Escape");
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Show the code" }).click();
  await expect(ask).toBeHidden();
  await expect(code).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Show the code" }).click();
  await expect(code).toBeVisible();

  // Once copied, Escape closes without asking.
  await dialog.getByRole("button", { name: "Copy code" }).click();
  await expect(page.locator(".toast-host .toast").filter({ hasText: "Recovery code copied." })).toBeVisible();
  await dialog.getByTestId("recovery-code").click(); // focus back inside the dialog, off the toast
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  await expect(dialog).toBeHidden();
  await context.close();
  await cls.owner.close();
});

test("a visitor's join link leads with sign-up, carries the code without asking for it, and ends joined (#204, #226)", async ({ browser }) => {
  const cls = await apiClass(browser, "E2E sign-up class");
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/#/join/${cls.code}`);
  // The page names the class and its owner once; "Join a class" is not repeated in the page.
  await expect(page.getByRole("heading", { level: 1, name: "E2E sign-up class" })).toBeVisible();
  await expect(page.locator(".join-invite-meta")).toContainText(cls.ownerName);
  await expect(page.locator(".join-code")).toHaveText(cls.code);
  await expect(page.locator("#app").getByText("Join a class", { exact: true })).toHaveCount(0);
  const form = page.locator("form.gate");
  await expect(form.getByRole("heading", { level: 2, name: "Create an account to join" })).toBeVisible();
  await expect(page.getByLabel("Class code (optional)")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Already have an account? Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play as a guest first" })).toBeVisible();
  await page.locator("#auth-username").fill(randomUsername("e2eucs"));
  await page.locator("#auth-password").fill(PASSWORD);
  await form.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: /i've saved it, continue/i }).click();
  await expect(page.getByRole("heading", { name: "You joined E2E sign-up class" })).toBeVisible();
  await expect(page).toHaveURL(/#\/join\//);
  await page.getByRole("link", { name: "Open the class" }).click();
  await expect(page).toHaveURL(new RegExp(`#/class/${cls.id}$`));
  await expect(page.getByRole("heading", { level: 1, name: "E2E sign-up class" })).toBeVisible();
  await context.close();
  await cls.owner.close();
});

test("an unknown join code says so on the landing (#226)", async ({ page }) => {
  await page.goto("/#/join/ZZZZZ-ZZZZZ");
  await expect(page.getByRole("heading", { level: 1, name: "Join a class" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No class has this code" })).toBeVisible();
  await expect(page.locator("form.gate")).toHaveCount(0);
});

test("a visitor plays as a guest first from the join link and joins when creating the account (#226)", async ({ browser }) => {
  const cls = await apiClass(browser, "E2E guest-first class");
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/#/join/${cls.code}`);
  await page.getByRole("button", { name: "Play as a guest first" }).click();
  await expect(page).toHaveURL(/#\/case\//);
  const banner = page.getByRole("region", { name: /guest mode/i });
  await expect(banner).toContainText("only in this browser");
  await banner.getByRole("button", { name: "Create account" }).click();
  const dialog = page.getByRole("dialog", { name: "Create your account" });
  await dialog.getByLabel(/username/i).fill(randomUsername("e2eucf"));
  await dialog.getByLabel(/^password$/i).fill(PASSWORD);
  await dialog.getByRole("button", { name: /create account/i }).click();
  await dialog.getByRole("button", { name: "I've saved it", exact: true }).click();
  await expect(page.locator(".toast-host .toast").filter({ hasText: /You joined .*E2E guest-first class/ })).toBeVisible();
  const mine = (await (await page.request.get("/api/classes")).json()) as { classes: Array<{ id: string }> };
  expect(mine.classes.map((c) => c.id)).toContain(cls.id);
  await context.close();
  await cls.owner.close();
});
