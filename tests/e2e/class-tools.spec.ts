// Class tools for teachers and members (#230, #231, #232, #283, #284) in the browser: the invite panel with its QR
// code, approve all, the class context on home, the catalog and the case page, one event clock in the top bar,
// Manage opening on Live during an event, and the projector without "you". Each page is scanned with axe.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { TAGS } from "./a11y-support";
import { adminHeaders, answerFor, randomUsername } from "./support";

const PASSWORD = "e2e-password-123";
const CASE_A = "3am-outage";
const CASE_B = "ghost-in-the-network";
type Player = { context: BrowserContext; page: Page; username: string; id: string };

async function signedIn(browser: Browser, prefix: string): Promise<Player> {
  const context = await browser.newContext();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  const username = randomUsername(prefix);
  const res = await page.request.post("/api/auth/register", { data: { username, password: PASSWORD } });
  expect(res.status(), await res.text()).toBe(201);
  const id = ((await res.json()) as { account: { id: string } }).account.id;
  return { context, page, username, id };
}

type Created = { id: string; code: string; board: string };
async function createClass(owner: Player, name: string): Promise<Created> {
  const res = await owner.page.request.post("/api/classes", { data: { name } });
  expect(res.status(), await res.text()).toBe(201);
  const body = (await res.json()) as { class: { id: string; boardToken?: string; admin?: { joinCode: string } } };
  return { id: body.class.id, code: body.class.admin?.joinCode ?? "", board: body.class.boardToken ?? "" };
}
const patchClass = async (owner: Player, id: string, data: Record<string, unknown>): Promise<void> => {
  const res = await owner.page.request.patch(`/api/classes/${id}`, { data });
  expect(res.status(), await res.text()).toBe(200);
};
const join = async (p: Player, code: string): Promise<void> => {
  expect((await p.page.request.post("/api/classes/join", { data: { code } })).status()).toBe(200);
};
/** An event window open now: started a minute ago, ending in an hour. */
const liveWindow = (name: string, announcement: string | null = null) => ({
  name,
  startsAt: new Date(Date.now() - 60_000).toISOString(),
  endsAt: new Date(Date.now() + 3_600_000).toISOString(),
  freezeAt: null,
  announcement: announcement === null ? null : { text: announcement, level: "info" },
});

/** Moderate, serious and critical axe violations of the page as it is now (WCAG 2.2 AA). */
async function axe(page: Page, testInfo: TestInfo, what: string): Promise<void> {
  await page.waitForTimeout(300);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const failing = results.violations.filter((v) => ["moderate", "serious", "critical"].includes(v.impact ?? ""));
  const lines = failing.map((v) => `${what} [${v.impact ?? "?"}] ${v.id}: ${v.help} e.g. ${v.nodes[0]?.target.join(" ") ?? ""}`);
  if (lines.length > 0) await testInfo.attach(`axe ${what}`, { body: lines.join("\n"), contentType: "text/plain" });
  expect(lines, lines.join("\n")).toEqual([]);
}

