import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import KanbanBoard from "./KanbanBoard";
import { API, server } from "../../test/msw/server";
import { renderApp } from "../../test/render";
import { applyMany, createJobs, notificationsOf, CANDIDATES } from "../../test/fixtures";
import { getApplications, getJob } from "../../test/hiring";
import { UNDO_MS } from "../../stores/uiStore";
import { NOTIFICATIONS_REFETCH_MS, useNotifications } from "../../hooks/useNotifications";
import { useSessionStore } from "../../stores/sessionStore";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The board with the navbar's bell beside it, as in the app shell. */
function BoardWithBell() {
  const userId = useSessionStore((s) => s.user?.id);
  const bell = useNotifications(userId);
  return (
    <>
      <output data-testid="bell">{bell.data ? "ready" : "loading"}</output>
      <KanbanBoard />
    </>
  );
}

const board = (route: string) =>
  renderApp(<KanbanBoard />, { as: "recruiter", route, path: "/recruiter/jobs/:id/board" });

/** Column headers on the desktop board, in order. */
async function columnNames() {
  const boardEl = await screen.findByLabelText("Pipeline board");
  return within(boardEl)
    .getAllByLabelText(/candidate/)
    .map((el) => el.getAttribute("aria-label")!.split(":")[0]);
}

describe("dynamic Kanban", () => {
  it("Job A shows only Job A's columns; Job B only Job B's", async () => {
    const { a, b } = await createJobs();
    await applyMany(a, 1);
    await applyMany(b, 1);

    const first = board(`/recruiter/jobs/${a.id}/board`);
    expect(await columnNames()).toEqual(["Applied", "Exam", "Selected", "Rejected", "Withdrawn", "Offer declined"]);
    first.unmount();

    board(`/recruiter/jobs/${b.id}/board`);
    expect(await columnNames()).toEqual([
      "Applied",
      "Technical Interview",
      "Coding Round",
      "HR Interview",
      "Selected",
      "Rejected",
      "Withdrawn",
      "Offer declined",
    ]);
  });

  it("filters cards by AI match band and shows filtered counts", async () => {
    board("/recruiter/jobs/job-1/board"); // seeded: match 86, 58, 91, 64, 82, 41, 94, unscored
    await screen.findByLabelText("Pipeline board");
    const bands = screen.getByRole("radiogroup", { name: "AI match score" });
    expect(within(bands).getByRole("radio", { name: /80–100\s*4/ })).toBeInTheDocument();
    await userEvent.click(within(bands).getByRole("radio", { name: /Not scored/ }));
    const boardEl = screen.getByLabelText("Pipeline board");
    expect(within(boardEl).getAllByText("Dev Patel").length).toBe(1);
    expect(within(boardEl).queryByText("Kavya Menon")).toBeNull();
  });

  it("moving to the final stage asks to confirm, warns at capacity, keeps the job open and notifies", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // job-2 seed: Technical pipeline, 4 of 5 confirmed; Meera is in HR Interview.
    board("/recruiter/jobs/job-2/board");
    const boardEl = await screen.findByLabelText("Pipeline board");
    await userEvent.click(within(boardEl).getByRole("button", { name: "Meera Joshi Applied 11 days ago" }));

    await userEvent.click(await screen.findByRole("button", { name: /Confirm — Selected/ }));
    const dialog = await screen.findByRole("dialog", { name: /Move Meera Joshi to Selected/ });
    expect(within(dialog).getByText(/confirmed hire/)).toHaveTextContent("5");
    await userEvent.click(within(dialog).getByRole("button", { name: "Move to Selected" }));

    // Undo window: the card moved on screen, but nothing is saved or sent yet.
    expect(await screen.findByRole("button", { name: /Undo/ })).toBeInTheDocument();
    expect((await getApplications("job-2")).find((a) => a.candidateName === "Meera Joshi")?.stageId).not.toBe("final");
    vi.advanceTimersByTime(UNDO_MS);

    await waitFor(async () => {
      const notes = await notificationsOf("u-rec-1");
      expect(notes.some((n) => n.kind === "capacity-reached" && n.jobId === "job-2")).toBe(true);
    });
    expect((await getJob("job-2")).status).toBe("published");
    expect(await screen.findByText(/Required hiring capacity reached \(5\/5\)/)).toBeInTheDocument();
  });

  it("Undo inside the window puts the card back and saves nothing", async () => {
    board("/recruiter/jobs/job-2/board");
    const boardEl = await screen.findByLabelText("Pipeline board");
    await userEvent.click(within(boardEl).getByRole("button", { name: "Meera Joshi Applied 11 days ago" }));
    await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("dialog", { name: /Reject Meera Joshi/ });
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject candidate" }));

    await userEvent.click(await screen.findByRole("button", { name: /Undo/ }));
    expect(await screen.findByText("Move undone")).toBeInTheDocument();
    const meera = (await getApplications("job-2")).find((a) => a.candidateName === "Meera Joshi")!;
    expect(meera.stage.kind).toBe("active");
    expect((await notificationsOf(meera.candidateId)).some((n) => /not taken forward/.test(n.message))).toBe(false);
  });

  it("leaving the board saves moves still inside their undo window", async () => {
    const view = board("/recruiter/jobs/job-2/board");
    const boardEl = await screen.findByLabelText("Pipeline board");
    await userEvent.click(within(boardEl).getByRole("button", { name: "Meera Joshi Applied 11 days ago" }));
    await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("dialog", { name: /Reject Meera Joshi/ });
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject candidate" }));
    await screen.findByRole("button", { name: /Undo/ });

    view.unmount();
    await waitFor(async () => {
      const meera = (await getApplications("job-2")).find((a) => a.candidateName === "Meera Joshi")!;
      expect(meera.stage.kind).toBe("rejected");
    });
  });

  it("closing the tab saves a move still inside its undo window, with the typed reason", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    board("/recruiter/jobs/job-2/board");
    const boardEl = await screen.findByLabelText("Pipeline board");
    await userEvent.click(within(boardEl).getByRole("button", { name: "Meera Joshi Applied 11 days ago" }));
    await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("dialog", { name: /Reject Meera Joshi/ });
    await userEvent.type(within(dialog).getByLabelText(/Reason/), "The role needs more backend experience.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject candidate" }));
    await screen.findByRole("button", { name: /Undo/ });

    window.dispatchEvent(new Event("pagehide"));
    await waitFor(async () => {
      const meera = (await getApplications("job-2")).find((a) => a.candidateName === "Meera Joshi")!;
      expect(meera.stage.kind).toBe("rejected");
      expect(meera.rejectionReason).toBe("The role needs more backend experience.");
    });
    // Sent so that it outlives the page.
    expect(fetchSpy.mock.calls.some(([, init]) => init?.keepalive === true)).toBe(true);
  });

  it("rejecting without a reason keeps the standard message", async () => {
    const view = board("/recruiter/jobs/job-2/board");
    const boardEl = await screen.findByLabelText("Pipeline board");
    await userEvent.click(within(boardEl).getByRole("button", { name: "Meera Joshi Applied 11 days ago" }));
    await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("dialog", { name: /Reject Meera Joshi/ });
    await userEvent.click(within(dialog).getByRole("button", { name: "Reject candidate" }));
    await screen.findByRole("button", { name: /Undo/ });

    view.unmount();
    await waitFor(async () => {
      const meera = (await getApplications("job-2")).find((a) => a.candidateName === "Meera Joshi")!;
      expect(meera.rejectionReason).toBe("Not selected for this role.");
    });
  });

  it("a new notice on the bell's poll brings the open board up to date", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { a } = await createJobs();
    renderApp(<BoardWithBell />, { as: "recruiter", route: `/recruiter/jobs/${a.id}/board`, path: "/recruiter/jobs/:id/board" });
    expect(await screen.findByText("No one's applied to this job yet")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("bell")).toHaveTextContent("ready"));

    // Somebody else acts: a candidate applies, the owner gets a notice.
    await applyMany(a, 1);
    expect(screen.getByText("No one's applied to this job yet")).toBeInTheDocument();
    vi.advanceTimersByTime(NOTIFICATIONS_REFETCH_MS);

    const boardEl = await screen.findByLabelText("Pipeline board");
    expect((await within(boardEl).findAllByText(CANDIDATES[0][1])).length).toBeGreaterThan(0);
  });

  it("refuses to open another recruiter's board", async () => {
    board("/recruiter/jobs/job-3/board"); // owned by Sara
    expect(await screen.findByText("This board belongs to another recruiter")).toBeInTheDocument();
  });

  it("a job that fails to load shows the error with Retry, not the skeleton for ever", async () => {
    server.use(http.get(`${API}/jobs/:id`, () => HttpResponse.json({ error: { message: "Down" } }, { status: 500 })));
    board("/recruiter/jobs/job-1/board");
    expect(await screen.findByRole("button", { name: /retry|try again/i })).toBeInTheDocument();
  });
});
