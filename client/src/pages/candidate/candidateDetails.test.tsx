// B19, D4 (audit GA-004): the candidate signup's six details are kept — the
// wizard sends them, the candidate edits them on the profile, and the
// recruiter sees them in the candidate panel.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CandidateProfile from "./CandidateProfile";
import { EvaluationPanel } from "../../features/kanban/EvaluationPanel";
import { wizardDetails } from "../../features/auth/signup/signupHelpers";
import { renderApp } from "../../test/render";
import { db } from "../../test/fake-server/store";
import { getApplications } from "../../test/hiring";
import { installImageShims, uninstallImageShims } from "../../test/imageShims";

// The photo picker opens a crop step (BUG-002) backed by react-easy-crop and
// canvas compression — jsdom needs the opt-in image shims to run it for real.
beforeEach(() => installImageShims());
afterEach(() => uninstallImageShims());

/** A PNG header that says 100 × 100, so the photo check (BUG-007/008) lets it through. */
function pngBytes(size: number) {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 100, 0, 0, 0, 100]);
  return bytes;
}

describe("the signup wizard's details", () => {
  it("are sent as the API takes them: choices by value, the salary as a number, blanks as nothing", () => {
    expect(
      wizardDetails({ fatherName: " Rakesh Shah ", experienceLabel: "3–5 years", preferredLocation: "Pune", expectedSalary: "600000", workPreferenceLabel: "Onsite" })
    ).toEqual({ fatherName: "Rakesh Shah", experienceLevel: "3-5", preferredLocation: "Pune", expectedSalary: 600000, workPreference: "onsite" });
    expect(wizardDetails({ fatherName: "", experienceLabel: "Fresher", expectedSalary: "", workPreferenceLabel: "Remote" })).toEqual({
      fatherName: null,
      experienceLevel: "fresher",
      preferredLocation: null,
      expectedSalary: null,
      workPreference: "remote",
    });
  });
});

describe("candidate — More about you", () => {
  const profile = () => db.profiles.find((p) => p.userId === "u-cand-1")!;
  const open = () => renderApp(<CandidateProfile />, { as: "candidate", route: "/app/profile", path: "/app/profile" });

  it("shows what was given and saves a change; the salary field takes digits only", async () => {
    const user = userEvent.setup();
    Object.assign(profile(), { fatherName: "Mahesh Patel", expectedSalary: 500000, workPreference: "hybrid" });
    open();

    expect(await screen.findByLabelText("Father's name")).toHaveValue("Mahesh Patel");
    const salary = screen.getByLabelText("Expected salary (₹ per year)");
    expect(salary).toHaveValue("500000");

    await user.clear(salary);
    await user.type(salary, "7a5e0-00+0");
    expect(salary).toHaveValue("750000");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(profile().expectedSalary).toBe(750000));
    expect(profile()).toMatchObject({ fatherName: "Mahesh Patel", workPreference: "hybrid" });
  });

  it("a photo is uploaded, saved at once, and can be removed", async () => {
    const user = userEvent.setup();
    profile().photoKey = null;
    const { container } = open();
    await screen.findByRole("button", { name: "Upload photo" });

    const input = container.querySelector<HTMLInputElement>("#profile-photo")!;
    await user.upload(input, new File([pngBytes(2048)], "me.png", { type: "image/png" }));
    // Picking a photo opens the crop step (BUG-002) before it uploads.
    await user.click(await screen.findByRole("button", { name: "Use this crop" }));
    await waitFor(() => expect(profile().photoKey).toMatch(/^photos\/u-cand-1\//));
    expect(await screen.findByRole("button", { name: "Replace photo" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(profile().photoKey).toBeNull());
  });

  it("a file that isn't a picture is refused before anything is uploaded", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { container } = open();
    await screen.findByRole("button", { name: "Upload photo" });
    await user.upload(container.querySelector<HTMLInputElement>("#profile-photo")!, new File(["%PDF"], "cv.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Use a PNG, JPG or WebP image.")).toBeInTheDocument();
    expect(profile().photoKey ?? null).toBeNull();
  });
});

describe("recruiter — the candidate panel", () => {
  it("lists the details the candidate gave, and nothing for the ones they didn't", async () => {
    const app = (await getApplications("job-1")).find((a) => a.id === "app-1")!;
    const job = db.jobs.find((j) => j.id === "job-1")!;
    const candidate = db.profiles.find((p) => p.userId === app.candidateId);
    const details = { fatherName: "Gopal Rao", experienceLevel: "3-5" as const, expectedSalary: 900000, workPreference: "onsite" as const, preferredLocation: null };
    if (candidate) Object.assign(candidate, details);
    else db.profiles.push({ userId: app.candidateId, headline: "", location: "", phone: "", skills: [], resume: null, ...details });

    renderApp(<EvaluationPanel app={app} job={job} open onClose={() => {}} />, { as: "recruiter" });
    expect(await screen.findByText("Gopal Rao")).toBeInTheDocument();
    expect(screen.getByText("3–5 years")).toBeInTheDocument();
    expect(screen.getByText("₹9,00,000 a year")).toBeInTheDocument();
    expect(screen.getByText("Onsite")).toBeInTheDocument();
    expect(screen.queryByText("Preferred location")).not.toBeInTheDocument();
  });
});
