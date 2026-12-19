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

  test("every protected route shows a visitor the landing page, with no app chrome", async ({ page }) => {
    for (const path of [ui.roadmap(1), "/fokus/roadmap/1/m/0", "/fokus/settings", "/fokus/admin"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toContainText("Type any topic.");
      await expect(page.locator("text=Sign out")).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
    }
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
