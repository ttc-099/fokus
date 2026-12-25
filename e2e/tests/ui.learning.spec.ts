import { test, expect, ui, apiClient, signUp, uniqueName, seedRoadmap, apiBase } from "../fixtures";
import { WRITTEN, answer, goOn } from "../learning";
import type { Page } from "@playwright/test";

// a learner works through modules that are already written

async function openModule(page: Page, titles: string[], index = 0) {
  await page.route(/youtube/, (r) => r.abort());
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_learn");
  await signUp(api, name);
  const id = await seedRoadmap(name, "databases", titles, WRITTEN);
  await api.dispose();
  await page.goto(`/fokus/login?next=/roadmap/${id}/m/${index}`);
  await page.getByLabel("Username").fill(name);
  await page.getByRole("textbox", { name: "Password" }).fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByRole("button", { name: "Start the check" })).toBeVisible();
  return id;
}

const doneOnServer = (page: Page, id: number) => page.evaluate(async (rid) => {
  const roadmap = await (await fetch(`/fokus/api/roadmaps/${rid}`)).json();
  return roadmap.modules.map((m: { done: boolean }) => !!m.done);
}, id);

test("missed questions come round again, a pass is saved by itself, and the next module opens at its top", async ({ page }) => {
  const id = await openModule(page, ["Tables", "Keys", "Joins"]);
  await page.getByRole("button", { name: "Start the check" }).click();
  await expect(page.getByText("Question 1 of 4")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check answer" })).toBeDisabled();
  for (const rightly of [true, false, false, true]) {
    await answer(page, rightly);
    await goOn(page);
  }
  await expect(page.locator(".quiz-score")).toHaveText("2 of 4 correct");
  await expect(page.locator(".quiz-score")).toBeFocused();
  expect(await doneOnServer(page, id)).toEqual([false, false, false]);

  await page.getByRole("button", { name: "Try the 2 you missed" }).click();
  await expect(page.getByText("Question 1 of 2")).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await answer(page, true);
    await goOn(page);
  }
  await expect(page.locator(".quiz-score")).toHaveText("4 of 4 correct");
  await expect(page.getByText("This module is done.")).toBeVisible();
  // saved without another tap, so leaving now loses nothing
  expect(await doneOnServer(page, id)).toEqual([true, false, false]);

  await page.getByRole("link", { name: "Continue to module 2" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Keys");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole("button", { name: "Start the check" })).toBeVisible();
});

test("a pass that could not be saved says so and can be saved again, once", async ({ page }) => {
  const id = await openModule(page, ["Tables", "Keys"]);
  await page.route(/\/toggle$/, (r) => r.fulfill({ status: 502, body: "" }));
  await page.getByRole("button", { name: "Start the check" }).click();
  for (let i = 0; i < 4; i++) {
    await answer(page, true);
    await goOn(page);
  }
  await expect(page.getByText("Your result is not saved yet.")).toBeVisible();
  await page.unroute(/\/toggle$/);
  await page.getByRole("button", { name: "Save my progress" }).click();
  await expect(page.getByText("This module is done.")).toBeVisible();
  expect(await doneOnServer(page, id)).toEqual([true, false]);
});

test("a finished module can be practised without losing its mark", async ({ page }) => {
  const id = await openModule(page, ["Tables", "Keys"]);
  await page.evaluate((rid) => fetch(`/fokus/api/roadmaps/${rid}/toggle`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ index: 0 }) }), id);
  await page.reload();
  await page.getByRole("button", { name: "Take the check again" }).click();
  for (let i = 0; i < 4; i++) {
    await answer(page, true);
    await goOn(page);
  }
  await expect(page.getByText("This module is done.")).toBeVisible();
  expect(await doneOnServer(page, id)).toEqual([true, false]);
});

test("the last module leads to the finished roadmap", async ({ page }) => {
  const id = await openModule(page, ["Tables"]);
  await page.getByRole("button", { name: "Start the check" }).click();
  for (let i = 0; i < 4; i++) {
    await answer(page, true);
    await goOn(page);
  }
  await expect(page.getByText("Every module in this roadmap is done.")).toBeVisible();
  await page.getByRole("link", { name: "Back to the roadmap" }).last().click();
  await expect(page).toHaveURL(new RegExp(`${ui.roadmap(id)}$`));
  // typed in lower case, shown as a name
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Databases");
  await expect(page.getByRole("heading", { name: "You finished this roadmap" })).toBeVisible();
});

test("a check that cannot be written never traps the learner", async ({ page }) => {
  // a service worker would answer with the check that is already stored
  await page.addInitScript(() => { navigator.serviceWorker.register = () => Promise.reject(new Error("off")); });
  await page.route(/\/roadmaps\/\d+$/, async (r) => {
    const res = await r.fetch();
    const roadmap = await res.json();
    roadmap.modules.forEach((m: { quiz: unknown }) => { m.quiz = null; });
    await r.fulfill({ response: res, json: roadmap });
  });
  await page.route(/\/quiz$/, (r) => r.fulfill({ status: 502, body: "" }));
  const id = await openModule(page, ["Tables", "Keys"]);
  await page.getByRole("button", { name: "Start the check" }).click();
  await page.getByRole("button", { name: "Mark as done and continue" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Keys");
  expect(await doneOnServer(page, id)).toEqual([true, false]);
});

test("the roadmap studied last is the one to resume, and a finished one goes last", async ({ page }) => {
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_order");
  await signUp(api, name);
  const old = await seedRoadmap(name, "Origami", ["Folds", "Bases"], WRITTEN);
  const finished = await seedRoadmap(name, "Pottery", ["Clay"], WRITTEN);
  await seedRoadmap(name, "Chess", ["Moves", "Openings"], WRITTEN);
  await api.call("POST", `/api/roadmaps/${finished}/toggle`, { index: 0 });
  await api.call("POST", `/api/roadmaps/${old}/toggle`, { index: 0 });
  await api.dispose();
  await page.goto(ui.login);
  await page.getByLabel("Username").fill(name);
  await page.getByRole("textbox", { name: "Password" }).fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.locator(".continue-topic")).toHaveText("Origami");
  await expect(page.locator(".roadmap-card-title")).toHaveText(["Origami", "Chess", "Pottery"]);
});
