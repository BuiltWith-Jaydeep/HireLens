// The session: who is signed in right now.
//
// WHY A SEPARATE STORE: features/auth/authStore.ts holds the multi-step SIGNUP
// WIZARD drafts and has no concept of a current user.
//
// The SERVER is the truth (phases.md B5). The session itself is an httpOnly
// cookie this code can never read; this store only remembers the user the
// server said is signed in, so the UI can render. It is filled by a login and,
// on every page load, by GET /api/auth/me (app/QueryProvider.tsx) — nothing is
// kept in browser storage. Role gating in the UI is UX, not security: every
// API route checks the cookie itself (rules.md Part A).

import { create } from "zustand";
import type { Role, User } from "@shared/types";

interface SessionState {
  user: User | null;
  /** False until the server has answered "who is signed in?" once. Route
   *  guards wait for it, so a refresh never flashes the login page. */
  hydrated: boolean;
  signIn: (user: User) => void;
  signOut: () => void;
  /** The answer of the start-up session check. Ignored if a login got there first. */
  restore: (user: User | null) => void;
}

export const useSessionStore = create<SessionState>()((set) => ({
  user: null,
  hydrated: false,
  signIn: (user) => set({ user, hydrated: true }),
  signOut: () => set({ user: null, hydrated: true }),
  restore: (user) => set((s) => (s.hydrated ? s : { user, hydrated: true })),
}));

/** Where each role lands after login (used by RoleRoute + the login redirect). */
export const HOME_FOR_ROLE: Record<Role, string> = {
  candidate: "/app",
  recruiter: "/recruiter",
  admin: "/admin",
  superadmin: "/super",
};
