import { describe, expect, it } from "vitest";
import { choose } from "../../test/select";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ApplicationDetail from "./ApplicationDetail";
import MyApplications from "./MyApplications";
import { renderApp } from "../../test/render";
import { getApplications } from "../../test/hiring";
import { ResumeScoreCard } from "../../features/ai/ResumeScoreCard";
import { render } from "@testing-library/react";

describe("candidate: application detail", () => {
  it("shows the job's real stage names and never any scores", async () => {
    // app-9: Priya on job-2 (Technical pipeline), seeded with an AI match score.
    renderApp(<ApplicationDetail />, { as: "candidate", route: "/app/applications/app-9", path: "/app/applications/:id" });
    const steps = await screen.findByRole("list", { name: "Hiring stages for this job" });
    expect(within(steps).getAllByRole("listitem").map((li) => li.textContent?.replace("→", "").trim())).toEqual([
      "Applied",
      "Technical Interview",
      "Coding Round",
      "HR Interview",
      "Selected",
    ]);
    expect(screen.getByText("Stage 1 of 5")).toBeInTheDocument();
    expect(screen.queryByText(/AI match/i)).toBeNull();
    expect(screen.queryByText(/\/10/)).toBeNull();
  });

  it("withdraws with confirmation and keeps the record as Withdrawn", async () => {
    renderApp(<ApplicationDetail />, { as: "candidate", route: "/app/applications/app-9", path: "/app/applications/:id" });
    await userEvent.click(await screen.findByRole("button", { name: "Withdraw application" }));
    const dialog = await screen.findByRole("dialog", { name: "Withdraw this application?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Withdraw" }));
    await waitFor(async () => {
      const app = (await getApplications("job-2")).find((a) => a.id === "app-9")!;
      expect(app.stage.kind).toBe("withdrawn");
    });
    expect(await screen.findByRole("button", { name: "Browse more roles" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Withdraw application" })).toBeNull());
  });

  it("shows the rejection message on a rejected application", async () => {
    renderApp(<ApplicationDetail />, { as: "candidate", route: "/app/applications/app-19", path: "/app/applications/:id" });
    expect(await screen.findByText("This position has been closed.")).toBeInTheDocument();
  });
});

describe("candidate: my applications", () => {
  it("filters by progress across jobs with different pipelines", async () => {
    renderApp(<MyApplications />, { as: "candidate", route: "/app/applications", path: "/app/applications" });
    await screen.findAllByText("Frontend Intern");
    await choose(screen.getAllByRole("combobox")[0]!, "rejected");
    await waitFor(() => expect(screen.queryAllByText("Frontend Intern")).toHaveLength(0));
    expect(screen.getAllByText("Data Analyst").length).toBeGreaterThan(0);
  });
});

describe("resume score card", () => {
  it("shows score, verdict and tips", () => {
    render(
      <ResumeScoreCard
        analyzing={false}
        resume={{
          key: "k",
          fileName: "cv.pdf",
          sizeBytes: 1,
          uploadedAt: new Date().toISOString(),
          generalScore: 84,
          generalFeedback: ["Add numbers.", "Use one column."],
          scoredAt: new Date().toISOString(),
        }}
      />
    );
    expect(screen.getByRole("img", { name: "Score 84 out of 100" })).toBeInTheDocument();
    expect(screen.getByText("Strong resume")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("shows the analyzing state and a non-retryable unreadable-PDF error", () => {
    const { rerender } = render(<ResumeScoreCard analyzing resume={null} />);
    expect(screen.getByRole("status")).toHaveTextContent("Analyzing your resume");
    rerender(
      <ResumeScoreCard
        analyzing={false}
        resume={null}
        error={{ message: "We couldn't read any text in this PDF.", action: "Scanned PDFs aren't supported yet.", retryable: false }}
        onRetry={() => {}}
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("couldn't read");
    expect(screen.queryByRole("button", { name: "Retry analysis" })).toBeNull();
  });
});
