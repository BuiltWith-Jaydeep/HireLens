// The screens of B13c (text addressed to an AI), B13d ("Found in your resume")
// and B13e (similar resumes). Through MSW → the fake server.
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CandidateProfile from "../../pages/candidate/CandidateProfile";
import { EvaluationPanel } from "../kanban/EvaluationPanel";
import { CandidateCard } from "../kanban/CandidateCard";
import { DndContext } from "@dnd-kit/core";
import { renderApp } from "../../test/render";
import { db } from "../../test/fake-server/store";
import { getApplications } from "../../test/hiring";
import { toCandidateApplication } from "../../test/fake-server/internal";

const boardOf = (jobId: string) => getApplications(jobId, { id: "u-rec-1" });

describe("recruiter — a resume that talks to the AI (B13c)", () => {
  it("shows the badge and its line when the flag is set, and never otherwise", async () => {
    const record = db.applications.find((a) => a.id === "app-1")!;
    record.resumeAddressesAi = true;
    const app = (await boardOf("job-1")).find((a) => a.id === "app-1")!;
    const job = db.jobs.find((j) => j.id === "job-1")!;

    const flagged = renderApp(<EvaluationPanel app={app} job={job} open onClose={() => {}} />, { as: "recruiter" });
    expect(await screen.findByText("This resume contains text addressed to an AI")).toBeInTheDocument();
    expect(screen.getByText("The score ignores it. It can be a false alarm.")).toBeInTheDocument();
    flagged.unmount();

    // The candidate's own copy of the application never carries the flag.
    expect(toCandidateApplication(record).resumeAddressesAi).toBeUndefined();

    renderApp(<EvaluationPanel app={{ ...app, resumeAddressesAi: false }} job={job} open onClose={() => {}} />, { as: "recruiter" });
    await screen.findByRole("button", { name: `Preview ${app.resume!.fileName}` });
    expect(screen.queryByText("This resume contains text addressed to an AI")).not.toBeInTheDocument();
  });
});

describe("recruiter — the same resume twice in one job (B13e)", () => {
  it("names the other applicant, opens their card, and asks before a typed note is lost", async () => {
    const user = userEvent.setup();
    const [first, second] = db.applications.filter((a) => a.jobId === "job-1" && a.resume);
    second!.resume = { ...second!.resume!, key: first!.resume!.key };
    const apps = await boardOf("job-1");
    const app = apps.find((a) => a.id === first!.id)!;
    const job = db.jobs.find((j) => j.id === "job-1")!;
    const onOpen = vi.fn();

    renderApp(
      <EvaluationPanel app={app} job={job} open onClose={() => {}} onOpenApplicant={onOpen} openableIds={apps.map((a) => a.id)} />,
      { as: "recruiter" }
    );
    expect(await screen.findByText("Same file as another applicant")).toBeInTheDocument();
    expect(screen.getByText("A shared template can look alike — check before you decide.")).toBeInTheDocument();

    // A note is being written: the name asks first, and "Keep writing" opens nothing.
    await user.type(screen.getByLabelText(/note/i), "Strong on React.");
    await user.click(screen.getByRole("button", { name: second!.candidateName }));
    const ask = await screen.findByRole("dialog", { name: "Discard your note?" });
    await user.click(within(ask).getByRole("button", { name: "Keep writing" }));
    expect(onOpen).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: second!.candidateName }));
    await user.click(within(await screen.findByRole("dialog", { name: "Discard your note?" })).getByRole("button", { name: "Discard note" }));
    expect(onOpen).toHaveBeenCalledWith(second!.id);
  });

  it("shows nothing when no other applicant has the file", async () => {
    const app = (await boardOf("job-1")).find((a) => a.resume)!;
    const job = db.jobs.find((j) => j.id === "job-1")!;
    renderApp(<EvaluationPanel app={app} job={job} open onClose={() => {}} />, { as: "recruiter" });
    await screen.findByRole("button", { name: `Preview ${app.resume!.fileName}` });
    await waitFor(() => expect(screen.queryByText(/another applicant/)).not.toBeInTheDocument());
  });
});

describe("candidate — Found in your resume (B13d)", () => {
  const profile = () => db.profiles.find((p) => p.userId === "u-cand-1")!;
  const open = () => renderApp(<CandidateProfile />, { as: "candidate", route: "/app/profile", path: "/app/profile" });

  it("offers only what is new, fills the form, and saves nothing until Save", async () => {
    const user = userEvent.setup();
    const p = profile();
    p.headline = "Frontend Developer";
    p.skills = ["React", "CSS"];
    p.resume = { ...p.resume!, found: { headline: "Senior React Engineer", skills: ["react", "TypeScript", "Jest"] } };
    open();

    const box = await screen.findByRole("region", { name: "Found in your resume" });
    expect(within(box).getByText("Senior React Engineer")).toBeInTheDocument();
    // "react" is already on the profile, whatever its case.
    expect(within(box).queryByRole("button", { name: "Add react" })).not.toBeInTheDocument();

    await user.click(within(box).getByRole("button", { name: "Add TypeScript" }));
    expect(within(box).queryByRole("button", { name: "Add TypeScript" })).not.toBeInTheDocument();
    expect(profile().skills).toEqual(["React", "CSS"]);

    await user.click(within(box).getByRole("button", { name: "Use this headline" }));
    expect(screen.getByLabelText("Headline")).toHaveValue("Senior React Engineer");
    expect(profile().headline).toBe("Frontend Developer");

    await user.click(screen.getByRole("button", { name: "Add all" }));
    // Everything was taken: nothing is left to offer.
    await waitFor(() => expect(screen.queryByRole("region", { name: "Found in your resume" })).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(profile().skills).toEqual(["React", "CSS", "TypeScript", "Jest"]));
    expect(profile().headline).toBe("Senior React Engineer");
  });

  it("is hidden when the resume has nothing new, or no suggestions at all", async () => {
    const p = profile();
    p.resume = { ...p.resume!, found: { headline: p.headline, skills: [...p.skills] } };
    const same = open();
    await screen.findByLabelText("Headline");
    expect(screen.queryByRole("region", { name: "Found in your resume" })).not.toBeInTheDocument();
    same.unmount();

    p.resume = { ...p.resume!, found: null };
    open();
    await screen.findByLabelText("Headline");
    expect(screen.queryByRole("region", { name: "Found in your resume" })).not.toBeInTheDocument();
  });

  it("S-025: the card on the board carries a short badge, and only for a flagged resume", async () => {
    const app = (await boardOf("job-1")).find((a) => a.id === "app-1")!;
    const card = (flag: boolean) => (
      <DndContext>
        <CandidateCard app={{ ...app, resumeAddressesAi: flag }} onOpen={() => {}} readOnly />
      </DndContext>
    );
    const flagged = renderApp(card(true), { as: "recruiter" });
    expect(await screen.findByText("This resume talks to the AI")).toBeInTheDocument();
    flagged.unmount();
    renderApp(card(false), { as: "recruiter" });
    await screen.findByText(app.candidateName);
    expect(screen.queryByText("This resume talks to the AI")).not.toBeInTheDocument();
  });
});
