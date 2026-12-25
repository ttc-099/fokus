// src/services/api.ts
// small api client for the fokus backend: same-origin fetch, json everywhere
// the backend sets an HttpOnly session cookie, so no tokens in js

import { createContext, useContext } from "react";
import { forgetAccount, offline } from "./offline";
import { withNext } from "./next";

export interface VideoResource {
  id: string;
  title: string;
  channel: string;
  length: string;
}

export interface LinkResource {
  name: string;
  platform: string;
  url: string;
}

export interface ModuleResources {
  videos: VideoResource[];
  links: LinkResource[];
}

export interface SourceLink {
  title: string;
  url: string;
}

export interface QuizQuestion {
  q: string;
  kind?: "recall" | "apply" | "trap";
  concept?: string;
  options: string[];
  answer: number;
  why: string;
}

export interface ModuleQuiz {
  v?: number;
  questions: QuizQuestion[];
  // pass mark for this set; older quizzes fall back to a two thirds rule
  pass?: number;
}

export interface WorkedExample {
  setup: string;
  steps: string[];
  result: string;
  watchout: string;
}

export interface ModuleDetail {
  v?: number;
  content?: string;
  concepts?: string[];
  exercise?: string;
  mistake?: string;
  // a fully worked example of the stage skill: what to do, step by step
  worked?: WorkedExample | null;
  sources: SourceLink[];
}

export interface RoadmapModule {
  title: string;
  content: string;
  fullContent: string | null;
  detail?: ModuleDetail | null;
  done: boolean;
  doneAt?: number;
  resources?: ModuleResources | null;
  quiz?: ModuleQuiz | null;
}

export interface LLMCall {
  model: string;
  ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  tps: number;
}

export interface TraceAgent {
  agent: string;
  ms: number;
  calls: LLMCall[];
}

export interface Trace {
  model: string;
  agents: TraceAgent[];
}

export interface TraceTotals {
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  tokens: number;
  ms: number;
  tps: number;
  cost_usd: number;
}

export interface EngineMetrics {
  roadmaps: number;
  calls: number;
  tokens: number;
  ms: number;
  tps: number;
  cost_usd: number;
}

// the icon and colour a learner picked for a roadmap
export interface Look { icon: string; hue: number }

export interface Roadmap {
  id: number;
  topic: string;
  createdAt: number;
  look?: Look | null; // null until the learner picks one, see look.ts
  modules: RoadmapModule[];
  trace?: Trace | null;
  traceTotals?: TraceTotals | null;
}

export interface AdminStats {
  users: number;
  newUsersWeek: number;
  activeWeek: number;
  roadmaps: number;
  modules: number;
  modulesDone: number;
  gateRejections: number;
  avgGenMs: number;
  lastCreated: number | null;
  tokenSeries: { day: string; tokens: number }[];
  models: { model: string; calls: number; tokens: number; tps: number; costUsd: number }[];
  funnel: { started: number; touched: number; finished: number };
  completionRate: number;
  attention: { topic: string; owner: string; ageDays: number }[];
  slowest: { topic: string; ms: number; tokens: number }[];
  agentAverages: Record<string, number>;
  config: {
    admins: string[]; sessionDays: number;
    authRateLimit: number; authWindowSeconds?: number;
    aiPerWindow: number; aiWindowSeconds?: number;
  };
  monthCost: number;
  dbInfo: { path: string; sizeKb: number; roadmaps: number };
  serverStarted: number;
  llm: { calls: number; tokens: number; tps: number; costUsd: number };
  series: { day: string; roadmaps: number }[];
  topUsers: { username: string; roadmaps: number; done: number }[];
  recent: { topic: string; owner: string; created: number; done: number; total: number }[];
}

export interface AdminUser {
  username: string;
  joined: number;
  roadmaps: number;
  done: number;
  lastActive: number | null;
  lastTopic?: string;
  days?: Record<string, number>;
}

export interface AdminRoadmapRow {
  id: number;
  topic: string;
  owner: string;
  created: number;
  done: number;
  total: number;
  genMs: number | null;
  tokens: number | null;
  hasResources: boolean;
}

export interface RoadmapSummary {
  id: number;
  topic: string;
  createdAt: number;
  look?: Look | null;
  total: number;
  done: number;
  next?: string | null;
  // the index of the first module not done, so Resume can open it directly
  nextIndex?: number | null;
  // when a module was last finished, so Resume offers what was studied last
  lastDone?: number | null;
}

export interface User {
  username: string;
  createdAt: number;
  isAdmin?: boolean;
  hasRecovery?: boolean; // false for accounts made before there were recovery codes
}

export interface Activity {
  days: Record<string, number>;
  week: number;
  total: number;
}

// one question of the daily review, with the module it comes from
export interface ReviewQuestion extends QuizQuestion {
  roadmapId: number;
  topic: string;
  index: number;
  module: string;
  question: number;
}

export interface Review {
  due: number;
  modules: number;
  questions: ReviewQuestion[]; // one sitting, at most ten
  nextDay: string | null;
  nextCount: number;
}

// what a failed request throws. the status tells a page that is really gone (404)
// from a server that did not answer (null), and a refused topic carries suggestions
export class ApiError extends Error {
  status: number | null;
  suggestions?: string[];
  constructor(message: string, status: number | null) {
    super(message);
    this.status = status;
  }
}

