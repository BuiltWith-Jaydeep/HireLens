// B6 — the upload flows on screen: the candidate profile (upload, warning,
// refusal, preview / download, badge), the apply modal's warning, and the
// recruiter's resume actions. Through MSW → the fake server.
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CandidateProfile from "../../pages/candidate/CandidateProfile";
import { ApplyModal } from "../apply/ApplyModal";
import { EvaluationPanel } from "../kanban/EvaluationPanel";
import { renderApp } from "../../test/render";
import { db } from "../../test/fake-server/store";
import { getApplications } from "../../test/hiring";

// Starts with the real "%PDF-" signature, which the profile page now checks before it asks anything (S-005).
const pdf = (name: string, size: number, type = "application/pdf") => {
  const bytes = new Uint8Array(size);
  bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
  return new File([bytes], name, { type });
};

afterEach(() => vi.restoreAllMocks());

/** Priya already has a resume, so a new one asks "Replace your resume?" first. */
async function confirmReplace(user: ReturnType<typeof userEvent.setup>) {
  const ask = await screen.findByRole("dialog", { name: "Replace your resume?" });
  await user.click(within(ask).getByRole("button", { name: "Replace resume" }));
}

async function openProfile() {
  renderApp(<CandidateProfile />, { as: "candidate", route: "/app/profile", path: "/app/profile" });
  await screen.findByText("priya-resume.pdf");
  // The resume's picker (the profile also has the photo's since B19).
  return document.querySelector<HTMLInputElement>('input[type="file"]:not(#profile-photo)')!;
}