test("invite panel: after create the join link, code and a QR code; full screen; approve all and approve selected", async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  const owner = await signedIn(browser, "e2eito");
  const askers = await Promise.all(["e2eita", "e2eitb", "e2eitc"].map((p) => signedIn(browser, p)));

  // Create from #/classes: Members opens with the invite panel first.
  await owner.page.goto("/#/classes");
  await owner.page.getByRole("button", { name: "Create class" }).click();
  const dialog = owner.page.getByRole("dialog", { name: "Create a class" });
  await dialog.getByLabel("Class name").fill("E2E invite class");
  await dialog.getByRole("button", { name: "Create class" }).click();
  await expect(owner.page).toHaveURL(/#\/class\/[0-9A-Za-z]{12}\/manage\?tab=members/);
  const panel = owner.page.locator(".class-invite");
  await expect(panel.getByRole("heading", { name: "Invite students" })).toBeVisible();
  const code = (await panel.getByTestId("invite-code").textContent()) ?? "";
  expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  await expect(panel.getByTestId("invite-link")).toHaveText(new RegExp(`#/join/${code}$`));
  const qr = panel.getByRole("img", { name: /QR code of the join link for .*E2E invite class/ });
  await expect(qr).toBeVisible();
  expect(await qr.locator("path.qr-ink").getAttribute("d")).toMatch(/^M\d+ \d+h1v1h-1z/);
  await panel.getByRole("button", { name: "Copy link" }).click();
  expect(await owner.page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`#/join/${code}$`));
  await panel.getByRole("button", { name: "Show full screen" }).click();
  const large = owner.page.getByRole("dialog", { name: /Join .*E2E invite class/ });
  await expect(large.getByRole("img", { name: /QR code/ })).toBeVisible();
  await expect(large.getByText(code, { exact: true })).toBeVisible();
  await owner.page.keyboard.press("Escape");
  await expect(large).toBeHidden();
  await axe(owner.page, testInfo, "manage members, invite panel");

  // Approval mode: three requests arrive while Members is open; the list refreshes on its own (20 s poll).
  const classId = /#\/class\/([0-9A-Za-z]{12})\//.exec(owner.page.url())?.[1] ?? "";
  await patchClass(owner, classId, { joinMode: "approval" });
  await owner.page.reload();
  for (const a of askers) await join(a, code);
  const requests = owner.page.locator(".class-requests-panel");
  await expect(requests.locator(".class-request")).toHaveCount(3, { timeout: 30_000 });

  // Approve selected: one ticked request.
  const first = askers[0];
  if (first === undefined) throw new Error("no asker");
  await requests.getByRole("checkbox", { name: `Select ${first.username}` }).check();
  await requests.getByRole("button", { name: "Approve selected (1)" }).click();
  await expect(requests.getByRole("status").filter({ hasText: "1 student approved." })).toBeVisible();
  await expect(requests.locator(".class-request")).toHaveCount(2);
  await axe(owner.page, testInfo, "manage members, requests");

  // B-18: one Approve says so and moves focus to the next request's Approve.
  const second = askers[1];
  if (second === undefined) throw new Error("no asker");
  await requests.locator(`.class-request[data-id="${second.id}"]`).getByRole("button", { name: "Approve" }).click();
  await expect(requests.getByRole("status").filter({ hasText: `${second.username} approved.` })).toBeVisible();
  await expect(requests.locator(".class-request")).toHaveCount(1);
  await expect(requests.locator(".class-req-approve")).toBeFocused();

  // Approve all: the rest in one call.
  await requests.getByRole("button", { name: "Approve all (1)" }).click();
  await expect(requests.getByRole("status").filter({ hasText: "1 student approved." })).toBeVisible();
  await expect(requests.locator(".class-request")).toHaveCount(0);
  const members = owner.page.locator("#class-members-title");
  await expect(members).toContainText("(4)"); // the owner and three students
  await expect(owner.page.locator("#class-member-tiles")).toContainText("3"); // Members counts the students only

  for (const p of [owner, ...askers]) await p.context.close();
});

test("class context: home shows the class's case of the day and announcement; the catalog and case page mark assigned cases", async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  const owner = await signedIn(browser, "e2ecxo");
  const member = await signedIn(browser, "e2ecxm");
  const klass = await createClass(owner, "E2E context class");
  await join(member, klass.code);
  const today = (await (await member.page.request.get("/api/today")).json()) as { caseId: string | null };
  // The class's own case of the day differs from the site's, so home has to name both.
  const classCase = today.caseId === CASE_A ? CASE_B : CASE_A;
  await patchClass(owner, klass.id, {
    caseIds: [classCase],
    schedule: { timezone: "UTC", defaultCaseId: classCase, days: {} },
    event: { name: "Context night", startsAt: null, endsAt: null, freezeAt: null, announcement: { text: "Bring your notes", level: "info" } },
  });

  await member.page.goto("/#/home");
  const row = member.page.locator(".home-classes .home-class-item").filter({ hasText: "E2E context class" });
  await expect(row.getByTestId("home-class-announcement")).toHaveText(/Bring your notes/);
  const todayLine = member.page.getByTestId("home-class-today");
  await expect(todayLine).toContainText("E2E context class");
  await expect(todayLine.getByRole("link")).toHaveAttribute("href", `#/case/${classCase}`);
  await axe(member.page, testInfo, "home with class context");

  await member.page.goto("/#/cases");
  const caseRow = member.page.locator(`[data-case="${classCase}"]`);
  await expect(caseRow.getByTestId("assigned-chip")).toHaveText(/Assigned/);
  await expect(caseRow.getByTestId("assigned-chip")).toHaveAttribute("title", /E2E context class/);
  const otherCase = classCase === CASE_A ? CASE_B : CASE_A;
  await expect(member.page.locator(`[data-case="${otherCase}"]`).getByTestId("assigned-chip")).toHaveCount(0);

  await member.page.goto(`/#/case/${classCase}`);
  await expect(member.page.locator(".cs-assigned-chip")).toHaveAccessibleName(/Assigned.*E2E context class/);
  await axe(member.page, testInfo, "case page, assigned");

  await owner.context.close();
  await member.context.close();
});

