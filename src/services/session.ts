// src/services/session.ts
// signing out has to end on a signed-out screen no matter what the network says.
// without a connection the server still knows the session, so the wish is kept on
// this device and sent as soon as the app can reach the server

import { api, ApiError, type User } from "./api";
import { forgetAccount } from "./offline";

const KEY = "fokus.signout.v1";

const wish = {
  keep: () => { try { localStorage.setItem(KEY, "1"); } catch { /* private mode */ } },
  waits: () => { try { return localStorage.getItem(KEY) !== null; } catch { return false; } },
  drop: () => { try { localStorage.removeItem(KEY); } catch { /* private mode */ } },
};

// true once the server has ended the session. a 401 says there was none left
const endSession = () => api.logout().then(() => true, (err) => err instanceof ApiError && err.status === 401);

export async function signOut(setUser: (u: User | null) => void) {
  wish.keep();
  forgetAccount();
  setUser(null);
  if (await endSession()) wish.drop();
}

// at the start of the app. true while someone signed out here and must not be let in again
export async function finishSignOut() {
  if (!wish.waits()) return false;
  if (await endSession()) wish.drop();
  return true;
}

// a new sign-in replaces the old session
export const signedIn = wish.drop;
