// Render a page/component the way the app does: a fresh TanStack Query
// client (no retries), a memory router, and a signed-in mock session.

import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useSessionStore } from "../stores/sessionStore";
import { DEMO_USERS, type DemoRole } from "./fixtures";
import { Toaster } from "../components/ui";
import { setFakeSession } from "./fake-server/session";
import type { User } from "@shared/types";

interface Options {
  /** Sign in as this role's demo user (or a specific user). */
  as?: DemoRole | User | null;
  /** Initial URL. */
  route?: string;
  /** Route pattern the element is mounted at, e.g. "/recruiter/jobs/:id/board". */
  path?: string;
  /** Extra routes (e.g. redirect targets) rendered as their path text. */
  extraPaths?: string[];
}

export function renderApp(ui: ReactElement, { as = null, route = "/", path = "/", extraPaths = [] }: Options = {}) {
  const user = as == null ? null : typeof as === "string" ? DEMO_USERS[as] : as;
  useSessionStore.setState({ user, hydrated: true, endedNotice: null });
  setFakeSession(user);

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <div className="hl-app">
          <Routes>
            <Route path={path} element={ui} />
            {extraPaths.map((p) => (
              <Route key={p} path={p} element={<p>at {p}</p>} />
            ))}
          </Routes>
        </div>
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>
  );
}