test("one event clock: on a class-event case the top bar shows the class event, labelled Class; elsewhere the site event", async ({ browser, request }, testInfo) => {
  test.setTimeout(120_000);
  const before = await request.get("/api/admin/event", { headers: adminHeaders });
  const original = ((await before.json()) as { event: unknown }).event;
  const owner = await signedIn(browser, "e2eeco");
  const member = await signedIn(browser, "e2eecm");
  const klass = await createClass(owner, "E2E clock class");
  await join(member, klass.code);
  await patchClass(owner, klass.id, { caseIds: [CASE_A], event: liveWindow("Thursday night") });
  const site = { ...liveWindow("Friday incident night"), enforceWindow: false, announcement: null };
  expect((await request.put("/api/admin/event", { headers: adminHeaders, data: site })).status()).toBe(200);
  try {
    // A case of the class event: the class's clock, named and labelled; the status line has no second clock.
    await member.page.goto(`/#/case/${CASE_A}`);
    const chip = member.page.locator(".topbar .status-chip");
    await expect(chip).toHaveClass(/is-class/);
    await expect(chip.locator(".status-label")).toHaveText("Class");
    await expect(chip.locator(".status-title")).toHaveText("Thursday night");
    await expect(chip).toHaveAccessibleName(/Class event: .*E2E clock class/);
    await expect(member.page.locator(".case-status .home-class-event")).toHaveCount(0);
    // The class is named once: in the run choice, not again in the status line.
    await expect(member.page.locator(".case-status .cs-class")).toHaveCount(0);
    await axe(member.page, testInfo, "case page, class event chip");

    // Another case: the site event, labelled as such.
    await member.page.goto(`/#/case/${CASE_B}`);
    await expect(chip).toHaveClass(/is-site/);
    await expect(chip.locator(".status-label")).toHaveText("Site event");
    await expect(chip.locator(".status-title")).toHaveText("Friday incident night");

    // On a phone the chip still names the event.
    await member.page.setViewportSize({ width: 390, height: 844 });
    await member.page.goto(`/#/case/${CASE_A}`);
    await expect(chip.locator(".status-title")).toBeVisible();
    await expect(chip.locator(".status-title")).toHaveText("Thursday night");
  } finally {
    await request.put("/api/admin/event", { headers: adminHeaders, data: original });
    await owner.context.close();
    await member.context.close();
  }
});

