// B8 — the company profile on the server: the logo is a checked upload that
// "Save profile" attaches (a key, never a data URL), and the rules that came
// with the switch. Through MSW → the fake server.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CompanyProfile from "./CompanyProfile";
import * as api from "../../lib/api";
import { db } from "../../test/fake-server/store";
import { setFakeSession } from "../../test/fake-server/session";
import { DEMO_USERS, latestCode, outbox, refusal } from "../../test/fixtures";
import { renderApp } from "../../test/render";
import { withActor } from "../../test/withActor";
import { installImageShims, uninstallImageShims } from "../../test/imageShims";

// The logo picker opens a crop step (BUG-002) backed by react-easy-crop and
// canvas compression — jsdom needs the opt-in image shims to run it for real.
beforeEach(() => installImageShims());
afterEach(() => uninstallImageShims());

const NEHA = "u-admin-1";
const RITU = "u-admin-2";
const SUPER = "u-super-1";
const updateCompanyProfile = withActor(api.updateCompanyProfile);
const setCompanyStatus = withActor(api.setCompanyStatus);
const getAuditLog = withActor(api.getAuditLog);

// A real PNG header (200 × 200) so the picture check (BUG-007/008) lets it through.
const png = (name = "logo.png") => {
  const bytes = new Uint8Array(4000);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 200, 0, 0, 0, 200]);
  return new File([bytes], name, { type: "image/png" });
};
const company = (id: string) => db.companies.find((c) => c.id === id)!;

const profile = {
  size: "11-50" as const,
  industryId: "retail-fashion",
  industryOther: null,
  hqCity: "Pune",
  foundedYear: 2022,
  about: "Threadline is a Pune clothing label making everyday wear with local karigars, in two stores and online.",
};

async function openPage() {
  renderApp(<CompanyProfile />, { as: "admin", route: "/admin/company", path: "/admin/company" });
  await screen.findByText("Verified details");
  return document.querySelector<HTMLInputElement>("#company-logo")!;
}

/** Picking a logo/photo opens the crop step (BUG-002) before it uploads. */
async function pickAndCrop(user: ReturnType<typeof userEvent.setup>, input: HTMLInputElement, file: File) {
  await user.upload(input, file);
  await user.click(await screen.findByRole("button", { name: "Use this crop" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Use this crop" })).not.toBeInTheDocument());
}

describe("company profile page — logo", () => {
  it("a picked logo is uploaded, and Save profile attaches it to the company", async () => {
    const user = userEvent.setup();
    const input = await openPage();
    expect(screen.getByRole("button", { name: "Save profile" })).toBeDisabled();

    await pickAndCrop(user, input, png());
    await screen.findByRole("button", { name: "Replace logo" });
    // Picking a logo alone is a change worth saving.
    const save = screen.getByRole("button", { name: "Save profile" });
    await waitFor(() => expect(save).toBeEnabled());
    expect(company("co-1").logoUrl).toBeNull();

    await user.click(save);
    await waitFor(() => expect(company("co-1").logoUrl).toMatch(/^\/api\/files\/logos\/co-1\//));
  });

  it("Reset forgets a picked logo; Remove logo then Save clears the stored one", async () => {
    company("co-1").logoUrl = "/api/files/logos/co-1/old.webp";
    const user = userEvent.setup();
    const input = await openPage();

    await pickAndCrop(user, input, png());
    await waitFor(() => expect(screen.getByRole("button", { name: "Save profile" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByRole("button", { name: "Save profile" })).toBeDisabled();
    expect(company("co-1").logoUrl).toBe("/api/files/logos/co-1/old.webp");

    await user.click(screen.getByRole("button", { name: "Remove logo" }));
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(company("co-1").logoUrl).toBeNull());
  });

  it("a file that isn't an image is refused inline and nothing is uploaded", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const input = await openPage();
    await user.upload(input, new File([new Uint8Array(100)], "logo.svg", { type: "image/svg+xml" }));
    expect(await screen.findByText("Use a PNG, JPG or WebP image.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save profile" })).toBeDisabled();
  });
});

describe("company profile — rules that came with the server switch", () => {
  it("saving without a logoKey keeps the logo; an upload made by someone else can't be attached", async () => {
    company("co-2").logoUrl = "/api/files/logos/co-2/kept.webp";
    expect((await updateCompanyProfile(RITU, profile)).logoUrl).toBe("/api/files/logos/co-2/kept.webp");

    // Neha uploads a logo; Ritu tries to attach Neha's upload to her own company.
    setFakeSession(DEMO_USERS.admin);
    const uploaded = await api.uploadLogo(png(), () => {});
    if (uploaded.status !== "ok") throw new Error("the upload was not accepted");
    const err = await refusal(updateCompanyProfile(RITU, { ...profile, logoKey: uploaded.file.key }));
    expect(err.status).toBe(404);
    expect(company("co-2").logoUrl).toBe("/api/files/logos/co-2/kept.webp");

    // Its owner can — once.
    expect((await updateCompanyProfile(NEHA, { ...profile, industryId: "it-software", logoKey: uploaded.file.key })).logoUrl).toMatch(/logos\/co-1\//);
    expect((await refusal(updateCompanyProfile(NEHA, { ...profile, industryId: "it-software", logoKey: uploaded.file.key }))).status).toBe(404);
  });

  it("disabling a company closes its waiting recruiter requests and tells each applicant", async () => {
    await api.requestRecruiterAccess({
      fullName: "Pooja Kulkarni",
      email: "pooja@threadline.in",
      mobile: "9876512345",
      password: "Pooja#2026",
      designation: "HR",
      company: { name: "Threadline", website: "https://threadline.in/careers", linkedInUrl: "https://www.linkedin.com/in/pooja-k", industryId: "retail-fashion", size: "11-50", hqCity: "Pune", about: "" },
    });
    await api.verifyEmail("pooja@threadline.in", await latestCode("pooja@threadline.in"), "Pooja#2026");

    await setCompanyStatus(SUPER, "co-2", "disabled", "Candidates reported fee requests.");
    const mail = outbox().find((m) => m.to === "pooja@threadline.in" && m.kind === "request-expired");
    expect(mail?.text).toContain("so your request to join it was closed");
    expect(db.users.find((u) => u.email === "pooja@threadline.in")?.deletedAt).toBeTruthy();
    expect((await refusal(setCompanyStatus(SUPER, "co-nope", "active"))).status).toBe(404);
  });

  it("a candidate's email verification leaves no audit row", async () => {
    await api.registerCandidate({
      firstName: "Neel",
      surname: "Shah",
      email: "neel@example.org",
      mobile: "9876543210",
      password: "Neel#2026",
      location: "Surat",
      skills: ["React"],
    });
    await api.verifyEmail("neel@example.org", await latestCode("neel@example.org"), "Neel#2026");
    const rows = await getAuditLog(SUPER);
    expect(rows.some((r) => r.summary.includes("neel@example.org"))).toBe(false);
  });
});
