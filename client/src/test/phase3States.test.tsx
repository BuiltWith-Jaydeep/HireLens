// Phase 3 (ui-polish-plan): smart skeleton timing, section crash isolation, offline banner,
// read-retry policy, local drafts, and one failing request not blanking a dashboard.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { API, server } from "./msw/server";
import { renderApp } from "./render";
import { createJobs } from "./fixtures";
import { useDelayedLoading } from "../hooks/useDelayedLoading";
import { useFormDraft } from "../hooks/useFormDraft";
import { useSessionStore } from "../stores/sessionStore";
import { clearDrafts, readDraft, stripSensitive, writeDraft } from "../lib/drafts";
import { readRetry, readRetryDelay } from "../lib/queryRetry";
import { ApiError } from "../lib/api/client";
import { DraftNotice, OfflineBanner, StateWrapper } from "../components/ui";
import RecruiterDashboard from "../pages/recruiter/RecruiterDashboard";
import { DEMO_USERS } from "./fixtures";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  onlineManager.setOnline(true);
});

describe("useDelayedLoading (no skeleton under 200 ms, at least 400 ms once shown)", () => {
  it("a load that ends within 200 ms never shows the skeleton", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ w }) => useDelayedLoading(w), { initialProps: { w: true } });
    expect(result.current).toBe("reserve");
    act(() => void vi.advanceTimersByTime(150));
    expect(result.current).toBe("reserve");
    rerender({ w: false });
    expect(result.current).toBe("off");
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current).toBe("off");
  });

  it("shows after 200 ms and then stays at least 400 ms, even if the data is ready sooner", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ w }) => useDelayedLoading(w), { initialProps: { w: true } });
    act(() => void vi.advanceTimersByTime(200));
    expect(result.current).toBe("show");
    act(() => void vi.advanceTimersByTime(100));
    rerender({ w: false });
    expect(result.current).toBe("hold");
    act(() => void vi.advanceTimersByTime(299));
    expect(result.current).toBe("hold");
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current).toBe("off");
  });

  it("a skeleton shown for longer than 400 ms goes as soon as the data is there", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ w }) => useDelayedLoading(w), { initialProps: { w: true } });
    act(() => void vi.advanceTimersByTime(900));
    expect(result.current).toBe("show");
    rerender({ w: false });
    expect(result.current).toBe("off");
  });
});

describe("StateWrapper", () => {
  const props = { isLoading: false, isError: false, error: undefined, loading: <p>loading</p>, empty: <p>empty</p> };

  it("keeps its space but hides the skeleton during the first 200 ms, then shows it", () => {
    vi.useFakeTimers();
    const { container } = render(
      <StateWrapper {...props} isLoading data={undefined}>
        {() => <p>content</p>}
      </StateWrapper>
    );
    const gate = container.querySelector(".hl-skel-gate");
    expect(gate?.getAttribute("data-phase")).toBe("reserve");
    expect(screen.getByText("loading")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(200));
    expect(container.querySelector(".hl-skel-gate")?.getAttribute("data-phase")).toBe("show");
  });

  it("a render crash in one section is caught there; its sibling keeps working", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <>
        <StateWrapper {...props} data={[1]} area="the first section">
          {() => {
            throw new Error("boom");
          }}
        </StateWrapper>
        <StateWrapper {...props} data={[2]}>
          {() => <p>second is fine</p>}
        </StateWrapper>
      </>
    );
    expect(screen.getByText(/The first section stopped responding/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload section" })).toBeInTheDocument();
    expect(screen.getByText("second is fine")).toBeInTheDocument();
  });
});

describe("read retries", () => {
  it("retries twice, never on a 4xx answer", () => {
    expect(readRetry(0, new Error("network"))).toBe(true);
    expect(readRetry(1, new ApiError("down", 503))).toBe(true);
    expect(readRetry(2, new Error("network"))).toBe(false);
    expect(readRetry(0, new ApiError("forbidden", 403))).toBe(false);
    expect(readRetry(0, new ApiError("missing", 404))).toBe(false);
  });
  it("waits 1 s, then 2 s", () => {
    expect(readRetryDelay(0)).toBe(1000);
    expect(readRetryDelay(1)).toBe(2000);
    expect(readRetryDelay(5)).toBe(4000);
  });
});

