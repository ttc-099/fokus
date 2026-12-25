import { test, expect, ui, apiClient, signUp, uniqueName, seedRoadmap, apiBase } from "../fixtures";
import { WRITTEN } from "../learning";
import type { Page } from "@playwright/test";

// what a learner must never lose: the way into the account, and guides saved for later

const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });

test("a new account gets a recovery code, and the code sets a new password", async ({ page }) => {
  const name = uniqueName("pw_keep");
  await page.goto(`${ui.login}?tab=register`);
  await field(page, "Username").fill(name);
  await field(page, "Password").fill("first-pass-1");
  await page.locator("form button[type=submit]").click();
  await expect(page.getByRole("heading", { name: "Save your recovery code" })).toBeFocused();
  const code = (await page.locator(".recovery-code").textContent())!;
  await page.getByRole("button", { name: "I have saved it" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Hello, ${name}`);

  await page.getByText("Sign out").click();
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeFocused();
  await field(page, "Username").fill(name);
  await field(page, "Recovery code").fill("AAAA-AAAA-AAAA-AAAA");
  await field(page, "New password").fill("second-pass-2");
  await page.getByRole("button", { name: "Set the new password" }).click();
  await expect(page.getByRole("alert")).toHaveText("That username and recovery code do not match.");
  await expect(field(page, "Recovery code")).toHaveAttribute("aria-invalid", "true");
  await field(page, "Recovery code").fill(code.toLowerCase());
  await page.getByRole("button", { name: "Set the new password" }).click();
  await expect(page.getByText("Your old code no longer works.")).toBeVisible();
  expect(await page.locator(".recovery-code").textContent()).not.toBe(code);
  await page.getByRole("button", { name: "I have saved it" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Hello, ${name}`);

  // a lost code is replaced in the settings, with the password
  await page.goto("/fokus/settings");
  await page.getByRole("button", { name: "Make a new code" }).click();
  await field(page, "Password").fill("first-pass-1");
  await page.getByRole("button", { name: "Make the code" }).click();
  await expect(page.getByRole("alert")).toHaveText("That password is not right.");
  await field(page, "Password").fill("second-pass-2");
  await page.getByRole("button", { name: "Make the code" }).click();
  await expect(page.locator(".recovery-code")).toHaveText(/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
});

// a roadmap whose guides are written by this test, up to the point where the server says no
async function guides(page: Page, refuseAt = Infinity) {
  await page.addInitScript(() => { navigator.serviceWorker.register = () => Promise.reject(new Error("off for this test")); });
  await page.route(/youtube/, (r) => r.abort());
  const api = await apiClient(apiBase);
  const name = uniqueName("pw_offline");
  await signUp(api, name);
  const id = await seedRoadmap(name, "Databases", ["Tables", "Keys", "Joins"], { content: "About it.", done: false });
  await api.dispose();
  await page.goto(`/fokus/login?next=/roadmap/${id}`);
  await field(page, "Username").fill(name);
  await field(page, "Password").fill("pw-pass-123");
  await page.locator("form button[type=submit]").click();
  await expect(page.locator(".cell-name").first()).toBeVisible();
  const roadmap = await (await page.request.get(`${apiBase}/api/roadmaps/${id}`)).json();
  const limit = { at: refuseAt };
  await page.route(/\/detail$/, async (r) => {
    const { index } = r.request().postDataJSON();
    if (index >= limit.at) return r.fulfill({ status: 429, json: { error: "You have asked for a lot at once." } });
    roadmap.modules[index].detail = { ...WRITTEN.detail, content: `The guide of module ${index + 1}. `.repeat(20) };
    return r.fulfill({ json: roadmap });
  });
  return { id, limit };
}

test("Save offline fetches every guide, and each one opens without a connection", async ({ page }) => {
  const { id } = await guides(page);
  await page.getByRole("button", { name: "Save this roadmap offline" }).click();
  await expect(page.getByText("All 3 guides are saved on this device.")).toBeVisible();
  await page.route(/\/api\//, (r) => r.abort());
  for (const n of [1, 2, 3]) {
    await page.goto(`${ui.roadmap(id)}/m/${n - 1}`);
    await expect(page.locator(".guide-body")).toContainText(`The guide of module ${n}.`);
  }
});

test("when the limit is reached the copy says what it has, and the rest can follow", async ({ page }) => {
  const { limit } = await guides(page, 1);
  await page.getByRole("button", { name: "Save this roadmap offline" }).click();
  await expect(page.getByRole("alert")).toHaveText("You have asked for a lot at once.");
  await expect(page.getByText("1 of 3 guides are saved on this device.")).toBeVisible();
  limit.at = Infinity;
  await page.getByRole("button", { name: "Save the rest" }).click();
  await expect(page.getByText("All 3 guides are saved on this device.")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
