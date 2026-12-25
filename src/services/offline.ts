// src/services/offline.ts
// per-roadmap offline copies: a saved roadmap (with whatever guides, videos
// and quizzes were generated) is kept in localStorage so it opens without
// a connection. videos and new quizzes still need the internet.

import type { Roadmap, User } from "./api";

const KEY = "fokus.offline.v1";

export interface SavedRoadmap {
  savedAt: number;
  roadmap: Roadmap;
}

type Store = Record<string, SavedRoadmap>;

const read = (): Store => {
  try {
    // a damaged store reads as empty, so it can never blank a page
    const store = JSON.parse(localStorage.getItem(KEY) || "{}");
    return store && typeof store === "object" && !Array.isArray(store) ? store as Store : {};
  } catch {
    return {};
  }
};

// false when the browser refuses the write (quota, private mode, blocked storage),
// so the caller can say the copy was not saved instead of pretending it was
const write = (store: Store): boolean => {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    return true;
  } catch (err) {
    console.warn("offline copy not written", err instanceof Error ? err.name : err);
    return false;
  }
};

export const offline = {
  save(roadmap: Roadmap): boolean {
    const store = read();
    store[String(roadmap.id)] = { savedAt: Date.now(), roadmap };
    return write(store);
  },
  remove(id: number): boolean {
    const store = read();
    delete store[String(id)];
    return write(store);
  },
  has(id: number) {
    return String(id) in read();
  },
  get(id: number): SavedRoadmap | null {
    return read()[String(id)] ?? null;
  },
  list(): SavedRoadmap[] {
    return Object.values(read()).sort((a, b) => b.savedAt - a.savedAt);
  },
  clearAll(): boolean {
    try {
      localStorage.removeItem(KEY);
      return true;
    } catch {
      return false;
    }
  },
};

// a tiny formatter for the "saved" labels
export const savedLabel = (ts: number) =>
  new Date(ts).toLocaleString("en-GB", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });

// the last signed-in identity, so an offline launch does not look like a logout
const USER_KEY = "fokus.user.v1";

export const cachedUser = {
  save(user: User) {
    try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch { /* ignore */ }
  },
  read(): User | null {
    try {
      const user = JSON.parse(localStorage.getItem(USER_KEY) || "null");
      return user && typeof user.username === "string" ? user as User : null;
    } catch {
      return null;
    }
  },
  clear() {
    try { localStorage.removeItem(USER_KEY); } catch { /* ignore */ }
  },
};

// everything this device keeps belongs to one account. when it leaves, the saved copies,
// the identity and the service worker's cached reads go too, so the next person on a
// shared phone never opens someone else's roadmaps
export const forgetAccount = () => {
  offline.clearAll();
  cachedUser.clear();
  navigator.serviceWorker?.controller?.postMessage({ type: "fokus-signout" });
};