test("during an event Manage opens on Live with the event's case and clock; the projector marks no one as you", async ({ browser }, testInfo) => {
  test.setTimeout(150_000);
  const owner = await signedIn(browser, "e2emlo");
  const member = await signedIn(browser, "e2emlm");
  const klass = await createClass(owner, "E2E live class");
  await join(member, klass.code);
  await patchClass(owner, klass.id, {
    caseIds: [CASE_A, CASE_B],
    schedule: { timezone: "UTC", defaultCaseId: CASE_A, days: {} },
    event: liveWindow("Live night"),
    boardIncludesAdmins: true,
  });
  // The event is played on CASE_B (an event run), not on the case of the day.
  const run = { classId: klass.id };
  expect((await member.page.request.post(`/api/cases/${CASE_B}/setup-done`, { data: { run } })).status()).toBe(200);

  await owner.page.goto(`/#/class/${klass.id}/manage`);
  await expect(owner.page).toHaveURL(/tab=live/);
  const liveEvent = owner.page.locator(".class-live-event");
  await expect(liveEvent).toContainText("Live night");
  await expect(liveEvent.getByRole("link", { name: "Edit event" })).toHaveAttribute("href", /tab=event/);
  await expect(owner.page.locator("#admin-live-case")).toHaveValue(CASE_B);
  await axe(owner.page, testInfo, "manage live during an event");

  // The renamed sections, and one Projector button in the header.
  const nav = owner.page.locator(".nav-sub");
  await expect(nav.getByRole("link", { name: "Assigned cases" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Daily case" })).toBeVisible();
  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(owner.page.getByRole("link", { name: /projector/i })).toHaveCount(1);
  await expect(owner.page.getByTestId("class-export")).toHaveAttribute("href", `/api/classes/${klass.id}/results.csv`);

  // The class page's event card links into Manage.
  await owner.page.goto(`/#/class/${klass.id}`);
  await expect(owner.page.getByTestId("event-watch-live")).toHaveAttribute("href", `#/class/${klass.id}/manage?tab=live`);
  await expect(owner.page.getByTestId("event-edit")).toHaveAttribute("href", `#/class/${klass.id}/manage?tab=event`);
  await expect(owner.page.locator(".class-board").getByRole("link", { name: "Projector mode" })).toHaveCount(0);

  // The owner solves (admins rank in this class): "you" on the class page board, never on the projector.
  expect((await owner.page.request.post(`/api/cases/${CASE_A}/setup-done`, { data: {} })).status()).toBe(200);
  const solved = await owner.page.request.post(`/api/cases/${CASE_A}/answer`, { data: { questionId: "q1", answer: answerFor(CASE_A, "q1") } });
  expect(((await solved.json()) as { correct: boolean }).correct).toBe(true);
  await owner.page.reload();
  await expect(owner.page.locator(".class-board .lb-you")).toBeVisible({ timeout: 25_000 });
  await owner.page.goto(`/#/classboard/${encodeURIComponent(klass.board)}?projector=1`);
  await expect(owner.page.locator(".lb-table tbody tr").filter({ hasText: owner.username })).toBeVisible({ timeout: 25_000 });
  await expect(owner.page.locator(".lb-you")).toHaveCount(0);
  await expect(owner.page.locator("tr.is-me")).toHaveCount(0);

  await owner.context.close();
  await member.context.close();
});

test("making a member a co-admin asks first, says they leave the class board, and offers Undo (B-03)", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const owner = await signedIn(browser, "e2ecao");
  const student = await signedIn(browser, "e2ecas");
  const klass = await createClass(owner, "E2E co-admin class");
  await join(student, klass.code);

  await owner.page.goto(`/#/class/${klass.id}/manage?tab=members`);
  const actions = owner.page.locator(`button[aria-haspopup="menu"][aria-label="Actions for ${student.username}"]:visible`);
  await actions.click();
  await owner.page.getByRole("menuitem", { name: "Make co-admin…" }).click();
  const confirmDialog = owner.page.getByRole("alertdialog", { name: `Make ${student.username} a co-admin?` });
  await expect(confirmDialog).toContainText("they leave the class board");
  await axe(owner.page, testInfo, "make co-admin confirm");
  // Cancel changes nothing
  await confirmDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(confirmDialog).toBeHidden();
  const row = owner.page.locator("#class-members-title ~ * tr, .class-members-table tr").filter({ hasText: student.username });
  await expect(row).toContainText("Member");

  await actions.click();
  await owner.page.getByRole("menuitem", { name: "Make co-admin…" }).click();
  await confirmDialog.getByRole("button", { name: `Make ${student.username} a co-admin` }).click();
  const toastEl = owner.page.locator(".toast").filter({ hasText: `${student.username} is now a co-admin` });
  await expect(toastEl).toContainText("not ranked on the class board");
  await expect(row).toContainText("Co-admin");
  await toastEl.getByRole("button", { name: "Undo" }).click();
  await expect(row).toContainText("Member");
  await expect(owner.page.locator(".toast").filter({ hasText: `${student.username} is a member again` })).toBeVisible();

  // With admins ranked, the confirm says they stay on the board.
  await patchClass(owner, klass.id, { boardIncludesAdmins: true });
  await owner.page.reload();
  await actions.click();
  await owner.page.getByRole("menuitem", { name: "Make co-admin…" }).click();
  await expect(confirmDialog).toContainText("they stay on the class board");
  await owner.page.keyboard.press("Escape");

  await owner.context.close();
  await student.context.close();
});

test("the class event form sets tonight's case in one step: the case of the day and assigned, then Start now (B-05)", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const owner = await signedIn(browser, "e2eeco");
  const klass = await createClass(owner, "E2E event case class");
  await patchClass(owner, klass.id, { caseIds: [CASE_A], schedule: { timezone: "UTC", defaultCaseId: CASE_A, days: {} } });

  await owner.page.goto(`/#/class/${klass.id}/manage?tab=event`);
  const pick = owner.page.getByLabel("Case for this event");
  await expect(pick).toHaveValue(CASE_A); // the class's case of the day
  await pick.selectOption(CASE_B);
  await expect(owner.page.locator("#ev-case-note")).toContainText("not among the assigned cases yet");
  await axe(owner.page, testInfo, "class event form with a case");
  await owner.page.getByRole("button", { name: "Save event" }).click();
  await expect(owner.page.locator("#ev-case-note")).toBeHidden();

  type Detail = { class: { caseIds: string[]; schedule: { days: Record<string, string> }; event: { startsAt: string | null } } };
  const detail = async (): Promise<Detail["class"]> => ((await (await owner.page.request.get(`/api/classes/${klass.id}`)).json()) as Detail).class;
  const today = new Date().toISOString().slice(0, 10);
  let cls = await detail();
  expect(cls.caseIds).toEqual([CASE_A, CASE_B]);
  expect(cls.schedule.days[today]).toBe(CASE_B);

  // Start now names the case and opens the window
  await owner.page.getByRole("button", { name: /^Start now with / }).click();
  await expect.poll(async () => (await detail()).event.startsAt !== null).toBe(true);
  cls = await detail();
  expect(cls.schedule.days[today]).toBe(CASE_B);

  // the other tabs still work: Assigned cases shows both ticked
  await owner.page.goto(`/#/class/${klass.id}/manage?tab=cases`);
  await expect(owner.page.locator(`#class-case-${CASE_B}`)).toBeChecked();
  await owner.context.close();
});

test("the projector shows the class announcement and the join code to the class admin; a dead link says so in large type (B-11, B-12)", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const owner = await signedIn(browser, "e2epjo");
  const klass = await createClass(owner, "E2E projector class");
  await patchClass(owner, klass.id, { event: liveWindow("Projector night", "Stage 3 is the hard one") });
  await owner.page.setViewportSize({ width: 390, height: 844 });
  await owner.page.goto(`/#/classboard/${encodeURIComponent(klass.board)}?projector=1`);
  await expect(owner.page.locator(".lb-proj-note")).toContainText("Stage 3 is the hard one");
  await expect(owner.page.locator(".lb-proj-join-code")).toHaveText(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  await axe(owner.page, testInfo, "projector at 390px");

  // A stranger on the same link sees neither.
  const visitor = await browser.newContext();
  const vpage = await visitor.newPage();
  await vpage.goto(`/#/classboard/${encodeURIComponent(klass.board)}?projector=1`);
  await expect(vpage.getByRole("heading", { level: 1, name: "E2E projector class" })).toBeVisible();
  await expect(vpage.locator(".lb-proj-join")).toBeHidden();
  await expect(vpage.locator(".lb-proj-note")).toBeHidden();
  await visitor.close();

  // A rotated board link: the message, without the scope line.
  await owner.page.goto(`/#/classboard/not-a-board-token-0000?projector=1`);
  await expect(owner.page.locator(".lb-gone")).toBeVisible();
  await expect(owner.page.locator(".lb-case-title")).toBeHidden();
  await owner.context.close();
});
