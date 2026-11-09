// Audit batch F8 (client second pass): a failed request is shown as a failure —
// never as "all caught up", "0 applicants" or an endless skeleton — sign-out
// waits for the server, the one-time temp password is not lost by accident,
// and the wizard buttons stay clickable (rules.md 7.1 / 9.3 / 15).
// Each test names the finding it pins; the negative ones fail on the old code.

import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { API, server } from "./msw/server";
import { renderApp } from "./render";
import { applyMany, createJobs, CANDIDATES } from "./fixtures";
import { setFakeSession, fakeSession } from "./fake-server/session";
import { useSessionStore } from "../stores/sessionStore";
import { UNDO_MS } from "../stores/uiStore";
import { AppShell } from "../layouts/AppShell";
import { ErrorBoundary } from "../components/ui";
import { NotificationBell } from "../components/shared/NotificationBell";
import { TempPasswordModal } from "../features/admin/TempPasswordModal";
import ManageJobs from "../pages/recruiter/ManageJobs";
import RecruiterDashboard from "../pages/recruiter/RecruiterDashboard";
import KanbanBoard from "../pages/recruiter/KanbanBoard";
import EmailViewPage from "../pages/public/EmailViewPage";
import { ExamImportHistory } from "../features/exam/ExamImportHistory";
import ApplicationDetail from "../pages/candidate/ApplicationDetail";
import CompanySignupForm from "../features/auth/CompanySignupForm";
import VerifyEmailPage from "../pages/VerifyEmailPage";
import SetupAccountPage from "../pages/SetupAccountPage";

const fail = (status = 500) => () => HttpResponse.json({ error: { message: "Down." } }, { status });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CL-008 sign out waits for the server", () => {
  const shell = () =>
    renderApp(<AppShell role="recruiter" />, { as: "recruiter", route: "/recruiter", path: "/recruiter/*", extraPaths: ["/"] });

  it("a failed call keeps the user signed in and says so; a retry signs out", async () => {
    let calls = 0;
    server.use(
      http.post(`${API}/auth/logout`, () => {
        calls += 1;
        if (calls === 1) return HttpResponse.json({ error: { message: "Down." } }, { status: 500 });
        setFakeSession(null);
        return new HttpResponse(null, { status: 204 });
      })
    );
    shell();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("Couldn't sign you out")).toBeInTheDocument();
    // Still signed in — here and on the server (the cookie is still valid).
    expect(useSessionStore.getState().user).not.toBeNull();
    expect(fakeSession()).not.toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("at /")).toBeInTheDocument();
    expect(useSessionStore.getState().user).toBeNull();
    expect(fakeSession()).toBeNull();
  });
});