describe("candidate profile — resume", () => {
  it("the resume on file can be previewed and downloaded", async () => {
    const user = userEvent.setup();
    await openProfile();
    const tab = { location: { replace: vi.fn() }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    await user.click(screen.getByRole("button", { name: "Preview priya-resume.pdf" }));
    await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(expect.stringContaining("resumes/u-cand-1/profile.pdf")));

    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await user.click(screen.getByRole("button", { name: "Download priya-resume.pdf" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  });

  it("a wrong type is refused inline before anything is sent", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const input = await openProfile();
    await user.upload(input, pdf("cv.docx", 2000, "application/msword"));
    expect(await screen.findByRole("alert")).toHaveTextContent("That file isn't a PDF.");
  });

  it("a doubtful file asks first; 'Upload anyway' stores it with its badge and no score", async () => {
    const user = userEvent.setup();
    const input = await openProfile();
    await user.upload(input, pdf("scan.pdf", 1200));
    await confirmReplace(user);
    const dialog = await screen.findByRole("dialog", { name: "Upload this file anyway?" });
    expect(within(dialog).getByText(/can't read the text in this PDF/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Upload anyway" }));

    expect(await screen.findByText("scan.pdf")).toBeInTheDocument();
    expect(screen.getByText("Scanned — text unreadable")).toBeInTheDocument();
    // Unscored for now: the AI reads a scan when it has room (B13), and the candidate can ask.
    expect(screen.getByText(/hasn't been analyzed yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Analyze resume" })).toBeInTheDocument();
    expect(db.profiles.find((p) => p.userId === "u-cand-1")?.resume?.warning).toBe("scanned");
  });

  it("'Choose another file' at the warning keeps the current resume", async () => {
    const user = userEvent.setup();
    const input = await openProfile();
    await user.upload(input, pdf("scan.pdf", 1200));
    await confirmReplace(user);
    const dialog = await screen.findByRole("dialog", { name: "Upload this file anyway?" });
    await user.click(within(dialog).getByRole("button", { name: "Choose another file" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("priya-resume.pdf")).toBeInTheDocument();
    expect(db.profiles.find((p) => p.userId === "u-cand-1")?.resume?.fileName).toBe("priya-resume.pdf");
  });

  it("a file the server refuses shows why, inline, and nothing changes", async () => {
    const user = userEvent.setup();
    const input = await openProfile();
    await user.upload(input, pdf("refuse-me.pdf", 4000));
    await confirmReplace(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("This PDF is damaged and can't be opened. Export your resume again");
    expect(db.profiles.find((p) => p.userId === "u-cand-1")?.resume?.fileName).toBe("priya-resume.pdf");
  });

  it("a good file replaces the resume and is scored", async () => {
    const user = userEvent.setup();
    const input = await openProfile();
    await user.upload(input, pdf("priya-2026.pdf", 300_000));
    await confirmReplace(user);
    expect(await screen.findByText("priya-2026.pdf")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("AI resume score")).toBeInTheDocument());
    expect(screen.queryByText("Scanned — text unreadable")).not.toBeInTheDocument();
  });
});

describe("apply modal", () => {
  it("applies with the resume on the profile by default — nothing is uploaded", async () => {
    const user = userEvent.setup();
    const job = db.jobs.find((j) => j.id === "job-3")!;
    renderApp(<ApplyModal job={job} open onClose={() => {}} />, { as: "candidate" });
    expect(await screen.findByRole("radio", { name: /Use the resume on my profile/ })).toBeChecked();
    expect(screen.getByText(/priya-resume\.pdf/)).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByText("Application submitted")).toBeInTheDocument();
    const sent = db.applications.find((a) => a.jobId === "job-3" && a.candidateId === "u-cand-1")!;
    expect(sent.resume?.fileName).toBe("priya-resume.pdf");
  });

  it("a different resume is used for this application only — the profile keeps its own", async () => {
    const user = userEvent.setup();
    const job = db.jobs.find((j) => j.id === "job-3")!;
    renderApp(<ApplyModal job={job} open onClose={() => {}} />, { as: "candidate" });
    await user.click(await screen.findByRole("radio", { name: /Upload a different resume/ }));
    // Nothing chosen yet: the form says what is missing.
    expect(screen.getByText("Attach your resume to continue.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit application" })).toBeDisabled();
    await user.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, pdf("tailored.pdf", 200_000));
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByText("Application submitted")).toBeInTheDocument();
    const sent = db.applications.find((a) => a.jobId === "job-3" && a.candidateId === "u-cand-1")!;
    expect(sent.resume?.fileName).toBe("tailored.pdf");
    expect(db.profiles.find((p) => p.userId === "u-cand-1")?.resume?.fileName).toBe("priya-resume.pdf");
  });

  it("a candidate with no resume on file uploads one, and it is saved to the profile", async () => {
    const user = userEvent.setup();
    db.profiles.find((p) => p.userId === "u-cand-1")!.resume = null;
    const job = db.jobs.find((j) => j.id === "job-3")!;
    renderApp(<ApplyModal job={job} open onClose={() => {}} />, { as: "candidate" });
    expect(await screen.findByText(/also be saved to your profile/)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await user.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, pdf("first-cv.pdf", 200_000));
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByText("Application submitted")).toBeInTheDocument();
    expect(db.profiles.find((p) => p.userId === "u-cand-1")?.resume?.fileName).toBe("first-cv.pdf");
  });

  it("cancelling the warning returns to the form without applying", async () => {
    const user = userEvent.setup();
    const job = db.jobs.find((j) => j.id === "job-3")!;
    const before = db.applications.length;
    renderApp(<ApplyModal job={job} open onClose={() => {}} />, { as: "candidate" });
    await user.click(await screen.findByRole("radio", { name: /Upload a different resume/ }));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, pdf("scan.pdf", 1200));
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    const dialog = await screen.findByRole("dialog", { name: "Upload this file anyway?" });
    await user.click(within(dialog).getByRole("button", { name: "Choose another file" }));
    expect(await screen.findByText("Attach your resume to continue.")).toBeInTheDocument();
    expect(db.applications.length).toBe(before);
  });
});

describe("recruiter — evaluation panel", () => {
  it("shows Preview and Download for the applicant's resume, and its warning badge", async () => {
    const listed = (await getApplications("job-1", { id: "u-rec-1" })).find((a) => a.id === "app-1")!;
    const app = { ...listed, resume: { ...listed.resume!, warning: "not-resume" as const } };
    const job = db.jobs.find((j) => j.id === app.jobId)!;
    renderApp(<EvaluationPanel app={app} job={job} open onClose={() => {}} readOnly />, { as: "recruiter" });
    expect(await screen.findByRole("button", { name: `Preview ${app.resume.fileName}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Download ${app.resume.fileName}` })).toBeInTheDocument();
    expect(screen.getByText("May not be a resume")).toBeInTheDocument();
    expect(screen.queryByText(/backend feature/)).not.toBeInTheDocument();
  });
});
