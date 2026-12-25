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

test("a check that was left goes on at the same question, with the earlier answers", async ({ page }) => {
  const id = await openModule(page, ["Tables", "Keys"]);
  await page.getByRole("button", { name: "Start the check" }).click();
  await answer(page, true);
  await goOn(page);
  await answer(page, false);

  // the app is closed on an explanation, and opens on it again
  await page.reload();
  await expect(page.getByText("Question 2 of 4")).toBeVisible();
  await expect(page.locator(".quiz-why")).toContainText("Not quite.");
  await goOn(page);
  await expect(page.getByText("Question 3 of 4")).toBeVisible();

  // left with the back button, then taken up from the module page
  await page.goBack();
  await expect(page.getByText("You stopped at question 3 of 4.")).toBeVisible();
  await page.goto(`/fokus/roadmap/${id}`);
  await page.goto(`/fokus/roadmap/${id}/m/0`);
  await page.getByRole("button", { name: "Continue the check" }).click();
  await expect(page.getByText("Question 3 of 4")).toBeVisible();
  await answer(page, false);
  await goOn(page);
  await answer(page, true);
  await goOn(page);
  await expect(page.locator(".quiz-score")).toHaveText("2 of 4 correct");

  // the missed ones wait as well
  await page.reload();
  await page.getByRole("button", { name: "Try the 2 you missed" }).click();
  await answer(page, true);
  await goOn(page);
  await page.goto(`/fokus/roadmap/${id}/m/0`);
  await expect(page.getByText("You stopped at question 2 of 2 from the ones you missed.")).toBeVisible();
  await page.getByRole("button", { name: "Continue the check" }).click();
  await answer(page, true);
  await goOn(page);
  await expect(page.getByText("This module is done.")).toBeVisible();
  expect(await doneOnServer(page, id)).toEqual([true, false]);

  // nothing is left of it after the pass
  await page.goto(`/fokus/roadmap/${id}/m/0`);
  await expect(page.getByRole("button", { name: "Take the check again" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("fokus.checks.v1"))).toBeNull();
});

test("a guide says that AI wrote it", async ({ page }) => {
  await openModule(page, ["Tables"]);
  await expect(page.locator("#read .guide-note")).toHaveText("Written by AI. It can be wrong, so look up anything that matters.");
});

test("a check can be started again, and signing out forgets where it was", async ({ page }) => {
  const id = await openModule(page, ["Tables"]);
  await page.getByRole("button", { name: "Start the check" }).click();
  await answer(page, true);
  await page.goto(`/fokus/roadmap/${id}/m/0`);
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(page.getByText("Question 1 of 4")).toBeVisible();
  await expect(page.locator(".quiz-opt.picked")).toHaveCount(0);
  await answer(page, true);
  await page.goto("/fokus/settings");
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page).toHaveURL(/\/login/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("fokus.checks.v1"))).toBeNull();
});

test("a pass that could not be saved is still there after the app was closed", async ({ page }) => {
  const id = await openModule(page, ["Tables", "Keys"]);
  await page.route(/\/toggle$/, (r) => r.fulfill({ status: 502, body: "" }));
  await page.getByRole("button", { name: "Start the check" }).click();
  for (let i = 0; i < 4; i++) {
    await answer(page, true);
    await goOn(page);
  }
  await expect(page.getByText("Your result is not saved yet.")).toBeVisible();
  await page.unroute(/\/toggle$/);
  await page.goto(`/fokus/roadmap/${id}/m/0`);
  await page.getByRole("button", { name: "See my result" }).click();
  await page.getByRole("button", { name: "Save my progress" }).click();
  await expect(page.getByText("This module is done.")).toBeVisible();
  expect(await doneOnServer(page, id)).toEqual([true, false]);
});

test("only a finished module is green, and the outline says which ones are done", async ({ page }) => {
  const titles = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
  const id = await openModule(page, titles);
  await page.evaluate((rid) => fetch(`/fokus/api/roadmaps/${rid}/toggle`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ index: 0 }) }), id);
  await page.goto(`/fokus/roadmap/${id}`);
  await expect(page.locator(".cell-step")).toHaveCount(9);
  const colours = await page.locator(".cell-step").evaluateAll((all) => all.map((el) => getComputedStyle(el).backgroundColor));
  // done, up next, and one colour for all the others
  expect(new Set(colours.slice(2)).size).toBe(1);
  expect(new Set(colours).size).toBe(3);
  const outline = page.getByRole("navigation", { name: "Course contents" });
  await expect(outline.getByRole("link", { name: "One Done" })).toBeVisible();
  await expect(outline.getByRole("link", { name: "Two", exact: true })).toBeVisible();
});
