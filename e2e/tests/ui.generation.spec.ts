import { test, expect, ui, apiClient, signUp, uniqueName, apiBase } from "../fixtures";
import type { Page } from "@playwright/test";

// one learner journey end to end, with real model calls. GENERATION=1

async function uiLogin(page: Page, username: string, password: string) {
  await page.goto(ui.login);
  await page.getByPlaceholder("3-24 letters, numbers or _").fill(username);
  await page.getByPlaceholder("At least 6 characters").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page).toHaveURL(/\/fokus\/?$/, { timeout: 15_000 });
}

test("create a roadmap from the dashboard, read module 1, pass the check and complete it", async ({ page }) => {
  test.setTimeout(300_000);
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_journey");
  await signUp(api, name);
  await api.dispose();

  await uiLogin(page, name, "pw-pass-123");
  await page.getByRole("textbox", { name: "Topic to learn" }).fill("origami");
  await page.getByRole("button", { name: "New roadmap" }).click();
  await expect(page).toHaveURL(/\/roadmap\/\d+/, { timeout: 120_000 });
  const roadmapId = page.url().match(/\/roadmap\/(\d+)/)![1];

  const cells = page.locator(".cell-name");
  await expect(cells.first()).toBeVisible();
  const count = await cells.count();
  expect(count).toBeGreaterThanOrEqual(5);
  expect(count).toBeLessThanOrEqual(12);
  await expect(page.locator(".row-state.next").first()).toHaveText("Up next");

  await cells.first().click();
  await expect(page).toHaveURL(new RegExp(`/roadmap/${roadmapId}/m/0`));
  await expect(page.getByRole("heading", { name: /Watch/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Read/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Check/ })).toBeVisible();

  // the guide renders (v3 worked-example guides used to sit on "Loading the guide" forever)
  const read = page.locator(".section-card", { hasText: "Read" }).first();
  await expect(read.locator("p")).not.toHaveCount(0, { timeout: 60_000 });
  await expect(read).not.toContainText("Loading the guide");
  await expect(page.locator(".worked-steps li").first()).toBeVisible({ timeout: 30_000 });
  expect(await page.locator(".worked-steps li").count()).toBeGreaterThanOrEqual(2);

  await page.getByRole("button", { name: "Start the check" }).click();
  await expect(page.locator(".quiz-question").first()).toBeVisible({ timeout: 60_000 });
  const questions = await page.evaluate(async (id) => {
    const r = await fetch(`/fokus/api/roadmaps/${id}`);
    return (await r.json()).modules[0].quiz.questions;
  }, roadmapId);
  expect(questions.length).toBeGreaterThanOrEqual(3);
  for (let qi = 0; qi < questions.length; qi++) {
    const block = page.locator(".quiz-question").nth(qi);
    await block.locator(".quiz-opt").nth(questions[qi].answer).click();
  }
  await page.getByRole("button", { name: "Check my answers" }).click();
  await expect(page.locator(".quiz-score")).toHaveText(/\d of \d correct\./);
  const complete = page.getByRole("button", { name: /Complete and continue|Complete this module/ });
  await expect(complete).toBeEnabled();
  await complete.click();
  // "complete and continue" moves straight on to the next module
  await expect(page).toHaveURL(new RegExp(`/roadmap/${roadmapId}/m/1$`));
  await page.goto(ui.roadmap(roadmapId));
  await expect(page.locator(".row-state.done")).toHaveCount(1);
  await expect(page.locator(".row-state.done")).toHaveText("Done");
  await expect(page.locator(".row-state.next")).toHaveCount(1);
  await expect(page.locator(".row-state.next")).toHaveText("Up next");
  // and the dashboard card now shows one module of the roadmap done
  await page.goto(ui.root);
  await expect(page.locator(".roadmap-card").first()).toContainText("1/" + count);
});
