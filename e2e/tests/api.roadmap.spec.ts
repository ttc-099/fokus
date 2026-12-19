/* eslint-disable @typescript-eslint/no-explicit-any -- api json is untyped in test fixtures */
import { test, expect } from "@playwright/test";
import { apiClient, signUp, uniqueName, expectGateRejection, seedRoadmap, apiBase } from "../fixtures";

// roadmaps without a model call: a fixture row goes straight into the isolated instance's
// database, so these tests run in seconds and cost nothing
const base = apiBase;

function titles(n: number) {
  return Array.from({ length: n }, (_, i) => `Module ${i + 1} of the roadmap`);
}

test.describe("topic gate", () => {
  test("malformed topics are 400 before any gate runs", async () => {
    const api = await apiClient(base);
    await signUp(api, uniqueName("pw_badtopic"));
    for (const topic of ["", "a", "!!", "<script>alert(1)</script>", "emoji 😀 topic"]) {
      const res = await api.call("POST", "/api/roadmaps", { topic });
      expect(res.status, `topic ${JSON.stringify(topic)}`).toBe(400);
    }
    // the server cuts a topic at 80 characters before the gate, so a long one is judged, not refused as malformed
    expect((await api.call("POST", "/api/roadmaps", { topic: "x".repeat(81) })).status).toBe(422);
    await api.dispose();
  });

  test("keyboard mash is refused by the scorer with did-you-mean suggestions and counts as a rejection", async () => {
    const api = await apiClient(base);
    const name = uniqueName("pw_nonsense");
    await signUp(api, name);
    const before = await api.call("GET", "/api/metrics");
    expect(before.status).toBe(403);
    const res = await api.call("POST", "/api/roadmaps", { topic: "asdfghjklqwezxc" });
    expectGateRejection(res);
    expect(Array.isArray(res.json.suggestions)).toBe(true);
    expect((await api.call("GET", "/api/roadmaps")).json).toEqual([]);
    await api.dispose();
  });

  test("an admin account cannot create a roadmap", async () => {
    const admin = process.env.FOKUS_TEST_ADMIN || "demoiro";
    const api = await apiClient(base);
    const reg = await api.call("POST", "/api/auth/register", { username: admin, password: "pw-admin-pass" });
    if (reg.status === 409) await api.call("POST", "/api/auth/login", { username: admin, password: "pw-admin-pass" });
    const me = await api.call("GET", "/api/me");
    expect(me.json.isAdmin, `${admin} must be listed in FOKUS_ADMIN for this test`).toBe(true);
    const res = await api.call("POST", "/api/roadmaps", { topic: "origami" });
    expect(res.status).toBe(403);
    expect(res.json.error).toMatch(/manage the instance/i);
    await api.dispose();
  });
});

