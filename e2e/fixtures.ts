/* eslint-disable react-hooks/rules-of-hooks -- "use" is the playwright fixture callback, not a react hook */
/* eslint-disable @typescript-eslint/no-explicit-any -- api json is untyped in test helpers */
import { test as base, expect, request } from "@playwright/test";

// every test gets its own client address through X-Forwarded-For, the header the server trusts
// behind the funnel, so the per-ip auth limit (15 an hour) never trips across the suite.
// the rate limit itself is covered once, from a single fixed address, in api.auth.
export const test = base.extend({
  page: async ({ browser }, use, testInfo) => {
    const context = await browser.newContext({
      ...testInfo.project.use,
      extraHTTPHeaders: { "X-Forwarded-For": uniqueIp() },
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
});

export { expect };

export function uniqueIp() {
  return `10.${Math.floor(Math.random() * 200) + 1}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 250) + 1}`;
}

export interface Api {
  call: (method: "GET" | "POST" | "DELETE", path: string, body?: object) => Promise<ApiResult>;
  dispose: () => Promise<void>;
}

export interface ApiResult {
  status: number;
  json: any;
  setCookie?: string;
  cookie?: string;
}

// a signed-in API client that carries the session cookie by hand, so the Secure flag on the
// cookie never depends on how a request context treats plain http
export async function apiClient(baseURL: string, ip = uniqueIp()): Promise<Api> {
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  let jar: string | undefined;
  const call = async (method: "GET" | "POST" | "DELETE", path: string, body?: object) => {
    const headers: Record<string, string> = {};
    if (jar) headers.Cookie = jar;
    const res = await ctx.fetch(path, { method, headers, data: body, failOnStatusCode: false });
    const set = res.headers()["set-cookie"];
    if (set) jar = set.split(";")[0];
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      // no json body
    }
    return { status: res.status(), json, setCookie: set, cookie: jar };
  };
  return { call, dispose: () => ctx.dispose() };
}

// short unique usernames, the server caps them at 24 characters
export function uniqueName(prefix: string) {
  return `${prefix.slice(0, 8)}_${Date.now().toString(36).slice(-6)}${Math.random().toString(36).slice(2, 5)}`;
}

export async function signUp(api: Api, username: string, password = "pw-pass-123") {
  const res = await api.call("POST", "/api/auth/register", { username, password });
  expect(res.status, JSON.stringify(res.json)).toBe(200);
  return res;
}

export function expectGateRejection(res: ApiResult) {
  expect(res.status, JSON.stringify(res.json)).toBe(422);
  expect(typeof res.json.error).toBe("string");
  expect(res.json.error.length).toBeGreaterThan(10);
}

// a roadmap row straight into the isolated instance's database, no model call
export async function seedRoadmap(username: string, topic: string, titles: string[], extra: object = {}) {
  const { createRequire } = await import("node:module");
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  const db = new DatabaseSync(new URL(`.instance/${process.env.FOKUS_TEST_PORT || 8799}/fokus.db`, import.meta.url).pathname,
    { timeout: 5000 }); // waits for the server's own writes, as the server does
  try {
    const user = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
    const modules = JSON.stringify(titles.map((t) => ({ title: t, description: `about ${t}`, ...extra })));
    const row = db.prepare("INSERT INTO roadmaps (user_id, topic, modules, created_at, trace) VALUES (?, ?, ?, ?, NULL)")
      .run(user.id, topic, modules, Date.now() / 1000);
    return Number(row.lastInsertRowid);
  } finally {
    db.close();
  }
}

export const apiBase = `http://127.0.0.1:${Number(process.env.FOKUS_TEST_PORT || 8799)}/fokus`;

// page paths carry the mount prefix, the instance serves the app under /fokus/
export const ui = { root: "/fokus/", login: "/fokus/login", dashboard: "/fokus/dashboard", roadmap: (id: number | string) => `/fokus/roadmap/${id}` };
