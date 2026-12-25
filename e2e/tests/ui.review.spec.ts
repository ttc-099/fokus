import { test, expect, ui, apiClient, signUp, uniqueName, seedRoadmap, apiBase } from "../fixtures";
import { WRITTEN, answer, goOn } from "../learning";
import type { Page } from "@playwright/test";

// questions of modules that were finished days ago

const finished = (daysAgo: number) => ({ ...WRITTEN, done: true, doneAt: Date.now() / 1000 - daysAgo * 86400 });

async function learner(page: Page, seed: (name: string) => Promise<unknown>) {
  await page.route(/youtube/, (r) => r.abort());
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_rev");
  await signUp(api, name);
  await seed(name);
  await api.dispose();
  await page.goto(ui.login);
  await page.getByLabel("Username").fill(name);
  await page.getByRole("textbox", { name: "Password" }).fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
}

const dueOnServer = (page: Page) => page.evaluate(async () => (await (await fetch("/fokus/api/review")).json()).due);

test("a review goes from the dashboard to the last answer, and a miss leads back to its guide", async ({ page }) => {
  await learner(page, (name) => seedRoadmap(name, "databases", ["Tables"], finished(2)));
  await expect(page.locator(".review-card")).toContainText("4 questions are ready from 1 module you finished.");
  await expect(page.locator(".sidebar .side-count")).toContainText("4");
  await page.getByRole("link", { name: "Start the review" }).click();
  await expect(page.locator(".quiz-about")).toHaveText("Tables in Databases");
  for (const rightly of [true, false, true, true]) {
    await answer(page, rightly);
    await goOn(page);
  }
  await expect(page.locator(".quiz-score")).toHaveText("You remembered 3 of 4");
  await expect(page.getByText("The one you missed will come back tomorrow.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to my roadmaps" })).toBeVisible();
  expect(await dueOnServer(page)).toBe(0);
  await expect(page.locator(".sidebar .side-count")).toHaveCount(0);
  await page.locator(".review-read").getByRole("link", { name: "Tables" }).click();
  await expect(page).toHaveURL(/\/roadmap\/\d+\/m\/0#read$/);
  await page.goto(ui.root);
  await expect(page.locator(".continue-card, .roadmap-card").first()).toBeVisible();
  await expect(page.locator(".review-card")).toHaveCount(0);
});

test("each answer is saved when it is given, so leaving in the middle keeps it", async ({ page }) => {
  await learner(page, (name) => seedRoadmap(name, "Databases", ["Tables"], finished(2)));
  await page.goto("/fokus/review");
  await answer(page, true);
  await expect.poll(() => dueOnServer(page)).toBe(3);
  await expect(page.locator(".sidebar .side-count")).toContainText("3");
  await page.goto(ui.root);
  await expect(page.locator(".review-card")).toContainText("3 questions are ready");
});

test("answers the server did not save are kept and sent again", async ({ page }) => {
  await learner(page, (name) => seedRoadmap(name, "Databases", ["Tables"], finished(2)));
  await page.goto("/fokus/review");
  await expect(page.getByText("Question 1 of 4")).toBeVisible();
  await page.route(/\/api\/review/, (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  for (let i = 0; i < 4; i++) {
    await answer(page, true);
    await goOn(page);
  }
  await expect(page.getByText("4 answers are not saved yet.")).toBeVisible();
  await page.unroute(/\/api\/review/);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("link", { name: "Back to my roadmaps" })).toBeVisible();
  expect(await dueOnServer(page)).toBe(0);
});

test("a long list is split into sittings", async ({ page }) => {
  await learner(page, (name) => seedRoadmap(name, "Databases", ["Tables", "Keys", "Joins"], finished(5)));
  await page.goto("/fokus/review");
  for (let i = 0; i < 10; i++) {
    await answer(page, true);
    await goOn(page);
  }
  await expect(page.locator(".quiz-score")).toHaveText("You remembered 10 of 10");
  await page.getByRole("button", { name: "Review 2 more" }).click();
  await expect(page.getByText("Question 1 of 2")).toBeVisible();
});

test("with nothing ready the page says when something will be", async ({ page }) => {
  await learner(page, async () => {});
  await page.goto("/fokus/review");
  await expect(page.getByRole("heading", { name: "Nothing to review today" })).toBeVisible();
  await expect(page.getByText("When you finish a module, its questions come back here the next day")).toBeVisible();
  await page.goto("/fokus/login"); // a signed-in learner is sent home
  await page.locator("text=Sign out").click();
  await learner(page, (name) => seedRoadmap(name, "Databases", ["Tables"], finished(0)));
  await page.goto("/fokus/review");
  await expect(page.getByText(/^4 questions will be ready on \d+ \w+\.$/)).toBeVisible();
});