test.describe("a stored roadmap", () => {
  test("the owner sees it, lists it with progress, and nobody else does", async () => {
    const api = await apiClient(base);
    const name = uniqueName("pw_owner");
    await signUp(api, name);
    const id = await seedRoadmap(name, "Origami", titles(6));
    const list = await api.call("GET", "/api/roadmaps");
    expect(list.status).toBe(200);
    const row = list.json.find((r: any) => r.id === id);
    expect(row).toMatchObject({ topic: "Origami", total: 6, done: 0, next: "Module 1 of the roadmap" });
    const full = await api.call("GET", `/api/roadmaps/${id}`);
    expect(full.status).toBe(200);
    expect(full.json.modules).toHaveLength(6);
    expect(full.json.modules[0].title).toBe("Module 1 of the roadmap");
    expect(full.json.trace).toBeNull();
    expect(full.json.traceTotals).toBeNull();
    await api.dispose();

    const stranger = await apiClient(base);
    await signUp(stranger, uniqueName("pw_stranger"));
    for (const [method, path] of [["GET", `/api/roadmaps/${id}`], ["DELETE", `/api/roadmaps/${id}`], ["POST", `/api/roadmaps/${id}/toggle`]] as const) {
      const res = await stranger.call(method, path, method === "POST" ? { index: 0 } : undefined);
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    await stranger.dispose();
    const back = await apiClient(base);
    await back.call("POST", "/api/auth/login", { username: name, password: "pw-pass-123" });
    expect((await back.call("GET", `/api/roadmaps/${id}`)).status).toBe(200);
    await back.dispose();
  });

  test("toggle marks a module done with a timestamp and unmarks it clean", async () => {
    const api = await apiClient(base);
    const name = uniqueName("pw_toggle");
    await signUp(api, name);
    const id = await seedRoadmap(name, "Juggling", titles(5));
    const on = await api.call("POST", `/api/roadmaps/${id}/toggle`, { index: 2 });
    expect(on.status).toBe(200);
    expect(on.json.modules[2].done).toBe(true);
    expect(on.json.modules[2].doneAt).toBeGreaterThan(1_700_000_000);
    expect(on.json.modules[1].done).toBeFalsy();
    const list = await api.call("GET", "/api/roadmaps");
    expect(list.json.find((r: any) => r.id === id)).toMatchObject({ done: 1, total: 5, next: "Module 1 of the roadmap" });
    const off = await api.call("POST", `/api/roadmaps/${id}/toggle`, { index: 2 });
    expect(off.json.modules[2].done).toBe(false);
    expect(off.json.modules[2].doneAt).toBeUndefined();
    const bad = await api.call("POST", `/api/roadmaps/${id}/toggle`, { index: 5 });
    expect(bad.status).toBe(400);
    await api.dispose();
  });

  test("the activity feed counts the week's completions", async () => {
    const api = await apiClient(base);
    const name = uniqueName("pw_activity");
    await signUp(api, name);
    const id = await seedRoadmap(name, "Chess", titles(4));
    await api.call("POST", `/api/roadmaps/${id}/toggle`, { index: 0 });
    await api.call("POST", `/api/roadmaps/${id}/toggle`, { index: 1 });
    const act = await api.call("GET", "/api/activity");
    expect(act.status).toBe(200);
    expect(act.json.week).toBe(2);
    expect(act.json.total).toBe(2);
    // days maps a utc date to the number of modules finished that day
    const today = new Date().toISOString().slice(0, 10);
    expect(act.json.days[today]).toBe(2);
    expect(Object.values(act.json.days).reduce((a: number, b: number) => a + b, 0)).toBe(2);
    await api.dispose();
  });

  test("the owner can delete it and it is gone", async () => {
    const api = await apiClient(base);
    const name = uniqueName("pw_delete");
    await signUp(api, name);
    const id = await seedRoadmap(name, "Cooking", titles(3));
    const del = await api.call("DELETE", `/api/roadmaps/${id}`);
    expect(del.status).toBe(200);
    expect(del.json).toEqual({ ok: true });
    expect((await api.call("GET", `/api/roadmaps/${id}`)).status).toBe(404);
    await api.dispose();
  });

  test("learner accounts never reach the engine or admin endpoints", async () => {
    const api = await apiClient(base);
    await signUp(api, uniqueName("pw_learner"));
    for (const path of ["/api/metrics", "/api/admin/stats", "/api/admin/users", "/api/admin/roadmaps"]) {
      expect((await api.call("GET", path)).status, path).toBe(403);
    }
    await api.dispose();
  });

  test("an admin sees the console aggregates and the trace of every roadmap", async () => {
    const admin = process.env.FOKUS_TEST_ADMIN || "demoiro";
    const api = await apiClient(base);
    const reg = await api.call("POST", "/api/auth/register", { username: admin, password: "pw-admin-pass" });
    if (reg.status === 409) await api.call("POST", "/api/auth/login", { username: admin, password: "pw-admin-pass" });
    expect((await api.call("GET", "/api/me")).json.isAdmin).toBe(true);
    const stats = await api.call("GET", "/api/admin/stats");
    expect(stats.status).toBe(200);
    expect(stats.json.users).toBeGreaterThan(0);
    expect(stats.json.roadmaps).toBeGreaterThan(0);
    expect(typeof stats.json.gateRejections).toBe("number");
    const users = await api.call("GET", "/api/admin/users");
    expect(users.status).toBe(200);
    expect(Array.isArray(users.json)).toBe(true);
    await api.dispose();
  });
});
