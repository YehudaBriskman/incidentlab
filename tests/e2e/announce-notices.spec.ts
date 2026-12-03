// Targeted announcements (#228) and in-app notices (#233) in the browser: a class-audience site announcement only
// its members see (in Hebrew for a Hebrew reader), a case-scoped one only on that case's pages, folded to one line
// with More/Less and dismissed per version, a class's own note scoped to a case, and the guest note folding into the
// account chip; then a teacher approves a join request and the student sees the badge and the notice, and marks all
// read. Each state is scanned with axe.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { TAGS } from "./a11y-support";
import { accountButton, adminHeaders, randomUsername, switchLanguage } from "./support";

const PASSWORD = "e2e-password-123";
const CASE_A = "3am-outage";
const CASE_B = "ghost-in-the-network";
type Player = { context: BrowserContext; page: Page; username: string; id: string };

async function signedIn(browser: Browser, prefix: string): Promise<Player> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const username = randomUsername(prefix);
  const res = await page.request.post("/api/auth/register", { data: { username, password: PASSWORD } });
  expect(res.status(), await res.text()).toBe(201);
  const id = ((await res.json()) as { account: { id: string } }).account.id;
  return { context, page, username, id };
}

async function createClass(owner: Player, name: string, approval = false): Promise<{ id: string; code: string }> {
  const res = await owner.page.request.post("/api/classes", { data: { name } });
  expect(res.status(), await res.text()).toBe(201);
  const body = (await res.json()) as { class: { id: string; admin?: { joinCode: string } } };
  if (approval) expect((await owner.page.request.patch(`/api/classes/${body.class.id}`, { data: { joinMode: "approval" } })).status()).toBe(200);
  return { id: body.class.id, code: body.class.admin?.joinCode ?? "" };
}

async function axe(page: Page, testInfo: TestInfo, what: string): Promise<void> {
  await page.waitForTimeout(300);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const failing = results.violations.filter((v) => ["moderate", "serious", "critical"].includes(v.impact ?? ""));
  const lines = failing.map((v) => `${what} [${v.impact ?? "?"}] ${v.id}: ${v.help} e.g. ${v.nodes[0]?.target.join(" ") ?? ""}`);
  if (lines.length > 0) await testInfo.attach(`axe ${what}`, { body: lines.join("\n"), contentType: "text/plain" });
  expect(lines, lines.join("\n")).toEqual([]);
}

type SiteAnnouncement = { text: string; textHe?: string; level: "info" | "warning"; audience?: string; classId?: string | null; caseId?: string | null };
async function setSiteAnnouncement(request: APIRequestContext, announcement: SiteAnnouncement | null): Promise<void> {
  const res = await request.put("/api/admin/event", {
    headers: adminHeaders,
    data: { name: "", startsAt: null, endsAt: null, freezeAt: null, enforceWindow: false, announcement },
  });
  expect(res.status(), await res.text()).toBe(200);
}

/** The site event as it was before the test, put back after it (the e2e run shares one server). */
async function keepSiteEvent(request: APIRequestContext): Promise<() => Promise<void>> {
  const before = await request.get("/api/admin/event", { headers: adminHeaders });
  const original: unknown = ((await before.json()) as { event: unknown }).event;
  return async () => {
    await request.put("/api/admin/event", { headers: adminHeaders, data: original });
  };
}

const banners = (page: Page) => page.locator(".announce:not([hidden])");

