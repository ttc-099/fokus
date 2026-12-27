import { test, expect, ui, apiClient, signUp, uniqueName, seedRoadmap, apiBase } from "../fixtures";
import { WRITTEN } from "../learning";
import type { Page } from "@playwright/test";

// what happens when a learner is quick, changes their mind or loses the connection

async function learner(page: Page, extra: object = WRITTEN) {
  await page.route(/youtube/, (r) => r.abort());
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_steady");
  await signUp(api, name);
  const id = await seedRoadmap(name, "Databases", ["Tables", "Keys"], extra);
  await api.dispose();
  await page.goto(`/fokus/login?next=/roadmap/${id}`);
  await page.getByLabel("Username").fill(name);
  await page.getByRole("textbox", { name: "Password" }).fill("pw-pass-123");
  await page.locator("form button[type=submit]").click();
  await expect(page.locator(".cell-name").first()).toBeVisible();
  return id;
}

test("a double tap on Check answer still shows the reason", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); // the button stays in its place here
  const id = await learner(page);
  await page.goto(`${ui.roadmap(id)}/m/0`);
  await page.getByRole("button", { name: "Start the check" }).click();
  await page.locator(".quiz-opt").first().click();
  const spot = (await page.locator(".quiz-foot button").boundingBox())!;
  for (const wait of [120, 0]) {
    await page.mouse.click(spot.x + 20, spot.y + 20);
    await page.waitForTimeout(wait);
  }
  await expect(page.locator(".quiz-why")).toContainText("This is the reason");
  await expect(page.locator(".quiz-progress")).toContainText("Question 1 of 4");
});

test("a check written after the learner has left does not pull them back", async ({ page }) => {
  const id = await learner(page, { ...WRITTEN, quiz: null });
  let written = () => {};
  const wait = new Promise<void>((resolve) => { written = resolve; });
  await page.route(/\/quiz$/, async (r) => {
    await wait;
    const roadmap = await (await page.request.get(`${apiBase}/api/roadmaps/${id}`)).json();
    roadmap.modules[0].quiz = WRITTEN.quiz;
    await r.fulfill({ json: roadmap });
  });
  await page.goto(`${ui.roadmap(id)}/m/0`);
  await page.getByRole("button", { name: "Start the check" }).click();
  await expect(page.getByText("Writing your questions...")).toBeVisible();
  await page.getByRole("link", { name: "My roadmaps" }).first().click();
  await expect(page.locator(".continue-card")).toBeVisible();
  const answered = page.waitForResponse(/\/quiz$/);
  written();
  await answered;
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/fokus\/?$/);
  await expect(page.locator(".continue-card")).toBeVisible();
});

test("signing out without a connection is finished as soon as there is one", async ({ page }) => {
  await learner(page);
  await page.route(/auth\/logout/, (r) => r.abort());
  await page.goto(ui.root);
  await page.getByText("Sign out").click();
  await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
  // the server still knows the session, and the app must not let anyone in with it
  expect((await page.request.get(`${apiBase}/api/me`)).status()).toBe(200);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
  await page.unroute(/auth\/logout/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
  expect((await page.request.get(`${apiBase}/api/me`)).status()).toBe(401);
});

test("the back button closes the picker and the delete dialog, and tab stays inside", async ({ page }) => {
  const id = await learner(page);
  for (const [button, dialog] of [["Change the icon and colour", "dialog"], ["Delete", "alertdialog"]] as const) {
    await page.getByRole("button", { name: button }).first().click();
    await expect(page.getByRole(dialog)).toBeVisible();
    for (const key of ["Shift+Tab", "Tab", "Tab", "Tab", "Tab", "Tab"]) {
      await page.keyboard.press(key);
      expect(await page.getByRole(dialog).evaluate((box) => box.contains(document.activeElement))).toBe(true);
    }
    await page.goBack();
    await expect(page.getByRole(dialog)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/roadmap/${id}$`));
  }
});

test("only the field at fault turns red", async ({ page }) => {
  await page.goto(`${ui.login}?tab=register`);
  await page.getByLabel("Username").fill(uniqueName("pw_red"));
  await page.getByRole("textbox", { name: "Password" }).fill("abc");
  await page.locator("form button[type=submit]").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Password" })).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Username")).not.toHaveAttribute("aria-invalid", "true");
});

test("a new page takes the focus, and home shows its cards at once", async ({ page }) => {
  await learner(page);
  await page.route(/\/api\/review/, async (r) => { await new Promise((go) => setTimeout(go, 500)); await r.continue(); });
  await page.getByRole("link", { name: "My roadmaps" }).first().click();
  await expect(page.locator(".continue-card")).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("main");
  const shift = await page.evaluate(() => new Promise<number>((done) => {
    let sum = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) sum += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    setTimeout(() => done(sum), 400);
  }));
  expect(shift).toBeLessThan(0.1);
});

test("a roadmap that takes long can be cancelled, and its late answer changes nothing", async ({ page }) => {
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_cancel");
  await signUp(api, name);
  await api.dispose();
  await page.goto(ui.login);
  await page.getByLabel("Username").fill(name);
  await page.getByRole("textbox", { name: "Password" }).fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  const topic = page.getByRole("textbox", { name: "Topic to learn" });
  await expect(topic).toBeVisible();

  let answer = () => {};
  const held = new Promise<void>((done) => { answer = done; });
  let asked = "";
  await page.route(/\/api\/validate-topic$/, (r) => r.fulfill({ json: { ok: true, suggestions: [] } }));
  await page.route(/\/api\/roadmaps$/, async (r) => {
    if (r.request().method() !== "POST") return r.continue();
    asked = r.request().postDataJSON().run;
    await held;
    await r.fulfill({ json: { id: 999, topic: "origami", modules: [], created_at: 0 } });
  });
  await topic.fill("origami");
  await page.getByRole("button", { name: "New roadmap" }).click();
  await expect(page.getByText("Researching your topic")).toBeVisible();
  const [told] = await Promise.all([
    page.waitForRequest(/\/api\/roadmaps\/cancel$/),
    page.getByRole("button", { name: "Cancel" }).click(),
  ]);
  expect(told.postDataJSON().run).toBe(asked);
  // the box is ready again, with the topic still in it
  await expect(topic).toBeFocused();
  await expect(topic).toHaveValue("origami");
  await expect(page.getByRole("button", { name: "New roadmap" })).toBeEnabled();

  const late = page.waitForResponse((r) => /\/api\/roadmaps$/.test(r.url()) && r.request().method() === "POST");
  answer();
  await late;
  await page.waitForTimeout(200);
  await expect(page).toHaveURL(/\/fokus\/?$/);
  await expect(page.getByRole("button", { name: "New roadmap" })).toBeEnabled();
});

test("every release names its own offline cache", async ({ page }) => {
  // with one name for all releases, a phone without a connection kept opening the old app
  await page.goto("/fokus/login");
  const script = await page.locator("script[src*='/assets/']").getAttribute("src");
  const release = script!.match(/index-(.+)\.js$/)![1];
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => caches.keys())).toEqual([expect.stringContaining(release)]);
});
