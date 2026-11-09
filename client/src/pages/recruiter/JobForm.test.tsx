import { describe, expect, it } from "vitest";
import { choose, optionsOf } from "../../test/select";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import JobForm from "./JobForm";
import { renderApp } from "../../test/render";
import { getApplications, getJob, getRecruiterJobs, updateApplicationStage } from "../../test/hiring";
import { sorted } from "@shared/pipeline";

const newForm = () =>
  renderApp(<JobForm />, {
    as: "recruiter",
    route: "/recruiter/jobs/new",
    path: "/recruiter/jobs/new",
    extraPaths: ["/recruiter/jobs"],
  });

async function fillRequired() {
  await userEvent.type(await screen.findByLabelText(/Job title/), "Platform Engineer");
  await userEvent.type(screen.getByLabelText(/^Location/), "Pune, India");
  await userEvent.type(
    screen.getByLabelText(/^Description/),
    "Build and run the platform every HireLens team ships on, end to end."
  );
}

describe("Post a job — with its own pipeline", () => {
  it("publishes a job with a template pipeline and vacancies", async () => {
    newForm();
    // The form appears once the pipeline templates have loaded.
    const publish = (await screen.findAllByRole("button", { name: /Publish job/ }))[0];
    // Never disabled (Rule 7.1, UI polish Phase 5): pressing it early says what is missing
    // and takes the recruiter to the first gap, and nothing is saved.
    expect(publish).toBeEnabled();
    const before = (await getRecruiterJobs("u-rec-1")).length;
    await userEvent.click(publish);
    expect(await screen.findByText(/fields? needs? attention/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Job title/)).toHaveFocus();
    expect(await getRecruiterJobs("u-rec-1")).toHaveLength(before);

    await fillRequired();
    await userEvent.clear(screen.getByLabelText(/Vacancies/));
    await userEvent.type(screen.getByLabelText(/Vacancies/), "5");
    await userEvent.click(screen.getByRole("button", { name: /Technical/ }));

    await waitFor(() => expect(publish).toBeEnabled());
    await userEvent.click(publish);
    expect(await screen.findByText("at /recruiter/jobs")).toBeInTheDocument();

    const job = (await getRecruiterJobs("u-rec-1")).find((j) => j.title === "Platform Engineer")!;
    expect(job.status).toBe("published");
    expect(job.vacancies).toBe(5);
    expect(sorted(job.pipeline).map((s) => s.name)).toEqual([
      "Applied",
      "Technical Interview",
      "Coding Round",
      "HR Interview",
      "Selected",
    ]);
  });

  it("saves a draft with only a title", async () => {
    newForm();
    await userEvent.type(await screen.findByLabelText(/Job title/), "Future role");
    await userEvent.click(screen.getAllByRole("button", { name: /Save as draft/ })[0]);
    expect(await screen.findByText("at /recruiter/jobs")).toBeInTheDocument();
    const job = (await getRecruiterJobs("u-rec-1")).find((j) => j.title === "Future role")!;
    expect(job.status).toBe("draft");
  });

  it("polishes the salary box to an Indian-grouped number on blur", async () => {
    newForm();
    const min = await screen.findByLabelText(/Minimum salary/);
    await userEvent.type(min, "6l");
    await userEvent.tab();
    expect(min).toHaveValue("6,00,000");
  });

  it("adds a typed-but-not-submitted responsibility when the box loses focus", async () => {
    newForm();
    const draft = await screen.findByPlaceholderText(/Build and ship React components/);
    await userEvent.type(draft, "Own the on-call rotation");
    await userEvent.tab();
    expect(await screen.findByDisplayValue("Own the on-call rotation")).toBeInTheDocument();
  });

  it("warns instead of silently saving when a draft's salary can't be read", async () => {
    newForm();
    await userEvent.type(await screen.findByLabelText(/Job title/), "Unreadable salary role");
    const min = await screen.findByLabelText(/Minimum salary/);
    await userEvent.type(min, "not a number");
    await userEvent.click(screen.getAllByRole("button", { name: /Save as draft/ })[0]);
    expect(await screen.findByText(/Fix the minimum salary first/)).toBeInTheDocument();
    expect((await getRecruiterJobs("u-rec-1")).find((j) => j.title === "Unreadable salary role")).toBeUndefined();
  });
});

describe("Edit a job — removing a stage that holds candidates", () => {
  it("asks where to move them, then saves safely", async () => {
    // job-1 (Standard): app-1 and app-8 are in Screening.
    renderApp(<JobForm />, {
      as: "recruiter",
      route: "/recruiter/jobs/job-1/edit",
      path: "/recruiter/jobs/:id/edit",
      extraPaths: ["/recruiter/jobs"],
    });
    await userEvent.click(await screen.findByRole("button", { name: "Remove Screening" }));
    await userEvent.click(screen.getAllByRole("button", { name: /Save changes/ })[0]);

    const dialog = await screen.findByRole("dialog", { name: /Move candidates before removing/ });
    expect(within(dialog).getByText(/2 candidates are still in the stage/)).toBeInTheDocument();
    const go = within(dialog).getByRole("button", { name: /Move candidates & save/ });
    expect(go).toBeDisabled();
    // Only open stages are offered (never the final stage).
    const options = (await optionsOf(within(dialog).getByRole("combobox"))).map((o) => o.text);
    expect(options).toEqual(["Choose a stage…", "Applied", "Interview", "Offer"]);
    await choose(within(dialog).getByRole("combobox"), "applied");
    await userEvent.click(go);

    expect(await screen.findByText("at /recruiter/jobs")).toBeInTheDocument();
    expect((await getJob("job-1")).pipeline.map((s) => s.name)).toEqual(["Applied", "Interview", "Offer", "Hired"]);
    const apps = await getApplications("job-1");
    expect(apps.find((a) => a.id === "app-1")!.stage.name).toBe("Applied");
    expect(apps.find((a) => a.id === "app-8")!.stage.name).toBe("Applied");
  });

  it("warns when vacancies drop below the confirmed count", async () => {
    await updateApplicationStage("app-5", "final"); // job-1: now 2 confirmed
    renderApp(<JobForm />, { as: "recruiter", route: "/recruiter/jobs/job-1/edit", path: "/recruiter/jobs/:id/edit" });
    const vacancies = await screen.findByLabelText(/Vacancies/);
    await userEvent.clear(vacancies);
    await userEvent.type(vacancies, "1");
    expect(await screen.findByText(/2 candidates are already confirmed/)).toBeInTheDocument();
  });
});
