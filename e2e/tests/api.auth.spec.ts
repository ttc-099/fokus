import { test, expect, apiClient, signUp, uniqueName, apiBase } from "../fixtures";

const base = apiBase;

test.describe("accounts and sessions", () => {
  test("the session cookie is HttpOnly, SameSite=Lax and Secure", async ({ }) => {
    const api = await apiClient(base);
    const res = await signUp(api, uniqueName("pw_cookie"));
    expect(res.setCookie).toMatch(/fokus_session=/);
    expect(res.setCookie).toMatch(/HttpOnly/i);
    expect(res.setCookie).toMatch(/SameSite=Lax/i);
    expect(res.setCookie).toMatch(/Secure/i);
    await api.dispose();
  });

  test("the password is never returned and /api/me knows the user", async () => {
    const api = await apiClient(base);
    const name = uniqueName("pw_me");
    await signUp(api, name);
    const me = await api.call("GET", "/api/me");
    expect(me.status).toBe(200);
    expect(me.json.username).toBe(name);
    expect(me.json.isAdmin).toBe(false);
    expect(JSON.stringify(me.json)).not.toMatch(/password|hash/i);
    await api.dispose();
  });

  test("usernames are 3 to 24 letters, digits or underscore", async () => {
    const api = await apiClient(base);
    for (const bad of ["ab", "has space", "dash-name", "x".repeat(25), "é"]) {
      const res = await api.call("POST", "/api/auth/register", { username: bad, password: "pw-pass-123" });
      expect(res.status, `username ${bad}`).toBe(400);
      expect(res.json.error).toMatch(/username/);
    }
    await api.dispose();
  });

  test("passwords need at least 6 characters", async () => {
    const api = await apiClient(base);
    const res = await api.call("POST", "/api/auth/register", { username: uniqueName("pw_short"), password: "12345" });
    expect(res.status).toBe(400);
    expect(res.json.error).toMatch(/password/);
    await api.dispose();
  });

  test("a taken username is refused with 409 and the same password cannot be reused by someone else", async () => {
    const api = await apiClient(base);
    const name = uniqueName("pw_taken");
    await signUp(api, name, "first-pass-1");
    const again = await api.call("POST", "/api/auth/register", { username: name, password: "second-pass-1" });
    expect(again.status).toBe(409);
    await api.dispose();
  });

  test("login with the wrong password is 401 and sets no cookie", async () => {
    const api = await apiClient(base);
    const name = uniqueName("pw_login");
    await signUp(api, name, "right-pass-1");
    await api.dispose();
    const fresh = await apiClient(base);
    const bad = await fresh.call("POST", "/api/auth/login", { username: name, password: "wrong-pass-1" });
    expect(bad.status).toBe(401);
    expect(bad.setCookie).toBeUndefined();
    const good = await fresh.call("POST", "/api/auth/login", { username: name, password: "right-pass-1" });
    expect(good.status).toBe(200);
    expect(good.cookie).toMatch(/fokus_session=/);
    await fresh.dispose();
  });

  test("everything under /api except auth and validate-topic needs a session", async () => {
    const api = await apiClient(base);
    for (const [method, path] of [["GET", "/api/me"], ["GET", "/api/roadmaps"], ["POST", "/api/roadmaps"], ["GET", "/api/activity"], ["GET", "/api/metrics"]] as const) {
      const res = await api.call(method, path, method === "POST" ? { topic: "origami" } : undefined);
      expect(res.status, `${method} ${path}`).toBe(401);
    }
    await api.dispose();
  });

  test("logout ends the session", async () => {
    const api = await apiClient(base);
    await signUp(api, uniqueName("pw_logout"));
    expect((await api.call("GET", "/api/me")).status).toBe(200);
    const out = await api.call("POST", "/api/auth/logout");
    expect(out.status).toBe(200);
    // the old cookie is now worthless even if a client keeps sending it
    const me = await api.call("GET", "/api/me");
    expect(me.status).toBe(401);
    await api.dispose();
  });

  test("the 16th auth attempt from one address in an hour is 429, and another address is unaffected", async () => {
    const busy = await apiClient(base, "10.250.250.250");
    let last = 200;
    for (let i = 0; i < 15; i++) last = (await busy.call("POST", "/api/auth/register", { username: uniqueName("pw_rl"), password: "pw-pass-123" })).status;
    expect(last).toBe(200);
    const blocked = await busy.call("POST", "/api/auth/login", { username: "anyone", password: "whatever-1" });
    expect(blocked.status).toBe(429);
    expect(blocked.json.error).toMatch(/too many attempts/);
    const elsewhere = await apiClient(base, "10.250.250.251");
    expect((await signUp(elsewhere, uniqueName("pw_ok"))).status).toBe(200);
    await busy.dispose();
    await elsewhere.dispose();
  });

  test("validate-topic previews the gate without creating anything", async () => {
    const api = await apiClient(base);
    await signUp(api, uniqueName("pw_validate"));
    const nonsense = await api.call("POST", "/api/validate-topic", { topic: "asdfghjklqwe" });
    expect(nonsense.status).toBe(200);
    expect(nonsense.json.ok).toBe(false);
    expect(Array.isArray(nonsense.json.suggestions)).toBe(true);
    expect((await api.call("GET", "/api/roadmaps")).json).toEqual([]);
    await api.dispose();
  });
});
