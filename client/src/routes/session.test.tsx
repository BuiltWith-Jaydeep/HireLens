// The session on the client (phases.md B5): restored from the server on page
// load, re-checked on every route change, ended on the server at sign-out.

import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http as route } from "msw";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryProvider } from "../app/QueryProvider";
import { getSession, signInWithPassword, signOutSession } from "../lib/api";
import { SESSION_ENDED_NOTICE } from "../lib/api/http";
import { db } from "../test/fake-server/store";
import { useSessionStore } from "../stores/sessionStore";
import { fakeAccountStatus } from "../test/fake-server/auth";
import { respond } from "../test/fake-server/respond";
import { fakeSession, requireFakeSession, setFakeSession } from "../test/fake-server/session";
import { DEMO_USERS } from "../test/fixtures";
import { API, server } from "../test/msw/server";
import { renderApp } from "../test/render";
import JobDetail from "../pages/public/JobDetail";
import { RoleRoute } from "./RoleRoute";

/** The app as index.tsx mounts it: nothing known about the session yet. */
function renderFresh(route_: string) {
  useSessionStore.setState({ user: null, hydrated: false, endedNotice: null, unreachable: false });
  return render(
    <MemoryRouter initialEntries={[route_]}>
      <QueryProvider>
        <Routes>
          <Route
            path="/recruiter"
            element={
              <RoleRoute role="recruiter">
                <p>recruiter area</p>
              </RoleRoute>
            }
          />
          <Route path="/login" element={<p>at /login</p>} />
        </Routes>
      </QueryProvider>
    </MemoryRouter>
  );
}

describe("session restore on page load (GET /api/auth/me)", () => {
  it("a signed-in visitor sees a loader, then their page — never the login page", async () => {
    setFakeSession(DEMO_USERS.recruiter); // the cookie survives the refresh
    renderFresh("/recruiter");
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(screen.queryByText("at /login")).toBeNull();
    expect(await screen.findByText("recruiter area")).toBeInTheDocument();
    expect(useSessionStore.getState()).toMatchObject({ hydrated: true, user: { id: "u-rec-1", role: "recruiter" } });
  });

  it("a visitor with no session is sent to login once the server has answered", async () => {
    renderFresh("/recruiter");
    expect(await screen.findByText("at /login")).toBeInTheDocument();
    expect(useSessionStore.getState()).toMatchObject({ hydrated: true, user: null });
  });

  it("a server that can't be reached is retried, then said so — the visitor is never signed out (audit CL-020)", async () => {
    let calls = 0;
    server.use(
      route.get(`${API}/auth/me`, () => {
        calls += 1;
        return new Response(null, { status: 502 });
      })
    );
    setFakeSession(DEMO_USERS.recruiter); // the cookie is fine; only the network isn't
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderFresh("/recruiter");
      await vi.advanceTimersByTimeAsync(7_500);
      expect(await screen.findByText("Can't reach HireLens right now.")).toBeInTheDocument();
      expect(calls).toBe(4); // the first ask + 3 quiet retries
      expect(screen.queryByText("at /login")).toBeNull();
      expect(useSessionStore.getState()).toMatchObject({ hydrated: false, user: null });

      server.resetHandlers(); // the network is back
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await user.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByText("recruiter area")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("nothing about the session is kept in browser storage", async () => {
    await signInWithPassword("amit@hirelens.com", "Password1!");
    useSessionStore.getState().signIn(DEMO_USERS.recruiter);
    const stored = JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }) + document.cookie;
    expect(stored).not.toMatch(/amit|u-rec-1|hirelens-session|recruiter/i);
  });
});

describe("signed-out visitors (BUG-005)", () => {
  it("with no sign-in flag nobody is asked about — no request, so no 401 in the console", async () => {
    let asked = 0;
    server.use(
      route.get(`${API}/auth/me`, () => {
        asked += 1;
        return new Response(null, { status: 401 });
      })
    );
    document.cookie = "hl_in=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    expect(await getSession()).toBeNull();
    expect(asked).toBe(0);
  });
});

describe("the adapters talk to the server", () => {
  it("login starts a session; getSession reads it; sign-out ends it", async () => {
    expect(await getSession()).toBeNull();
    const user = await signInWithPassword("amit@hirelens.com", "Password1!");
    expect(user).toMatchObject({ id: "u-rec-1", company: "HireLens Labs" });
    expect(fakeSession()?.id).toBe("u-rec-1");
    expect(await getSession()).toMatchObject({ id: "u-rec-1" });

    await signOutSession();
    expect(fakeSession()).toBeNull();
    expect(await getSession()).toBeNull();
  });

  it("a refused login starts no session", async () => {
    await expect(signInWithPassword("amit@hirelens.com", "x")).rejects.toThrow(/Invalid credentials/);
    await expect(signInWithPassword("farhan@hirelens.com", "Password1!")).rejects.toThrow(/disabled/);
    expect(fakeSession()).toBeNull();
  });
});

