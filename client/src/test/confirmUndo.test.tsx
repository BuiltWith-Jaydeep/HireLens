// Confirm-before / undo-after safety nets and the candidate's decline flow.

import { describe, expect, it } from "vitest";
import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PipelineBuilder } from "../features/jobs/PipelineBuilder";
import { Toaster } from "../components/ui";
import JobForm from "../pages/recruiter/JobForm";
import ApplicationDetail from "../pages/candidate/ApplicationDetail";
import NotificationsPage from "../pages/shared/NotificationsPage";
import DashboardRouter from "../pages/DashboardRouter";
import { renderApp } from "./render";
import { getApplications, getNotifications } from "../lib/api";
import { sorted, validatePipeline } from "@shared/pipeline";
import { GLOBAL_TEMPLATES, fromTemplate } from "./fixtures";
import type { PipelineStage, User } from "@shared/types";

function Harness({ initial, occupancy }: { initial: PipelineStage[]; occupancy?: Record<string, number> }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <PipelineBuilder templates={GLOBAL_TEMPLATES} value={value} onChange={setValue} issues={validatePipeline(value)} occupancy={occupancy} />
      <output data-testid="stages">{sorted(value).map((s) => `${s.name}#${s.id}`).join(" > ")}</output>
      <Toaster />
    </>
  );
}
const stagesText = () => screen.getByTestId("stages").textContent ?? "";

describe("pipeline builder safety nets", () => {
  it("removing a stage can be undone, back in its place", async () => {
    render(<Harness initial={fromTemplate("standard")} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove Interview" }));
    expect(stagesText()).not.toMatch(/Interview/);
    await userEvent.click(await screen.findByRole("button", { name: /Undo/ }));
    expect(stagesText().split(" > ").map((s) => s.split("#")[0])).toEqual([
      "Applied",
      "Screening",
      "Interview",
      "Offer",
      "Hired",
    ]);
  });

  it("switching template on an existing job asks first and keeps same-named stages", async () => {
    const initial = fromTemplate("standard");
    const offer = initial.find((s) => s.name === "Offer")!;
    render(<Harness initial={initial} occupancy={{ [offer.id]: 2 }} />);

    await userEvent.click(screen.getByRole("button", { name: /Full corporate/ }));
    const dialog = await screen.findByRole("dialog", { name: /Switch to the Full corporate template/ });
    expect(stagesText()).toMatch(/Screening/); // nothing changed yet
    await userEvent.click(within(dialog).getByRole("button", { name: "Switch template" }));

    expect(stagesText()).toMatch(/Technical Interview/);
    // "Offer" kept its id, so its 2 candidates stay put.
    expect(stagesText()).toContain(`Offer#${offer.id}`);

    await userEvent.click(await screen.findByRole("button", { name: /Undo/ }));
    expect(stagesText()).toMatch(/Screening/);
  });
});

describe("job form: unsaved changes", () => {
  const form = () =>
    renderApp(<JobForm />, {
      as: "recruiter",
      route: "/recruiter/jobs/new",
      path: "/recruiter/jobs/new",
      extraPaths: ["/recruiter/jobs"],
    });

  it("Cancel leaves straight away when nothing changed", async () => {
    form();
    await userEvent.click((await screen.findAllByRole("button", { name: "Cancel" }))[0]);
    expect(await screen.findByText("at /recruiter/jobs")).toBeInTheDocument();
  });

  it("Cancel asks before discarding typed changes", async () => {
    form();
    await userEvent.type(await screen.findByLabelText(/Job title/), "Platform Engineer");
    await userEvent.click(screen.getAllByRole("button", { name: "Cancel" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Discard your changes?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText(/Job title/)).toHaveValue("Platform Engineer");

    await userEvent.click(screen.getAllByRole("button", { name: "Cancel" })[0]);
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Discard your changes?" })).getByRole("button", {
        name: "Discard changes",
      })
    );
    expect(await screen.findByText("at /recruiter/jobs")).toBeInTheDocument();
  });
});

describe("candidate: application ownership and declining an offer", () => {
  // app-20: Suresh (u-cand-9) is in job-2's final stage; job-2 is published.
  const suresh: User = {
    id: "u-cand-9",
    name: "Candidate Nine",
    email: "u-cand-9@example.com",
    role: "candidate",
    status: "active",
    createdAt: "2026-05-01T00:00:00.000Z",
  };

  it("another candidate's application is not found", async () => {
    renderApp(<ApplicationDetail />, { as: "candidate", route: "/app/applications/app-20", path: "/app/applications/:id" });
    expect(await screen.findByText(/couldn't find that application/)).toBeInTheDocument();
  });

  it("declines with an optional reason; the recruiter is told", async () => {
    renderApp(<ApplicationDetail />, { as: suresh, route: "/app/applications/app-20", path: "/app/applications/:id" });
    await userEvent.click(await screen.findByRole("button", { name: "Decline offer" }));
    const dialog = await screen.findByRole("dialog", { name: "Decline this offer?" });
    await userEvent.type(within(dialog).getByLabelText(/Reason/), "Accepted another offer");
    await userEvent.click(within(dialog).getByRole("button", { name: "Decline offer" }));

    await waitFor(async () => {
      const app = (await getApplications("job-2")).find((a) => a.id === "app-20")!;
      expect(app.stage.kind).toBe("declined");
      expect(app.declineReason).toBe("Accepted another offer");
    });
    expect((await getNotifications("u-rec-1"))[0].kind).toBe("offer-declined");
  });
});

describe("notifications: mark all read can be undone", () => {
  it("restores exactly the ones that were unread", async () => {
    renderApp(<NotificationsPage />, { as: "recruiter", route: "/recruiter/notifications", path: "/recruiter/notifications" });
    const before = (await getNotifications("u-rec-1")).filter((n) => !n.read).map((n) => n.id);
    expect(before.length).toBeGreaterThan(0);

    await userEvent.click(await screen.findByRole("button", { name: "Mark all read" }));
    await waitFor(async () => expect((await getNotifications("u-rec-1")).every((n) => n.read)).toBe(true));
    await userEvent.click(await screen.findByRole("button", { name: /Undo/ }));
    await waitFor(async () =>
      expect((await getNotifications("u-rec-1")).filter((n) => !n.read).map((n) => n.id).sort()).toEqual(
        [...before].sort()
      )
    );
  });
});

describe("/dashboard has no role picker", () => {
  it("sends a signed-out visitor to the login page", async () => {
    renderApp(<DashboardRouter />, { as: null, route: "/dashboard", path: "/dashboard", extraPaths: ["/login"] });
    expect(await screen.findByText("at /login")).toBeInTheDocument();
  });
});