describe("CL-009 the one-time temp password", () => {
  const open = (onClose = vi.fn()) => {
    render(<TempPasswordModal title="Temporary password" name="Asha" email="asha@x.co" password="Tmp#pass-1234" onClose={onClose} />);
    return onClose;
  };

  it("Esc asks first until the password was copied", async () => {
    const onClose = open();
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/You will not see this password again/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close anyway" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a click on the backdrop does not close it either; Go back keeps it open", async () => {
    const onClose = open();
    await userEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.queryByText(/You will not see this password again/)).toBeNull();
  });

  it("a failed Copy says so and explains what to do", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
    open();
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByText(/Couldn't copy it automatically/)).toBeInTheDocument();
    expect(screen.queryByText("Copied")).toBeNull();
  });

  it("after a successful copy, Esc closes at once; 'done' always closes", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onClose = open();
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("Tmp#pass-1234");
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("CL-001 / CL-017 notifications", () => {
  it("a failed request is not 'all caught up'", async () => {
    server.use(http.get(`${API}/notifications`, fail()));
    renderApp(<NotificationBell />, { as: "recruiter" });
    await userEvent.click(screen.getByRole("button", { name: /Notifications/ }));
    expect(await screen.findByText("Couldn't load your notifications")).toBeInTheDocument();
    expect(screen.queryByText(/all caught up/)).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("CL-005 ManageJobs", () => {
  it("applicants and capacity are unknown, not zero, when the applications request fails", async () => {
    server.use(http.get(`${API}/applications`, fail()));
    renderApp(<ManageJobs />, { as: "recruiter", route: "/recruiter/jobs", path: "/recruiter/jobs" });
    expect((await screen.findAllByTitle("Couldn't load the applicant counts")).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();

    // The close dialog does not claim a hiring count it does not have.
    await userEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/isn't available right now/)).toBeInTheDocument();
  });
});

describe("CL-006 recruiter dashboard", () => {
  it("jobs failing shows the error with Retry on the tiles too — not a skeleton for ever", async () => {
    server.use(http.get(`${API}/jobs/mine`, fail()));
    renderApp(<RecruiterDashboard />, { as: "recruiter", route: "/recruiter", path: "/recruiter" });
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(2));
  });
});

describe("CL-002 / CL-003 / GE-010 error boundary", () => {
  function Bomb({ boom, message }: { boom: boolean; message?: string }) {
    if (boom) throw new Error(message ?? "render crash");
    return <p>page is fine</p>;
  }

  it("clears itself when the resetKey (the route) changes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    function Host() {
      const [path, setPath] = useState("/a");
      return (
        <>
          <button onClick={() => setPath("/b")}>go</button>
          <ErrorBoundary area="this page" resetKey={path}>
            <Bomb boom={path === "/a"} />
          </ErrorBoundary>
        </>
      );
    }
    render(<Host />);
    expect(screen.getByText(/stopped responding/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(await screen.findByText("page is fine")).toBeInTheDocument();
  });

  it("a page whose code could not be fetched offers a full reload, not 'Reload section'", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary fullPage>
        <Bomb boom message="Failed to fetch dynamically imported module: /assets/Login-abc.js" />
      </ErrorBoundary>
    );
    expect(screen.getByText("This page couldn't be loaded.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload the page" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reload section" })).toBeNull();
  });
});

describe("CL-004 kanban: two moves committed close together", () => {
  it("the first move's error toast and cleanup are not lost", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { a } = await createJobs();
    await applyMany(a, 2);
    const [first, second] = [CANDIDATES[0][1], CANDIDATES[1][1]];

    let calls = 0;
    server.use(
      http.patch(`${API}/applications/:id/stage`, async () => {
        calls += 1;
        // The first request is slow and refused; the second is in flight meanwhile.
        if (calls === 1) {
          await new Promise((r) => setTimeout(r, 300));
          return HttpResponse.json({ error: { message: "First move refused." } }, { status: 500 });
        }
        return HttpResponse.json({ error: { message: "Second move refused." } }, { status: 500 });
      })
    );
    renderApp(<KanbanBoard />, { as: "recruiter", route: `/recruiter/jobs/${a.id}/board`, path: "/recruiter/jobs/:id/board" });
    const boardEl = await screen.findByLabelText("Pipeline board");

    for (const name of [first, second]) {
      await userEvent.click(within(boardEl).getByRole("button", { name: new RegExp(`^${name} Applied`) }));
      await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
      const dialog = await screen.findByRole("dialog", { name: new RegExp(`Reject ${name}`) });
      await userEvent.click(within(dialog).getByRole("button", { name: "Reject candidate" }));
    }
    vi.advanceTimersByTime(UNDO_MS);

    // With per-call mutate callbacks only the LAST move's toast ever appeared.
    expect(await screen.findByText("First move refused.")).toBeInTheDocument();
    expect(await screen.findByText("Second move refused.")).toBeInTheDocument();
  });
});

describe("CL-014 'view in browser'", () => {
  const view = () => renderApp(<EmailViewPage />, { route: "/email/abc", path: "/email/:token" });

  it("a 404 is an expired link", async () => {
    server.use(http.get(`${API}/email-view/:token`, fail(404)));
    view();
    expect(await screen.findByText("This link has expired")).toBeInTheDocument();
  });

  it("a server failure is not 'expired' and can be retried", async () => {
    server.use(http.get(`${API}/email-view/:token`, fail(500)));
    view();
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByText("This link has expired")).toBeNull();
  });
});

describe("CL-015 / GD-014 sections that rendered nothing on error", () => {
  it("exam import history shows the error with Retry", async () => {
    server.use(http.get(`${API}/jobs/:id/exam-imports`, fail()));
    renderApp(<ExamImportHistory job={{ id: "job-2", status: "published" }} />, { as: "recruiter" });
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("the stage progress of an application shows the error with Retry", async () => {
    server.use(http.get(`${API}/jobs/:id`, fail()));
    renderApp(<ApplicationDetail />, { as: "candidate", route: "/app/applications/app-9", path: "/app/applications/:id" });
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("CL-007 wizard buttons stay clickable (rules 7.1 / 15)", () => {
  it("company signup: Continue with an empty step shows the errors and goes to the first field", async () => {
    renderApp(<CompanySignupForm />, { route: "/signup/company", path: "/signup/company" });
    const next = screen.getByRole("button", { name: "Continue" });
    expect(next).toBeEnabled();
    await userEvent.click(next);
    expect(await screen.findByText("Full name is required.")).toBeInTheDocument();
    expect(await screen.findByText("Work email is required.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/Full Name/)).toHaveFocus());
  });

  it("verify email: 'Verify email' is clickable and asks for the code", async () => {
    renderApp(<VerifyEmailPage />, { route: "/verify-email?email=asha@x.co", path: "/verify-email" });
    const verify = screen.getByRole("button", { name: "Verify email" });
    expect(verify).toBeEnabled();
    await userEvent.click(verify);
    expect(await screen.findByText(/Enter the 6-digit code we emailed you/)).toBeInTheDocument();
  });

  it("setup account: 'Save and continue' is clickable and says what is missing", async () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: "/setup-account", state: { email: "a@x.co", ticket: "t-1" } }]}>
        <Routes>
          <Route path="/setup-account" element={<SetupAccountPage />} />
        </Routes>
      </MemoryRouter>
    );
    const finish = screen.getByRole("button", { name: "Save and continue" });
    expect(finish).toBeEnabled();
    await userEvent.click(finish);
    expect(await screen.findByText(/Enter the 6-digit code we emailed you/)).toBeInTheDocument();
  });
});