describe("OfflineBanner", () => {
  it("says so when the connection goes and when it returns", () => {
    vi.useFakeTimers();
    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => onlineManager.setOnline(false));
    expect(screen.getByRole("status")).toHaveTextContent(/You're offline/);
    act(() => onlineManager.setOnline(true));
    expect(screen.getByRole("status")).toHaveTextContent(/Back online/);
    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("local drafts", () => {
  it("never stores passwords, codes or tokens, at any depth", () => {
    expect(
      stripSensitive({ name: "A", password: "x", nested: { otpCode: "1", token: "t", note: "keep" }, list: [{ secret: 1, ok: 2 }] })
    ).toEqual({ name: "A", nested: { note: "keep" }, list: [{ ok: 2 }] });
  });

  it("expires after 7 days and is wiped by clearDrafts", () => {
    vi.useFakeTimers();
    writeDraft("u1", "k", { a: 1 });
    expect(readDraft("u1", "k")).toEqual({ a: 1 });
    vi.advanceTimersByTime(7 * 24 * 60 * 60 * 1000 + 1);
    expect(readDraft("u1", "k")).toBeNull();
    writeDraft("u1", "k2", { a: 1 });
    clearDrafts();
    expect(readDraft("u1", "k2")).toBeNull();
  });

  function Notes({ saveFails }: { saveFails?: boolean }) {
    const [text, setText] = useState("");
    const draft = useFormDraft<string>({
      key: "notes",
      value: text,
      dirty: text.trim() !== "",
      apply: setText,
      reset: () => setText(""),
    });
    return (
      <div>
        <DraftNotice draft={draft} />
        <textarea aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} />
        <button
          onClick={() => {
            if (!saveFails) draft.clear();
          }}
        >
          Save
        </button>
      </div>
    );
  }

  const signIn = () => useSessionStore.setState({ user: DEMO_USERS.recruiter, hydrated: true });

  it("keeps typed work, restores it on a fresh mount with a Discard that forgets it", async () => {
    signIn();
    const first = render(<Notes />);
    await userEvent.type(screen.getByLabelText("Note"), "half-written");
    await waitFor(() => expect(readDraft(DEMO_USERS.recruiter.id, "notes")).toBe("half-written"));
    first.unmount();

    render(<Notes />);
    expect(await screen.findByText("Restored your unsaved changes.")).toBeInTheDocument();
    expect(screen.getByLabelText("Note")).toHaveValue("half-written");
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Note")).toHaveValue("");
    expect(screen.queryByText("Restored your unsaved changes.")).toBeNull();
    expect(readDraft(DEMO_USERS.recruiter.id, "notes")).toBeNull();
  });

  it("a successful save clears the draft; a failed one keeps it", async () => {
    signIn();
    const { unmount } = render(<Notes saveFails />);
    await userEvent.type(screen.getByLabelText("Note"), "keep me");
    await waitFor(() => expect(readDraft(DEMO_USERS.recruiter.id, "notes")).toBe("keep me"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(readDraft(DEMO_USERS.recruiter.id, "notes")).toBe("keep me");
    unmount();

    render(<Notes />);
    expect(await screen.findByLabelText("Note")).toHaveValue("keep me");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(readDraft(DEMO_USERS.recruiter.id, "notes")).toBeNull();
  });

  it("a deliberate sign-out wipes drafts; an ended session keeps them", () => {
    signIn();
    writeDraft("u1", "k", { a: 1 });
    useSessionStore.getState().signOut("Your session ended.");
    expect(readDraft("u1", "k")).toEqual({ a: 1 });
    useSessionStore.getState().signOut();
    expect(readDraft("u1", "k")).toBeNull();
  });
});

describe("recruiter dashboard: one failing request does not blank the rest", () => {
  it("applications failing leaves the Open jobs tile and the job list working", async () => {
    await createJobs("u-rec-1");
    server.use(http.get(`${API}/applications`, () => HttpResponse.json({ error: { message: "Down." } }, { status: 500 })));
    renderApp(<RecruiterDashboard />, { as: "recruiter", route: "/recruiter", path: "/recruiter" });
    // The applicant tiles say what failed, with their own Retry...
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
    // ...while the jobs request still fills its own tile and the list.
    expect(await screen.findByText("Open jobs")).toBeInTheDocument();
    expect(screen.queryByText("New applicants")).toBeNull();
  });
});
