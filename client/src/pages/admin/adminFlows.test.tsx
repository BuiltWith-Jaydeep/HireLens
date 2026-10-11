import { fakeAccountStatus } from "../../test/fake-server/auth";
import { choose, optionsOf } from "../../test/select";
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminJobDetail from "./AdminJobDetail";
import Recruiters from "./Recruiters";
import RecruiterDetail from "./RecruiterDetail";
import { renderApp } from "../../test/render";
import * as api from "../../lib/api";
import { getApplications, getJob } from "../../test/hiring";
import { withActor } from "../../test/withActor";

const getRecruiters = withActor(api.getRecruiters);

describe("admin: final close with over-capacity decision", () => {
  it("requires choosing exactly the vacancies before closing, then closes", async () => {
    // job-4 seed: 3 confirmed for 2 vacancies, closing.
    renderApp(<AdminJobDetail />, { as: "admin", route: "/admin/jobs/job-4", path: "/admin/jobs/:id" });
    await userEvent.click((await screen.findAllByRole("button", { name: "Finalize close" }))[0]);

    const dialog = await screen.findByRole("dialog", { name: /Close "Backend Engineer/ });
    const confirm = within(dialog).getByRole("button", { name: "Close job permanently" });
    expect(confirm).toBeDisabled();

    await userEvent.click(within(dialog).getByRole("radio", { name: /Choose 2 to keep/ }));
    const boxes = within(dialog).getAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    await userEvent.click(boxes[0]);
    expect(confirm).toBeDisabled();
    await userEvent.click(boxes[1]);
    // Two picked → the third can't be ticked, and closing is allowed.
    expect(boxes[2]).toBeDisabled();
    expect(within(dialog).getByText(/2 of 2 selected/)).toBeInTheDocument();
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);

    await waitFor(async () => expect((await getJob("job-4")).status).toBe("closed"));
    const apps = await getApplications("job-4");
    expect(apps.filter((a) => a.stage.kind === "final")).toHaveLength(2);
    expect(apps.filter((a) => a.rejectionReason === "The position has been filled.")).toHaveLength(1);
  });

  it("shows the pipeline read-only (no drag handles, no move controls)", async () => {
    renderApp(<AdminJobDetail />, { as: "admin", route: "/admin/jobs/job-1", path: "/admin/jobs/:id" });
    const board = await screen.findByLabelText("Pipeline board");
    expect(within(board).queryAllByRole("button", { name: /^Drag / })).toHaveLength(0);
    await userEvent.click(within(board).getByRole("button", { name: /Priya Sharma/ }));
    const panel = await screen.findByRole("dialog", { name: "Priya Sharma" });
    expect(within(panel).queryByText("Move this candidate")).toBeNull();
    expect(within(panel).queryByRole("button", { name: "Save evaluation" })).toBeNull();
    expect(within(panel).getByText("AI job match")).toBeInTheDocument();
  });
});

describe("admin: recruiter management", () => {
  it("creates a recruiter and shows the temporary password once", async () => {
    renderApp(<Recruiters />, { as: "admin", route: "/admin/recruiters", path: "/admin/recruiters" });
    await userEvent.click(await screen.findByRole("button", { name: "Create recruiter" }));
    const form = await screen.findByRole("dialog", { name: "Create a recruiter account" });
    await userEvent.type(within(form).getByLabelText(/Full name/), "Raj Patel");
    await userEvent.type(within(form).getByLabelText(/Work email/), "raj@hirelens.com");
    await userEvent.click(within(form).getByRole("button", { name: "Create account" }));

    const pw = await screen.findByRole("dialog", { name: "Recruiter account created" });
    expect(within(pw).getByText(/only time it's shown/)).toBeInTheDocument();
    await userEvent.click(within(pw).getByRole("button", { name: /done/ }));
    expect(await screen.findByText("Raj Patel")).toBeInTheDocument();
    expect((await getRecruiters("u-admin-1")).find((r) => r.email === "raj@hirelens.com")).toMatchObject({
      status: "invited",
      companyId: "co-1",
    });
  });

  it("disables (reassigning open AND draft jobs) and re-enables a recruiter with confirmation", async () => {
    renderApp(<RecruiterDetail />, { as: "admin", route: "/admin/recruiters/u-rec-1", path: "/admin/recruiters/:id" });
    await userEvent.click(await screen.findByRole("button", { name: "Disable account" }));
    const confirm = await screen.findByRole("dialog", { name: "Disable Amit Verma?" });
    expect(within(confirm).getByText(/must first move to another active recruiter of your company/)).toBeInTheDocument();
    // Only active recruiters of the same company are offered (not invited Rajesh, not disabled Farhan).
    const offered = (await optionsOf(within(confirm).getByRole("combobox"))).map((o) => o.value);
    expect(offered).toEqual(["", "u-rec-2"]);
    const go = within(confirm).getByRole("button", { name: "Reassign & disable" });
    expect(go).toBeDisabled();
    await choose(within(confirm).getByRole("combobox"), "u-rec-2");
    await userEvent.click(go);
    // Shown at once; saved after the 5 s Undo window.
    expect(await screen.findByRole("button", { name: "Enable account" })).toBeInTheDocument();
    expect(await fakeAccountStatus("u-rec-1")).toBe("active");
    await waitFor(async () => expect(await fakeAccountStatus("u-rec-1")).toBe("disabled"), { timeout: 9000 });
    await userEvent.click(await screen.findByRole("button", { name: "Enable account" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Enable account" }));
    await waitFor(async () => expect(await fakeAccountStatus("u-rec-1")).toBe("active"), { timeout: 9000 });
  }, 30_000);

  it("delete requires reassigning active jobs", async () => {
    renderApp(<RecruiterDetail />, {
      as: "admin",
      route: "/admin/recruiters/u-rec-2",
      path: "/admin/recruiters/:id",
      extraPaths: ["/admin/recruiters"],
    });
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Sara Iyer?" });
    const go = within(dialog).getByRole("button", { name: "Reassign & delete" });
    expect(go).toBeDisabled();
    await choose(within(dialog).getByRole("combobox"), "u-rec-1");
    await userEvent.click(go);
    expect(await screen.findByText("at /admin/recruiters")).toBeInTheDocument();
    expect(await fakeAccountStatus("u-rec-2")).toBe("deleted");
  });
});
