import { test, expect, ui, apiClient, signUp, uniqueName, seedRoadmap, apiBase } from "../fixtures";


async function uiLogin(page: import("@playwright/test").Page, username: string, password: string) {
  await page.goto(ui.login);
  await page.getByPlaceholder("3-24 letters, numbers or _").fill(username);
  await page.getByPlaceholder("At least 6 characters").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
}

test.describe("signed out", () => {
  test("the landing page sells one thing and sends visitors to the form", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(ui.root);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Type any topic.");
    await expect(page.getByRole("link", { name: "Create account" }).first()).toHaveAttribute("href", "/fokus/login?tab=register");
    await expect(page.getByRole("link", { name: "Sign in" }).first()).toHaveAttribute("href", "/fokus/login");
    expect(errors).toEqual([]);
  });

  test("the login page switches between sign in and create account, and shows the server's error", async ({ page }) => {
    await page.goto(ui.login);
    await expect(page.getByRole("tab", { name: "Sign in" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Create account" }).click();
    await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
    await page.getByRole("tab", { name: "Sign in" }).click();
    await page.getByPlaceholder("3-24 letters, numbers or _").fill("no_such_user_here");
    await page.getByPlaceholder("At least 6 characters").fill("whatever-1");
    await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).not.toHaveURL(/dashboard|roadmap/);
  });

  test("the arrow keys switch the tabs, and a new account keeps its rules in view", async ({ page }) => {
    await page.goto(ui.login);
    await page.getByRole("tab", { name: "Sign in" }).focus();
    await page.keyboard.press("ArrowRight");
    const create = page.getByRole("tab", { name: "Create account" });
    await expect(create).toBeFocused();
    await expect(create).toHaveAttribute("aria-selected", "true");
    await page.getByLabel("Username").fill("someone");
    await expect(page.getByText("3 to 24 letters, numbers or underscores")).toBeVisible();
  });

  test("a visitor on a protected route is sent to the form, remembering where they were going", async ({ page }) => {
    for (const path of [ui.roadmap(1), "/fokus/roadmap/1/m/0", "/fokus/settings", "/fokus/admin"]) {
      await page.goto(path);
      // the router sees paths without the /fokus mount prefix
      await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path.replace("/fokus", ""))}`));
      await expect(page.getByPlaceholder("3-24 letters, numbers or _")).toBeVisible();
    }
  });

  test("an unknown address gets a not found page with a way back", async ({ page }) => {
    await page.goto("/fokus/nowhere-at-all");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Not found");
    await page.getByRole("link", { name: "Go to FOKUS" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Type any topic.");
  });
});

test.describe("signed in", () => {
  test("sign in lands on the dashboard with the create box, sign out returns to the form", async ({ page }) => {
    const api = await apiClient(apiBase);
    const name = uniqueName("pw_ui");
    await signUp(api, name);
    await api.dispose();
    await uiLogin(page, name, "pw-pass-123");
    await expect(page).toHaveURL(/\/fokus\/?$/, { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "New roadmap" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
    await page.locator("text=Sign out").click();
    await expect(page).toHaveURL(/\/login/);
    // the session is gone on the server too, a reload stays on the landing page
    await page.goto(ui.root);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Type any topic.");
  });

  test("after signing in from a redirect the learner lands on the page they asked for, and a crafted next stays inside the app", async ({ page }) => {
    const api = await apiClient(apiBase);
    const name = uniqueName("pw_next");
    await signUp(api, name);
    const id = await seedRoadmap(name, "Origami", ["Folding the base", "The crane"]);
    await api.dispose();
    await page.goto(ui.roadmap(id));
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByPlaceholder("3-24 letters, numbers or _").fill(name);
    await page.getByPlaceholder("At least 6 characters").fill("pw-pass-123");
    await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
    await expect(page).toHaveURL(new RegExp(`/roadmap/${id}$`));
    await expect(page.locator(".cell-name")).toHaveCount(2);
    await page.goto(ui.root);
    await page.locator("text=Sign out").click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/fokus/login?next=//evil.example/phish");
    await page.getByPlaceholder("3-24 letters, numbers or _").fill(name);
    await page.getByPlaceholder("At least 6 characters").fill("pw-pass-123");
    await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
    await expect(page).toHaveURL(/\/fokus\/?$/);
    await expect(page.getByRole("button", { name: "New roadmap" })).toBeVisible();
  });

  test("the dashboard lists roadmaps as cards with their progress", async ({ page }) => {
    const api = await apiClient(apiBase);
    const name = uniqueName("pw_uicards");
    await signUp(api, name);
    await seedRoadmap(name, "Origami", ["Folding the base", "The crane", "Reading diagrams"]);
    await api.dispose();

    await uiLogin(page, name, "pw-pass-123");
    await expect(page).toHaveURL(/\/fokus\/?$/, { timeout: 15_000 });
    const card = page.locator(".roadmap-card", { hasText: "Origami" });
    await expect(card).toBeVisible();
    await expect(card).toContainText("0/3");
    await card.click();
    await expect(page).toHaveURL(/\/roadmap\/\d+/);
    await expect(page.locator(".cell-name")).toHaveText(["Folding the base", "The crane", "Reading diagrams"]);
    await expect(page.locator(".row-state.next")).toHaveText("Up next");
  });

  test("a long topic never pushes the progress counts out of the side menu", async ({ page }) => {
    const api = await apiClient(apiBase);
    const name = uniqueName("pw_side");
    await signUp(api, name);
    await seedRoadmap(name, "Introduction to database systems and structured queries", ["One", "Two", "Three", "Four", "Five"]);
    await api.dispose();
    await page.goto(ui.login);
    await page.getByPlaceholder("3-24 letters, numbers or _").fill(name);
    await page.getByPlaceholder("At least 6 characters").fill("pw-pass-123");
    await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
    const count = page.locator(".sidebar .side-roadmap-count");
    await expect(count).toHaveText("0/5");
    const [countBox, sidebarBox] = [await count.boundingBox(), await page.locator(".sidebar").boundingBox()];
    expect(countBox!.x + countBox!.width).toBeLessThanOrEqual(sidebarBox!.x + sidebarBox!.width);
  });

  test("nonsense in the create box opens the did-you-mean panel and creates nothing", async ({ page }) => {
    test.setTimeout(90_000);
    const api = await apiClient(apiBase);
    const name = uniqueName("pw_uigate");
    await signUp(api, name);
    await api.dispose();
    await uiLogin(page, name, "pw-pass-123");
    await expect(page).toHaveURL(/\/fokus\/?$/, { timeout: 15_000 });
    const box = page.getByRole("textbox", { name: "Topic to learn" });
    await box.fill("asdfghjklqwezxc");
    await expect(page.getByRole("button", { name: "New roadmap" })).toBeEnabled();
    await page.getByRole("button", { name: "New roadmap" }).click();
    const panel = page.getByRole("alertdialog", { name: "topic check" });
    await expect(panel).toBeVisible({ timeout: 45_000 });
    await expect(panel.locator(".gate-title")).toHaveText(/./);
    // suggestions come from a wikipedia search, so they can be empty. chips only exist with suggestions
    const chips = await panel.locator(".gate-chip").count();
    if (chips > 0) await expect(panel.getByText("Did you mean any of these?")).toBeVisible();
    else await expect(panel.getByText("Did you mean any of these?")).toHaveCount(0);
    // a refusal leaves nothing behind
    await page.goto(ui.root);
    await expect(page.getByText("Nothing yet, create one on the dashboard")).toBeVisible();
  });
});