const NO_ANSWER = "The server did not answer. Check your connection and try again in a moment.";

// the session ended while a page was open: forget the account on this device and
// ask for the password, with the way back to the same page
const signInAgain = () => {
  forgetAccount();
  const base = import.meta.env.BASE_URL;
  const here = `/${window.location.pathname.slice(base.length)}`;
  if (here !== "/login") window.location.replace(`${base}login${withNext(here, window.location.search)}`);
};

// one fetch helper: parses json, turns {error: "..."} into a thrown ApiError
async function request<T>(method: string, path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${import.meta.env.BASE_URL}api${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(NO_ANSWER, null);
  }
  const data = await res.json().catch(() => ({})) as { error?: unknown; suggestions?: string[] };
  // /me asks who is signed in and /auth/ answers a wrong password, so only the rest means "expired"
  if (res.status === 401 && path !== "/me" && !path.startsWith("/auth/")) signInAgain();
  if (!res.ok) {
    const said = typeof data.error === "string" ? data.error.trim() : "";
    const err = new ApiError(
      said || (res.status >= 500 ? NO_ANSWER : `The request was refused (${res.status}).`), res.status);
    if (Array.isArray(data.suggestions)) err.suggestions = data.suggestions;
    throw err;
  }
  return data as T;
}

// people type topics in lower case. a first word with a capital in it (iPhone, SQL) is left alone
const named = <T extends { topic: string }>(r: T): T =>
  /^[a-z]+\b/.test(r.topic) ? { ...r, topic: r.topic[0].toUpperCase() + r.topic.slice(1) } : r;
const oneRoadmap = (method: string, path: string, body?: object) => request<Roadmap>(method, path, body).then(named).then((r) => {
  offline.refresh(r); // a copy on this device is never older than what was last seen
  return r;
});

// a recovery code is only ever in the answer to the request that made it
interface WithCode { username: string; recoveryCode: string }

// minutes ahead of utc
const clockOffset = () => -new Date().getTimezoneOffset();

export const api = {
  // auth
  me: () => request<User>("GET", "/me"),
  login: (username: string, password: string) =>
    request<{ username: string }>("POST", "/auth/login", { username, password }),
  register: (username: string, password: string) =>
    request<WithCode>("POST", "/auth/register", { username, password }),
  resetPassword: (username: string, code: string, password: string) =>
    request<WithCode>("POST", "/auth/reset", { username, code, password }),
  newRecoveryCode: (password: string) => request<{ recoveryCode: string }>("POST", "/recovery-code", { password }),
  logout: () => request<{ ok: boolean }>("POST", "/auth/logout"),

  // roadmaps
  listRoadmaps: () => request<RoadmapSummary[]>("GET", "/roadmaps").then((list) => list.map(named)),
  validateTopic: (topic: string) =>
    request<{ ok: boolean; suggestions: string[] }>("POST", "/validate-topic", { topic }),
  // the server counts in the learner's own calendar days
  activity: () => request<Activity>("GET", `/activity?offset=${clockOffset()}`),
  review: () => request<Review>("GET", `/review?offset=${clockOffset()}`)
    .then((r) => ({ ...r, questions: r.questions.map(named) })),
  answerReview: ({ roadmapId, index, question }: ReviewQuestion, picked: number) =>
    request<{ right: boolean }>("POST", `/review?offset=${clockOffset()}`, { roadmapId, index, question, picked }),
  metrics: () => request<EngineMetrics>("GET", "/metrics"),
  adminStats: () => request<AdminStats>("GET", "/admin/stats"),
  adminUsers: () => request<AdminUser[]>("GET", "/admin/users"),
  adminRoadmaps: () => request<AdminRoadmapRow[]>("GET", "/admin/roadmaps"),
  getRoadmap: (id: number) => oneRoadmap("GET", `/roadmaps/${id}`),
  // the run is a name for this one request, and cancelling it leaves no roadmap behind
  createRoadmap: (topic: string, run: string) => oneRoadmap("POST", "/roadmaps", { topic, run }),
  cancelRoadmap: (run: string) => request<{ ok: boolean }>("POST", "/roadmaps/cancel", { run }),
  deleteRoadmap: (id: number) => request<{ ok: boolean }>("DELETE", `/roadmaps/${id}`),
  setLook: (id: number, look: Look) => oneRoadmap("POST", `/roadmaps/${id}/look`, look),
  setDone: (id: number, index: number, done: boolean) =>
    oneRoadmap("POST", `/roadmaps/${id}/toggle`, { index, done }),
  moduleDetail: (id: number, index: number) =>
    oneRoadmap("POST", `/roadmaps/${id}/detail`, { index }),
  moduleResources: (id: number, index: number) =>
    oneRoadmap("POST", `/roadmaps/${id}/resources`, { index }),
  moduleQuiz: (id: number, index: number) =>
    oneRoadmap("POST", `/roadmaps/${id}/quiz`, { index }),
};

// auth context: user is null when signed out, undefined while checking
export interface AuthState {
  user: User | null | undefined;
  setUser: (u: User | null) => void;
}

export const AuthContext = createContext<AuthState>({
  user: undefined,
  setUser: () => {},
});

export const useAuth = () => useContext(AuthContext);
