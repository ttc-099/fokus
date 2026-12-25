import { test, expect, ui, apiClient, signUp, uniqueName, seedRoadmap, apiBase } from "../fixtures";
import { WRITTEN, answer, goOn } from "../learning";
import type { Page } from "@playwright/test";

// 390 px wide: nothing may stick out of the viewport and every page must stay usable

async function fits(page: Page, label: string) {
  const [scrollW, clientW] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(scrollW, `${label} overflows horizontally`).toBeLessThanOrEqual(clientW);
}

test("landing and login fit a phone screen", async ({ page }) => {
  await page.goto(ui.root);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await fits(page, "landing");
  await page.goto(ui.login);
  await expect(page.getByPlaceholder("3-24 letters, numbers or _")).toBeVisible();
  await fits(page, "login");
});

test("a learner with a roadmap can open every page of it on a phone", async ({ page }) => {
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_phone");
  await signUp(api, name);
  await seedRoadmap(name, "Origami", ["Folding the base", "The crane", "Reading diagrams", "Wet folding", "Modular designs"]);
  await api.dispose();

  await page.goto(ui.login);
  await page.getByPlaceholder("3-24 letters, numbers or _").fill(name);
  await page.getByPlaceholder("At least 6 characters").fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page).toHaveURL(/\/fokus\/?$/, { timeout: 15_000 });
  await fits(page, "dashboard");

  // every tab opens its page, and the page says which one it is
  const tabs = page.getByRole("navigation", { name: "Main" });
  for (const [tab, heading] of [["Review", "Daily review"], ["New", "What do you want to learn?"], ["Roadmaps", "My roadmaps"]]) {
    await tabs.getByRole("link", { name: tab }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(tabs.locator("[aria-current=page]")).toContainText(tab);
    await fits(page, tab);
  }
  await page.locator(".roadmap-row", { hasText: "Origami" }).click();
  await expect(page.locator(".cell-name").first()).toBeVisible();
  await fits(page, "roadmap");
  // the page is the list of modules, so the bar that opens that list stays away
  await expect(page.locator(".course-bar")).toBeHidden();

  await page.locator(".cell-name").first().click();
  await expect(page.getByRole("heading", { name: /Watch/ })).toBeVisible();
  await fits(page, "module");
  await expect(tabs).toHaveCount(0); // the lesson has the whole screen
  const toggle = page.locator(".course-toggle");
  await expect(toggle).toContainText("Module 1 of 5");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.locator(".course-sub", { hasText: "Wet folding" }).click();
  await expect(toggle).toContainText("Module 4 of 5");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("link", { name: "Back to the roadmap" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Origami");

  await tabs.getByRole("link", { name: "Home" }).click();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await fits(page, "settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
});

test("the daily review opens over the page, and the back button of the phone closes it", async ({ page }) => {
  await page.route(/youtube/, (r) => r.abort());
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_back");
  await signUp(api, name);
  await seedRoadmap(name, "Databases", ["Tables"], { ...WRITTEN, done: true, doneAt: Date.now() / 1000 - 2 * 86400 });
  await api.dispose();
  await page.goto("/fokus/login?next=/review");
  await page.getByPlaceholder("3-24 letters, numbers or _").fill(name);
  await page.getByPlaceholder("At least 6 characters").fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "4 questions ready" })).toBeVisible();
  await expect(page.locator(".tab-count")).toContainText("4");
  await page.getByRole("button", { name: "Start" }).click();
  await answer(page, true);
  // the button at the bottom is on top of everything
  await goOn(page);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "3 questions ready" })).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  for (let i = 0; i < 3; i++) {
    await answer(page, true);
    await goOn(page);
  }
  await expect(page.locator(".quiz-score")).toHaveText("You remembered 3 of 3");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: "Nothing to review today" })).toBeVisible();
  await expect(page.locator(".tab-count")).toHaveCount(0);
});

test("a long topic is cut at its end in the bar of a module, never at its start", async ({ page }) => {
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_back");
  await signUp(api, name);
  const id = await seedRoadmap(name, "Introduction to database systems and structured queries", ["Tables", "Keys"]);
  await api.dispose();
  await page.goto(`/fokus/login?next=/roadmap/${id}/m/0`);
  await page.getByPlaceholder("3-24 letters, numbers or _").fill(name);
  await page.getByPlaceholder("At least 6 characters").fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  const topic = page.locator(".course-toggle-topic");
  const [text, count] = [(await topic.boundingBox())!, (await page.locator(".course-toggle-count").boundingBox())!];
  expect(text.x).toBeGreaterThanOrEqual(16);
  expect(text.x + text.width).toBeLessThanOrEqual(count.x);
});

