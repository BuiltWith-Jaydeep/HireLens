// Who the fake server thinks is signed in — the test stand-in for the session
// cookie. Set by renderApp (and, from B5, by the login handler); cleared
// before every test. Handlers pass this user's id to the mock functions as
// the actor, the way the real server reads it from the JWT.

import type { User } from "@shared/types";
import { ApiError } from "../../lib/api/client";

let current: User | null = null;

export function setFakeSession(user: User | null) {
  current = user;
  // The real server also sets a readable "signed in" flag (BUG-005); the client skips the
  // "who am I?" call without it.
  if (typeof document !== "undefined") {
    document.cookie = user ? "hl_in=1; path=/" : "hl_in=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  }
}

export function fakeSession(): User | null {
  return current;
}

/** The acting user, or the 401 the real `requireAuth` answers. */
export function requireFakeSession(): User {
  if (!current) throw new ApiError("Please sign in to continue.", 401, "Sign in and try again.");
  return current;
}
