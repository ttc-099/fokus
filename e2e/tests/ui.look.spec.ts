import { test, expect, ui, apiClient, signUp, uniqueName, seedRoadmap, apiBase } from "../fixtures";
import type { Page } from "@playwright/test";

// the 3D icon and the colour of a roadmap

async function learner(page: Page, topic: string) {
  await page.route(/youtube/, (r) => r.abort());
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_look");
  await signUp(api, name);
  const id = await seedRoadmap(name, topic, ["One", "Two"]);
  await api.dispose();
  await page.goto(`/fokus/login?next=/roadmap/${id}`);
  await page.getByLabel("Username").fill(name);
  await page.getByRole("textbox", { name: "Password" }).fill("pw-pass-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.locator(".cell-name").first()).toBeVisible();
  return id;
}

const banner = (page: Page) => page.locator(".roadmap-head-main");

test("a topic brings its own icon, and one without a match gets the books", async ({ page }) => {
  await learner(page, "Machine learning for beginners");
  await expect(banner(page).locator("img")).toHaveAttribute("src", /robot/);
  // a real picture, not a broken one
  await expect.poll(() => banner(page).locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(256);
  await page.goto(ui.root);
  await expect(page.locator(".roadmap-card img")).toHaveAttribute("src", /robot/);
  await page.locator("text=Sign out").click();
  await learner(page, "Zzyzx");
  await expect(banner(page).locator("img")).toHaveAttribute("src", /books/);
});

test("a picked icon and colour show in the preview, are saved, and are used everywhere", async ({ page }) => {
  const id = await learner(page, "Origami");
  const edit = page.getByRole("button", { name: "Change the icon and colour" });
  await edit.click();
  const dialog = page.getByRole("dialog", { name: "Icon and colour" });
  await expect(dialog.getByRole("radio", { name: "Swan" })).toBeChecked();
  await dialog.getByRole("radio", { name: "Teal", exact: true }).check();
  await dialog.getByRole("searchbox", { name: "Search icons" }).fill("jazz");
  await expect(dialog.locator(".look-icon")).toHaveCount(1);
  await dialog.getByRole("radio", { name: "Saxophone" }).check();
  await expect(dialog.locator(".topic-banner")).toHaveClass(/cell-6/);
  await expect(dialog.locator(".topic-banner img")).toHaveAttribute("src", /saxophone/);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
  await expect(banner(page)).toHaveClass(/cell-6/);
  await page.goto(ui.root);
  for (const place of [".continue-card", ".roadmap-card"]) {
    await expect(page.locator(place)).toHaveClass(/cell-6/);
    await expect(page.locator(`${place} img`)).toHaveAttribute("src", /saxophone/);
  }
  await expect(page.locator(".side-roadmap")).toHaveClass(/cell-6/);

  // the banner of a module is the banner of its topic
  await page.goto(`${ui.roadmap(id)}/m/0`);
  await expect(page.locator(".module-hero")).toHaveClass(/cell-6/);
  await expect(page.locator(".module-hero img")).toHaveAttribute("src", /saxophone/);

  // leaving without saving changes nothing, and a failed save says so
  await page.goto(ui.roadmap(id));
  await edit.click();
  await dialog.getByRole("radio", { name: "Red", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(banner(page)).toHaveClass(/cell-6/);
  await page.route(/\/look$/, (r) => r.fulfill({ status: 502, body: "" }));
  await edit.click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
});