test("on a phone every question stays on the screen with its explanation and the way on", async ({ page }) => {
  // without the glide the page is in its final place at once, so it can be measured
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/youtube/, (r) => r.abort());
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_quiz");
  await signUp(api, name);
  const id = await seedRoadmap(name, "Databases", ["Tables", "Keys"], WRITTEN);
  await api.dispose();
  await page.goto(`/fokus/login?next=/roadmap/${id}/m/0`);
  await page.getByPlaceholder("3-24 letters, numbers or _").fill(name);
  await page.getByPlaceholder("At least 6 characters").fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await page.getByRole("button", { name: "Start the check" }).click();
  // clear of the bar at the top and of the bottom edge
  const onScreen = async (selector: string) => {
    const box = (await page.locator(selector).boundingBox())!;
    expect(box.y, `${selector} is under the bars`).toBeGreaterThanOrEqual(56);
    expect(box.y + box.height, `${selector} is below the screen`).toBeLessThanOrEqual(844);
  };
  for (let i = 0; i < 4; i++) {
    await answer(page, i !== 1);
    await onScreen(".quiz-q-text");
    await onScreen(".quiz-foot");
    await goOn(page);
  }
  await expect(page.getByText("3 of 4 correct")).toBeVisible();
  await onScreen(".quiz-result");
  await fits(page, "quiz result");
  // leaving a passed check shows the way on in the page itself
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Continue to module 2" })).toBeVisible();
});

test("the admin tables scroll inside their cards on a phone", async ({ page }) => {
  const admin = process.env.FOKUS_TEST_ADMIN || "demoiro";
  const api = await apiClient(apiBase);
  const learner = uniqueName("pw_long");
  await signUp(api, learner);
  await seedRoadmap(learner, "Introduction to database systems and SQL", ["Tables", "Keys", "Joins", "Indexes", "Views"]);
  await api.call("POST", "/api/auth/register", { username: admin, password: "pw-admin-pass" }); // 409 once it exists
  await api.dispose();

  await page.goto(ui.login);
  await page.getByPlaceholder("3-24 letters, numbers or _").fill(admin);
  await page.getByPlaceholder("At least 6 characters").fill("pw-admin-pass");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  for (const tab of ["", "/usage", "/users", "/content"]) {
    await page.goto(`/fokus/admin${tab}`);
    await expect(page.locator(".admin-table").first()).toBeVisible();
    await fits(page, `admin${tab}`);
  }
});

test("the icon picker fits the screen, and its icons scroll inside it", async ({ page }) => {
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_sheet");
  await signUp(api, name);
  const id = await seedRoadmap(name, "Origami", ["One", "Two"]);
  await api.dispose();
  await page.goto(`/fokus/login?next=/roadmap/${id}`);
  await page.getByLabel("Username").fill(name);
  await page.getByRole("textbox", { name: "Password" }).fill("pw-pass-123");
  await page.locator("form button[type=submit]").click();
  // the words stand at the left, the icon at the right
  const title = (await page.locator(".roadmap-head-main h1").boundingBox())!;
  const icon = (await page.locator(".roadmap-head-main .topic-icon").boundingBox())!;
  expect(title.x + title.width).toBeLessThanOrEqual(icon.x);
  expect(await page.evaluate(async () => (await document.fonts.load('700 30px "Google Sans"')).length)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Change the icon and colour" }).click();
  const sheet = page.getByRole("dialog", { name: "Icon and colour" });
  await expect(sheet.getByRole("button", { name: "Save" })).toBeInViewport({ ratio: 1 });
  await expect(sheet.locator(".topic-banner")).toBeInViewport({ ratio: 1 });
  expect(await sheet.locator(".look-icons").evaluate((el) => el.scrollHeight > el.clientHeight + 200)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a long word of a topic shrinks the title and is never broken", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_long");
  await signUp(api, name);
  const topics = ["Introduction to statistics", "Electromagnetism", "Cryptocurrency", "Psychopharmacology"];
  const ids = [];
  for (const topic of topics) ids.push(await seedRoadmap(name, topic, ["Understanding thermodynamics"]));
  await api.dispose();
  await page.goto(`/fokus/login?next=/roadmap/${ids[0]}`);
  await page.getByLabel("Username").fill(name);
  await page.getByRole("textbox", { name: "Password" }).fill("pw-pass-123");
  await page.locator("form button[type=submit]").click();
  await expect(page.locator(".roadmap-head-main h1")).toBeVisible();
  // one box for each line a word stands on
  const broken = () => page.locator("h1.banner-title").evaluate((title) => {
    const text = title.firstChild!;
    return [...text.textContent!.matchAll(/\S+/g)].filter((word) => {
      const range = document.createRange();
      range.setStart(text, word.index!);
      range.setEnd(text, word.index! + word[0].length);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1;
    }).map((word) => word[0]);
  });
  for (const id of ids) {
    for (const path of [`/fokus/roadmap/${id}`, `/fokus/roadmap/${id}/m/0`]) {
      await page.goto(path);
      await expect(page.locator("h1.banner-title")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await broken()).toEqual([]);
    }
  }
});
