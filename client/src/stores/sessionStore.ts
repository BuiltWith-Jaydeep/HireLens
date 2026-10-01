// Mock-auth session: who is "logged in" right now.
//
// WHY A SEPARATE STORE: features/auth/authStore.ts already exists and holds the
// multi-step SIGNUP WIZARD drafts. It has no concept of a current user. Rather
// than change that file (and risk breaking the existing signup flows), the
// session lives here on its own.
//
// This is FRONTEND-PHASE MOCK AUTH ONLY. Role gating in the UI is UX, not
// security — real RBAC is enforced by the backend later (rules.md Part A).
// Nothing secret is stored; it is a demo identity, so sessionStorage is fine.

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Role, User } from "@shared/types";

interface SessionState {
  user: User | null;
  /** True once the persisted session has been read back from storage. */
  hydrated: boolean;
  signIn: (user: User) => void;
  signOut: () => void;
  /** Demo helper: switch role instantly so all three flows can be reviewed. */
  switchRole: (role: DemoRole) => void;
  setHydrated: () => void;
}

/** The roles a reviewer can jump between with the demo switcher. The
 *  super-admin is deliberately NOT here: it opens only through the hidden
 *  passphrase gate on the login page. */
export type DemoRole = Exclude<Role, "superadmin">;
export const DEMO_ROLES: DemoRole[] = ["candidate", "recruiter", "admin"];

/** Demo identities — one per demo role, so a reviewer can see every flow. */
export const DEMO_USERS: Record<DemoRole, User> = {
  candidate: {
    id: "u-cand-1",
    name: "Priya Sharma",
    email: "priya@example.com",
    role: "candidate",
    status: "active",
    companyId: null,
    createdAt: "2026-05-02T09:00:00.000Z",
  },
  recruiter: {
    id: "u-rec-1",
    name: "Amit Verma",
    email: "amit@hirelens.com",
    role: "recruiter",
    status: "active",
    companyId: "co-1",
    company: "HireLens Labs",
    createdAt: "2026-03-11T09:00:00.000Z",
  },
  admin: {
    id: "u-admin-1",
    name: "Neha Kapoor",
    email: "neha@hirelens.com",
    role: "admin",
    status: "active",
    companyId: "co-1",
    company: "HireLens Labs",
    createdAt: "2026-01-05T09:00:00.000Z",
  },
};

export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      user: null,
      hydrated: false,
      signIn: (user) => set({ user }),
      signOut: () => set({ user: null }),
      switchRole: (role) => set({ user: DEMO_USERS[role] }),
      setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: "hirelens-session",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ user: s.user }) as SessionState,
      onRehydrateStorage: () => (state) => state?.setHydrated(),
    }
  )
);

/** Where each role lands after login (used by RoleRoute + the login redirect). */
export const HOME_FOR_ROLE: Record<Role, string> = {
  candidate: "/app",
  recruiter: "/recruiter",
  admin: "/admin",
  superadmin: "/super",
};
