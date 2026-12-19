/* eslint-disable @typescript-eslint/no-explicit-any -- api json is untyped in test fixtures */
import { test, expect } from "@playwright/test";
import { apiClient, signUp, uniqueName, apiBase } from "../fixtures";

// these tests spend real model calls (one roadmap, one module opened all the way) and need
// the Groq key the server reads itself. run with GENERATION=1.
const base = apiBase;

test.describe("a roadmap made by the model", () => {
  test("a real topic becomes 5 to 12 ordered modules", async () => {
    const api = await apiClient(base);
    await signUp(api, uniqueName("pw_gen"));
    const res = await api.call("POST", "/api/roadmaps", { topic: "origami" });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    const mods = res.json.modules;
    expect(mods.length).toBeGreaterThanOrEqual(5);
    expect(mods.length).toBeLessThanOrEqual(12);
    for (const m of mods) {
      expect(typeof m.title).toBe("string");
      expect(m.title.length).toBeGreaterThan(2);
      expect(m.done).toBeFalsy();
    }
    expect(new Set(mods.map((m: any) => m.title)).size).toBe(mods.length);
    expect(res.json.trace).toBeNull();
    await api.dispose();
  });

  test("a module gets a guide with a worked example and sources, three real videos, five course links and a quiz", async () => {
    test.setTimeout(240_000);
    const api = await apiClient(base);
    await signUp(api, uniqueName("pw_genmod"));
    const created = await api.call("POST", "/api/roadmaps", { topic: "juggling" });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    const id = created.json.id;

    const detail = await api.call("POST", `/api/roadmaps/${id}/detail`, { index: 0 });
    expect(detail.status, JSON.stringify(detail.json)).toBe(200);
    const guide = detail.json.modules[0].detail;
    expect(guide.v).toBeGreaterThanOrEqual(2);
    expect(guide.content.length).toBeGreaterThan(300);
    expect(guide.content).not.toMatch(/\bTODO\b|lorem ipsum/i);
    // sources come from a wikipedia search on topic plus module title, with a topic-only
    // retry. a module title that finds nothing usable leaves the guide ungrounded, which the
    // server allows on purpose, so the contract is wikipedia links when sources exist
    expect(Array.isArray(guide.sources)).toBe(true);
    for (const s of guide.sources) {
      expect(s.url).toMatch(/^https:\/\/en\.wikipedia\.org\/wiki\//);
      expect(s.title.length).toBeGreaterThan(0);
    }
    expect(guide.worked.steps.length).toBeGreaterThanOrEqual(2);
    expect(guide.worked.steps.length).toBeLessThanOrEqual(5);
    expect(guide.worked.steps[0]).not.toMatch(/^\d+[.)]/);

    const again = await api.call("POST", `/api/roadmaps/${id}/detail`, { index: 0 });
    expect(again.json.modules[0].detail.content).toBe(guide.content);

    const resources = await api.call("POST", `/api/roadmaps/${id}/resources`, { index: 0 });
    expect(resources.status, JSON.stringify(resources.json)).toBe(200);
    const r = resources.json.modules[0].resources;
    expect(r.videos).toHaveLength(3);
    for (const v of r.videos) {
      expect(v.id || v.videoId).toMatch(/^[\w-]{11}$/);
      expect(v.title.length).toBeGreaterThan(3);
    }
    expect(r.links).toHaveLength(5);
    const hosts = r.links.map((l: any) => new URL(l.url || l).hostname);
    expect(new Set(hosts)).toEqual(new Set(["www.coursera.org", "www.udemy.com", "www.khanacademy.org", "www.freecodecamp.org", "www.youtube.com"]));

    const quiz = await api.call("POST", `/api/roadmaps/${id}/quiz`, { index: 0 });
    expect(quiz.status, JSON.stringify(quiz.json)).toBe(200);
    const q = quiz.json.modules[0].quiz;
    expect(q.questions.length).toBeGreaterThanOrEqual(3);
    expect(q.questions.length).toBeLessThanOrEqual(5);
    for (const item of q.questions) {
      expect(item.options).toHaveLength(4);
      expect(item.answer).toBeGreaterThanOrEqual(0);
      expect(item.answer).toBeLessThan(4);
      expect(item.why.length).toBeGreaterThan(5);
      expect(["recall", "apply", "trap"]).toContain(item.kind);
    }
    expect(q.pass).toBe(Math.ceil((q.questions.length * 2) / 3));
    await api.dispose();
  });

  test("banana is refused by the judge, with nearby subjects", async () => {
    const api = await apiClient(base);
    await signUp(api, uniqueName("pw_banana"));
    const res = await api.call("POST", "/api/roadmaps", { topic: "banana" });
    expect(res.status, JSON.stringify(res.json)).toBe(422);
    expect(res.json.error).toMatch(/real word/i);
    expect(Array.isArray(res.json.suggestions)).toBe(true);
    expect(res.json.suggestions.length).toBeGreaterThan(0);
    await api.dispose();
  });
});
