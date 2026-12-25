import { test, expect, ui, apiClient, signUp, uniqueName, seedRoadmap, apiBase } from "../fixtures";
import type { Page } from "@playwright/test";

// what happens when a learner deletes something, when the server does not answer,
// and when the account leaves the device

const answers = (path: string) => new RegExp(`/api${path}(\\?|$)`);

async function signedIn(page: Page, topic = "Origami") {
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_rec");
  await signUp(api, name);
  const id = await seedRoadmap(name, topic, ["Folding the base", "The crane", "Reading diagrams"]);
  await api.dispose();
  await page.goto(ui.login);
  await page.getByLabel("Username").fill(name);
  await page.getByRole("textbox", { name: "Password" }).fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  return id;
}

// the page's own requests only: a service worker would answer some of them from its cache
async function withoutServiceWorker(page: Page) {
  await page.addInitScript(() => {
    navigator.serviceWorker.register = () => Promise.reject(new Error("off for this test"));
  });
}

test("deleting a roadmap asks first, and only a yes deletes it", async ({ page }) => {
  await signedIn(page);
  const bin = page.getByRole("button", { name: "Delete Origami" });
  await bin.click();
  const dialog = page.getByRole("alertdialog", { name: "Delete roadmap" });
  await expect(dialog).toContainText('Delete the roadmap "Origami"?');
  // in the middle of the screen, over a page that is dimmed to its edges
  const box = (await dialog.boundingBox())!;
  expect(Math.abs(box.y + box.height / 2 - 400)).toBeLessThan(2);
  expect(await page.locator(".dialog-backdrop").boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 800 });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  // tab goes round inside the dialog
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Delete" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(bin).toBeFocused();
  await expect(page.locator(".roadmap-card")).toHaveCount(1);

  await bin.click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".roadmap-card")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "What do you want to learn?" })).toBeVisible();
});

test("a roadmap can be deleted from its own page, and all of them from settings", async ({ page }) => {
  const id = await signedIn(page);
  await page.goto(ui.roadmap(id));
  await page.getByRole("button", { name: "Delete this roadmap" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "What do you want to learn?" })).toBeVisible();

  await signedInAgainWithOne(page);
  await page.goto("/fokus/settings");
  await page.getByRole("button", { name: "Delete all roadmaps" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("0 roadmaps are saved to your account")).toBeVisible();
});

async function signedInAgainWithOne(page: Page) {
  await page.locator("text=Sign out").click();
  await expect(page).toHaveURL(/\/login/);
  await signedIn(page, "Pottery");
}

test("a server that fails is not an empty account or a missing page, and Retry brings it back", async ({ page }) => {
  await withoutServiceWorker(page);
  const id = await signedIn(page);
  const down = (path: string) => page.route(answers(path), (r) => r.fulfill({ status: 502, body: "bad gateway" }));

  await down("/roadmaps");
  await down("/activity");
  await page.goto(ui.root);
  await expect(page.getByText("Your roadmaps could not load right now.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What do you want to learn?" })).toHaveCount(0);
  await expect(page.getByText("Activity could not load right now.")).toBeVisible();
  await page.unrouteAll();
  await page.locator(".dash-main").getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".roadmap-card")).toHaveCount(1);
  await page.locator(".activity-card").getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".activity-legend")).toBeVisible();

  await down(`/roadmaps/${id}`);
  for (const [path, heading] of [[ui.roadmap(id), "This roadmap could not load"], [`${ui.roadmap(id)}/m/0`, "This module could not load"]]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  }
  await page.unrouteAll();
  await page.locator(".page").getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Folding the base");

  // a roadmap that is really gone still says so
  await page.goto(ui.roadmap(999999));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Not found");
});

test("a saved copy opens offline, but a module cannot be completed there", async ({ page }) => {
  await withoutServiceWorker(page);
  const id = await signedIn(page);
  await page.goto(ui.roadmap(id));
  await page.getByRole("button", { name: "Save this roadmap offline" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.route(/\/api\//, (r) => r.abort());
  // the last signed-in name stays, so a reload without a server is not a sign out
  await page.goto(`${ui.roadmap(id)}/m/0`);
  await expect(page.getByText("Offline copy. Guides already saved read fine.")).toBeVisible();
  await expect(page.getByText("Saving progress needs a connection.")).toBeVisible();
});

test("an ended session asks for the password, then returns to the same page", async ({ page }) => {
  const id = await signedIn(page);
  await page.goto(ui.roadmap(id));
  await page.getByRole("button", { name: "Save this roadmap offline" }).click();
  await page.context().clearCookies();
  await page.locator(".cell-name").first().click();
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(`/roadmap/${id}/m/0`)}$`));
  await expect(page.getByLabel("Username")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("fokus.offline.v1"))).toBeNull();
});

test("signing out leaves nothing of the account on the device", async ({ page }) => {
  const id = await signedIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto(ui.roadmap(id));
  await page.getByRole("button", { name: "Save this roadmap offline" }).click();
  const cachedReads = () => page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys())
      for (const req of await (await caches.open(name)).keys()) urls.push(req.url);
    return urls.filter((u) => u.includes("/api/"));
  });
  await expect.poll(async () => (await cachedReads()).length).toBeGreaterThan(0);

  await page.goto("/fokus/settings");
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page).toHaveURL(/\/login/);
  await expect.poll(cachedReads).toEqual([]);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("fokus.")))).toEqual([]);
});

test("closing the topic check hands the keyboard back to the topic box", async ({ page }) => {
  await signedIn(page);
  await page.route(answers("/validate-topic"), (r) => r.fulfill({ json: { ok: false, suggestions: ["origami"] } }));
  const box = page.getByRole("textbox", { name: "Topic to learn" });
  await box.fill("asdfghjkl");
  await box.press("Enter");
  await expect(page.getByRole("button", { name: "origami", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(box).toBeFocused();
});

test("every page names itself in the browser tab", async ({ page }) => {
  await page.goto(ui.root);
  await expect(page).toHaveTitle("FOKUS, learn anything module by module");
  await page.goto(ui.login);
  await expect(page).toHaveTitle("Sign in | FOKUS");
  const id = await signedIn(page);
  await expect(page).toHaveTitle("My roadmaps | FOKUS");
  await page.goto(ui.roadmap(id));
  await expect(page).toHaveTitle("Origami | FOKUS");
  await page.goto(`${ui.roadmap(id)}/m/1`);
  await expect(page).toHaveTitle("Module 2, The crane | FOKUS");
});
