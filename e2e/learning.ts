// a module with its guide, videos and check already written, so the learning flow
// runs in every test run without the model
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const QUESTIONS = [
  { q: "What is one row?", options: ["A column", "One book", "A table", "A name"], answer: 1 },
  { q: "What tells two members apart?", options: ["An id", "A colour", "A shelf", "A date"], answer: 0 },
  { q: "What goes wrong in one big table?", options: ["Nothing", "It is too small", "Facts are repeated", "It has rows"], answer: 2 },
  { q: "Why do columns have types?", options: ["For looks", "For names", "For order", "To refuse wrong values"], answer: 3 },
].map((q) => ({ ...q, kind: "recall", concept: "tables", why: "This is the reason, in one sentence that explains it." }));

export const WRITTEN = {
  content: "What this module is about.",
  detail: { v: 3, content: "A guide paragraph. ".repeat(60), worked: null, sources: [] },
  resources: { videos: [{ id: "HXV3zeQKqGY", title: "A video", channel: "A channel", length: "5:00" }], links: [] },
  quiz: { v: 2, questions: QUESTIONS, pass: 3 },
};

// answers the question on the screen, rightly or wrongly, and stops at the explanation
export async function answer(page: Page, rightly: boolean) {
  const text = await page.locator(".quiz-q-text").textContent();
  const question = QUESTIONS.find((q) => q.q === text)!;
  const pick = rightly ? question.answer : (question.answer + 1) % 4;
  await page.locator(".quiz-opt").nth(pick).click();
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.locator(".quiz-why")).toContainText(rightly ? "Correct." : "Not quite.");
}

export const goOn = async (page: Page) => {
  await page.waitForTimeout(400); // a tap this soon after the answer counts as a double tap
  await page.getByRole("button", { name: /^(Next question|See my result)$/ }).click();
};
