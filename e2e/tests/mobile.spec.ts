import { test, expect, ui, apiClient, signUp, uniqueName, seedRoadmap, apiBase } from "../fixtures";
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

  await page.locator(".roadmap-card").first().click();
  await expect(page.locator(".cell-name").first()).toBeVisible();
  await fits(page, "roadmap");
  const toggle = page.locator(".course-toggle");
  if (await toggle.isVisible()) {
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.click();
  }

  await page.locator(".cell-name").first().click();
  await expect(page.getByRole("heading", { name: /Watch/ })).toBeVisible();
  await fits(page, "module");
});