test("a class-audience announcement reaches only its members, in Hebrew for a Hebrew reader; strangers never get it", async ({ browser, request }, testInfo) => {
  test.setTimeout(120_000);
  const restore = await keepSiteEvent(request);
  try {
    const teacher = await signedIn(browser, "e2ean-t");
    const member = await signedIn(browser, "e2ean-m");
    const outsider = await signedIn(browser, "e2ean-o");
    const cls = await createClass(teacher, "E2E announce class");
    expect((await member.page.request.post("/api/classes/join", { data: { code: cls.code } })).status()).toBe(200);
    const text = `Class tip ${Date.now()}`;
    await setSiteAnnouncement(request, { text, textHe: "טיפ לכיתה", level: "info", audience: "class", classId: cls.id });

    // the public event never carries it
    const pub = await request.get("/api/event");
    expect(await pub.text()).not.toContain(text);

    await member.page.goto("/#/home");
    await expect(banners(member.page).filter({ hasText: text })).toBeVisible();
    await axe(member.page, testInfo, "home with a class announcement");
    await switchLanguage(member.page, "he");
    await expect(banners(member.page).filter({ hasText: "טיפ לכיתה" })).toBeVisible();
    await axe(member.page, testInfo, "home with a class announcement, Hebrew");

    await outsider.page.goto("/#/home");
    await expect(outsider.page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(banners(outsider.page)).toHaveCount(0);

    const visitor = await browser.newPage();
    await visitor.goto("/#/");
    await expect(visitor.locator("main")).toBeVisible();
    await expect(banners(visitor)).toHaveCount(0);
    await visitor.close();
    for (const p of [teacher, member, outsider]) await p.context.close();
  } finally {
    await restore();
  }
});

test("a case-scoped announcement shows only on that case, as one line with More, and stays dismissed until it changes", async ({ page, request }, testInfo) => {
  const restore = await keepSiteEvent(request);
  try {
    const long = `Tonight's outage drill: the evidence pack was refreshed at noon, so reload the Explorer before you start, and ask in the class channel if a file looks truncated ${Date.now()}`;
    await setSiteAnnouncement(request, { text: long, level: "warning", caseId: CASE_A });
    await page.setViewportSize({ width: 900, height: 900 });

    await page.goto("/#/cases");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(banners(page)).toHaveCount(0);
    await page.goto(`/#/case/${CASE_B}`);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(banners(page)).toHaveCount(0);

    await page.goto(`/#/case/${CASE_A}`);
    const banner = banners(page).filter({ hasText: "outage drill" });
    await expect(banner).toBeVisible();
    await expect(banner).toHaveClass(/is-compact/);
    const height = (await banner.boundingBox())?.height ?? 0;
    expect(height).toBeLessThan(60); // one line
    const more = banner.getByRole("button", { name: "More" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await axe(page, testInfo, "case page with a folded announcement");
    await more.click();
    await expect(banner.getByRole("button", { name: "Less" })).toHaveAttribute("aria-expanded", "true");
    await expect(banner).not.toHaveClass(/is-compact/);

    // dismissed: it stays dismissed after a reload, until the announcement changes
    await banner.getByRole("button", { name: "Dismiss" }).click();
    await expect(banners(page)).toHaveCount(0);
    await page.reload();
    await expect(page.locator("main h1")).toBeVisible();
    await expect(banners(page)).toHaveCount(0);
    await setSiteAnnouncement(request, { text: `${long} (updated)`, level: "warning", caseId: CASE_A });
    await page.reload();
    await expect(banners(page).filter({ hasText: "(updated)" })).toBeVisible();
  } finally {
    await restore();
  }
});

test("in Hebrew an English-only announcement folded to one line keeps its start and is cut at its own end (B-02)", async ({ page, request }) => {
  const restore = await keepSiteEvent(request);
  try {
    const long = `Stage 3 is the hard one. Look at the export before you grep, then compare the clocks of both hosts ${Date.now()}`;
    await setSiteAnnouncement(request, { text: long, level: "info", caseId: CASE_A });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem("il.lang", "he"));
    await page.goto(`/#/case/${CASE_A}`);
    await expect(page.locator("html")).toHaveAttribute("lang", "he");
    const banner = banners(page).filter({ hasText: "Stage 3 is the hard one" });
    await expect(banner).toHaveClass(/is-compact/);
    const body = banner.locator(".banner-text-body");
    const geo = await body.evaluate((el) => {
      const range = document.createRange();
      const node = el.firstChild;
      if (node === null) return null;
      range.setStart(node, 0);
      range.setEnd(node, 1);
      const first = range.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      return { dir: css.direction, overflow: css.textOverflow, cut: el.scrollWidth > el.clientWidth, firstLeft: first.left, boxLeft: box.left, boxRight: box.right };
    });
    expect(geo).not.toBeNull();
    if (geo === null) return;
    expect(geo.dir).toBe("ltr");
    expect(geo.overflow).toBe("ellipsis");
    expect(geo.cut).toBe(true);
    // the "S" of "Stage" is inside the visible box
    expect(geo.firstLeft).toBeGreaterThanOrEqual(geo.boxLeft - 1);
    expect(geo.firstLeft).toBeLessThan(geo.boxRight);
  } finally {
    await restore();
  }
});

test("a class note scoped to a case shows on that case's page, not on home", async ({ browser }, testInfo) => {
  const teacher = await signedIn(browser, "e2ecn-t");
  const member = await signedIn(browser, "e2ecn-m");
  const cls = await createClass(teacher, "E2E scoped note class");
  expect((await member.page.request.post("/api/classes/join", { data: { code: cls.code } })).status()).toBe(200);
  const event = { name: "", startsAt: null, endsAt: null, freezeAt: null, announcement: { text: "Read the runbook first", textHe: "", level: "info", caseId: CASE_A } };
  expect((await teacher.page.request.patch(`/api/classes/${cls.id}`, { data: { event } })).status()).toBe(200);

  await member.page.goto("/#/home");
  await expect(member.page.locator(".home-class-row")).toBeVisible();
  await expect(member.page.getByTestId("home-class-announcement")).toHaveCount(0);
  await member.page.goto(`/#/case/${CASE_A}`);
  const note = member.page.getByRole("region", { name: /Announcement from .*E2E scoped note class/ });
  await expect(note).toContainText("Read the runbook first");
  await axe(member.page, testInfo, "case page with a class note");
  for (const p of [teacher, member]) await p.context.close();
});

test("the guest note shows on the first page, then folds into the account chip", async ({ page }) => {
  expect((await page.request.post("/api/guest", { data: {} })).status()).toBe(201);
  await page.goto("/#/home");
  const note = page.getByRole("region", { name: /guest mode/i });
  await expect(note).toBeVisible();
  await page.waitForTimeout(1600); // a page left at once (a redirect) doesn't count as the view
  await page.goto("/#/cases");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(note).toBeHidden();
  await expect(accountButton(page)).toHaveAccessibleName(/progress is saved only in this browser/);
  await expect(page.locator("header.topbar .account-badge.is-guest")).toBeVisible();
  await accountButton(page).click();
  await expect(page.locator(".account-guest-note")).toContainText(/only in this browser/);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(note).toBeHidden();
});

test("a teacher approves a join: the student sees the badge and the notice, then marks all read", async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  const teacher = await signedIn(browser, "e2ent-t");
  const student = await signedIn(browser, "e2ent-s");
  const cls = await createClass(teacher, "E2E notice class", true);
  expect((await student.page.request.post("/api/classes/join", { data: { code: cls.code } })).status()).toBe(200);

  await student.page.goto("/#/home");
  await expect(accountButton(student.page)).toBeVisible();
  await expect(student.page.locator("header.topbar .account-badge")).toBeHidden();
  await expect(student.page.locator(".home-class-row")).toContainText("Waiting for approval");

  // the teacher approves it in Members
  await teacher.page.goto(`/#/class/${cls.id}/manage?tab=members`);
  const requests = teacher.page.locator(".class-requests-panel");
  await expect(requests.locator(".class-request")).toHaveCount(1, { timeout: 30_000 });
  await requests.getByRole("button", { name: "Approve all (1)" }).click();
  await expect(requests.getByRole("status").filter({ hasText: "1 student approved." })).toBeVisible();

  // A later page load that isn't a reload, with the session copy past its minute and my classes' copy still fresh:
  // the notice it brings drops the classes copy, so home doesn't contradict it with "Waiting for approval".
  await student.page.evaluate(() => {
    const key = "il.swr.session";
    const copy = JSON.parse(sessionStorage.getItem(key) ?? "null") as { at: number };
    sessionStorage.setItem(key, JSON.stringify({ ...copy, at: copy.at - 61_000 }));
  });
  await student.page.goto("/?later=1#/home");
  await expect(student.page.locator("header.topbar .account-badge")).toHaveText("1");
  await expect(student.page.locator(".home-class-row")).toBeVisible();
  await expect(student.page.locator(".home-class-row")).not.toContainText("Waiting for approval");

  // the student's next page load carries the notice: a badge on the avatar, named too
  await student.page.reload();
  const button = accountButton(student.page);
  await expect(student.page.locator("header.topbar .account-badge")).toHaveText("1");
  await expect(button).toHaveAccessibleName(/1 unread notification/);
  await axe(student.page, testInfo, "home with an unread notice badge");
  await button.click();
  await student.page.getByRole("button", { name: /Notifications/ }).click();
  const dialog = student.page.getByRole("dialog", { name: "Notifications" });
  await expect(dialog).toBeVisible();
  const item = dialog.locator(".notice-item");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText(/Your request to join .*E2E notice class.* was approved/);
  await expect(item).toHaveClass(/is-unread/);
  await expect(item.getByRole("link", { name: "Open the class" })).toHaveAttribute("href", `#/class/${cls.id}`);
  await axe(student.page, testInfo, "notifications dialog");

  await dialog.getByRole("button", { name: "Mark all read" }).click();
  await expect(dialog.getByRole("status")).toHaveText("All notifications are marked read.");
  await expect(item).not.toHaveClass(/is-unread/);
  await expect(student.page.locator("header.topbar .account-badge")).toBeHidden();
  await student.page.keyboard.press("Escape");
  await student.page.reload();
  await expect(accountButton(student.page)).toBeVisible();
  await expect(student.page.locator("header.topbar .account-badge")).toBeHidden();

  // the link leads to the class
  await accountButton(student.page).click();
  await student.page.getByRole("button", { name: /Notifications/ }).click();
  await student.page.getByRole("dialog", { name: "Notifications" }).getByRole("link", { name: "Open the class" }).click();
  await expect(student.page).toHaveURL(new RegExp(`#/class/${cls.id}$`));
  for (const p of [teacher, student]) await p.context.close();
});