describe("the account is re-checked while signed in (GET /api/me/account-status)", () => {
  const Area = () => (
    <RoleRoute role="recruiter">
      <p>recruiter area</p>
      <Link to="/recruiter/jobs">Jobs</Link>
    </RoleRoute>
  );

  it("an account disabled mid-session is signed out — here and on the server", async () => {
    db.users.find((u) => u.id === "u-rec-1")!.status = "disabled";
    renderApp(<Area />, { as: "recruiter", route: "/recruiter", path: "/recruiter", extraPaths: ["/login"] });
    expect(await screen.findByText("at /login")).toBeInTheDocument();
    expect(useSessionStore.getState().user).toBeNull();
    await waitFor(() => expect(fakeSession()).toBeNull());
  });

  it("asks again on every route change, so the change bites on the next click", async () => {
    let checks = 0;
    server.use(
      route.get(`${API}/me/account-status`, () => {
        checks += 1;
        return respond(() => ({ status: fakeAccountStatus(requireFakeSession().id) }));
      })
    );
    renderApp(<Area />, { as: "recruiter", route: "/recruiter", path: "/recruiter/*", extraPaths: ["/login"] });
    expect(await screen.findByText("recruiter area")).toBeInTheDocument();
    await waitFor(() => expect(checks).toBe(1));

    // Disabled in the meantime: the very next navigation ends the session.
    db.users.find((u) => u.id === "u-rec-1")!.status = "disabled";
    await userEvent.click(screen.getByRole("link", { name: "Jobs" }));
    expect(await screen.findByText("at /login")).toBeInTheDocument();
    expect(checks).toBe(2);
  });

  it("a session the server no longer accepts (401) also ends at the login page", async () => {
    renderApp(<Area />, { as: "recruiter", route: "/recruiter", path: "/recruiter", extraPaths: ["/login"] });
    setFakeSession(null); // e.g. signed out on another device
    await waitFor(() => expect(useSessionStore.getState().user).toBeNull());
    expect(await screen.findByText("at /login")).toBeInTheDocument();
  });
});

// B8 — found in the browser: the guard's own redirect to /login replaced the
// notice the sign-out had navigated with, so the login page said nothing.
describe("an ended session says why on the login page", () => {
  const LoginStub = () => {
    const notice = (useLocation().state as { notice?: string } | null)?.notice;
    return <p>login says: {notice ?? "nothing"}</p>;
  };
  const renderArea = () => {
    useSessionStore.setState({ user: DEMO_USERS.recruiter, hydrated: true, endedNotice: null });
    setFakeSession(DEMO_USERS.recruiter);
    return render(
      <MemoryRouter initialEntries={["/recruiter"]}>
        <QueryProvider>
          <Routes>
            <Route
              path="/recruiter"
              element={
                <RoleRoute role="recruiter">
                  <p>recruiter area</p>
                </RoleRoute>
              }
            />
            <Route path="/login" element={<LoginStub />} />
          </Routes>
        </QueryProvider>
      </MemoryRouter>
    );
  };

  it("a company disabled mid-session: its people are told it was the company", async () => {
    db.companies.find((c) => c.id === DEMO_USERS.recruiter.companyId)!.status = "disabled";
    renderArea();
    expect(await screen.findByText(/login says: You've been signed out because your company's HireLens account was disabled/)).toBeInTheDocument();
    expect(useSessionStore.getState().user).toBeNull();
  });

  it("a session the server refuses (401) gets the general notice — never a bare login page", async () => {
    renderArea();
    setFakeSession(null);
    expect(await screen.findByText(`login says: ${SESSION_ENDED_NOTICE}`)).toBeInTheDocument();
  });

  it("an ordinary sign-out and the next login leave no notice behind", () => {
    useSessionStore.getState().signOut("Your session has ended — please sign in again.");
    expect(useSessionStore.getState().endedNotice).toMatch(/session has ended/);
    useSessionStore.getState().signIn(DEMO_USERS.recruiter);
    expect(useSessionStore.getState().endedNotice).toBeNull();
    useSessionStore.getState().signOut();
    expect(useSessionStore.getState().endedNotice).toBeNull();
  });
});

describe("a public page reloaded while signed in", () => {
  it("shows the job: restoring the session must not wipe the request the page already started", async () => {
    const job = db.jobs.find((j) => j.status === "published")!;
    setFakeSession(DEMO_USERS.candidate); // the cookie survives the refresh
    useSessionStore.setState({ user: null, hydrated: false, endedNotice: null });
    render(
      <MemoryRouter initialEntries={[`/jobs/${job.id}`]}>
        <QueryProvider>
          <Routes>
            <Route path="/jobs/:id" element={<JobDetail />} />
          </Routes>
        </QueryProvider>
      </MemoryRouter>
    );
    expect(await screen.findByRole("heading", { name: job.title })).toBeInTheDocument();
    expect(useSessionStore.getState().user?.id).toBe("u-cand-1");
  });
});
