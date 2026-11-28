// Guests save at the right moments and keep their progress on sign-in (#227): a guest solves a stage, is asked
// right there, signs in to an existing account with "Sign in and keep this progress", and the run is on the account.
import { expect, test } from "@playwright/test";
import { answerFor, randomUsername, scheduleToday } from "./support";

const CASE_ID = "ghost-in-the-network";
const PASSWORD = "e2e-password-123";

test("a guest plays a stage, signs in to an existing account keeping the progress, and the progress is there", async ({ page, request, browser }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  await scheduleToday(request, CASE_ID);
  // An account made earlier, elsewhere, that has not played this case.
  const username = randomUsername("merge");
  const other = await browser.newContext();
  expect((await other.request.post("/api/auth/register", { data: { username, password: PASSWORD } })).status()).toBe(201);
  await other.close();

  await test.step("a guest solves stage 1 and is asked to save right there", async () => {
    await page.goto(`/#/case/${CASE_ID}`);
    await page.locator(".guest-choice").getByRole("button", { name: /play now/i }).click();
    await page.getByRole("button", { name: /ready/i }).click();
    await page.locator(".answer-form input").fill(answerFor(CASE_ID, "q1"));
    await page.getByRole("button", { name: /check answer/i }).click();
    await expect(page.locator(".result-title")).toBeFocused();
    const save = page.getByRole("region", { name: "Nice. Save this run?" });
    await expect(save).toContainText("only in this browser");
    await expect(save).toContainText("30 days");
    await save.getByRole("button", { name: "Sign in and keep this progress" }).click();
  });

  await test.step("a wrong password keeps the guest; the right one signs in and keeps the run", async () => {
    const dialog = page.getByRole("dialog", { name: "Sign in and keep this progress" });
    await expect(dialog.getByLabel("Username")).toBeFocused();
    await dialog.getByLabel("Username").fill(username);
    await dialog.getByLabel(/^password$/i).fill("not-the-password");
    await dialog.getByRole("button", { name: "Sign in and keep progress" }).click();
    await expect(dialog.getByRole("alert")).toContainText(/wrong username or password/i);
    await dialog.getByLabel(/^password$/i).fill(PASSWORD);
    await dialog.getByRole("button", { name: "Sign in and keep progress" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator(".toast-host .toast").filter({ hasText: /guest progress is on your account/i })).toBeVisible();
    await expect(page.getByRole("region", { name: /guest mode/i })).toBeHidden();
  });

  await test.step("the account has stage 1 solved, in this browser and a fresh one", async () => {
    await page.reload();
    await page.locator(".account-btn").click();
    await expect(page.locator(".account-name")).toHaveText(username);
    await page.keyboard.press("Escape");
    const fresh = await browser.newContext();
    expect((await fresh.request.post("/api/auth/login", { data: { username, password: PASSWORD } })).status()).toBe(200);
    const body = (await (await fresh.request.get(`/api/cases/${CASE_ID}/progress`)).json()) as { progress: { stages: Record<string, { status: string }> } };
    expect(body.progress.stages["q1"]?.status).toBe("solved");
    await fresh.close();
  });

  expect(pageErrors).toEqual([]);
});

test("the debrief asks a guest to keep the result; an account is not asked", async ({ page, request }) => {
  await scheduleToday(request, CASE_ID);
  expect((await page.request.post("/api/guest", { data: {} })).status()).toBe(201);
  expect((await page.request.post(`/api/cases/${CASE_ID}/setup-done`, { data: {} })).status()).toBe(200);
  for (const q of ["q1", "q2", "q3", "q4", "q5", "q6"]) {
    const res = await page.request.post(`/api/cases/${CASE_ID}/answer`, { data: { questionId: q, answer: answerFor(CASE_ID, q) } });
    expect(((await res.json()) as { correct: boolean }).correct).toBe(true);
  }
  await page.goto(`/#/case/${CASE_ID}`);
  const keep = page.getByRole("region", { name: "Keep this result" });
  await expect(keep.getByRole("button", { name: "Create account" })).toBeVisible();
  await expect(keep.getByRole("button", { name: "Sign in and keep this progress" })).toBeVisible();

  const user = randomUsername("debrief");
  await keep.getByRole("button", { name: "Create account" }).click();
  const dialog = page.getByRole("dialog", { name: "Create your account" });
  await dialog.getByLabel(/username/i).fill(user);
  await dialog.getByLabel(/^password$/i).fill(PASSWORD);
  await dialog.getByRole("button", { name: /create account/i }).click();
  await dialog.getByRole("button", { name: "I've saved it", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: /case closed/i })).toBeVisible();
  await expect(page.getByRole("region", { name: "Keep this result" })).toHaveCount(0);
});
