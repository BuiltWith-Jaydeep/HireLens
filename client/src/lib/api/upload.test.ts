// B6 — the upload adapter against the fake server (MSW): validation before any
// request, presign → PUT to storage → confirm, warnings, refusals, and links
// to stored files. The real checks are tested on the server.
import { afterEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw/server";
import { API } from "../../test/fake-server/api";
import { setFakeSession } from "../../test/fake-server/session";
import { DEMO_USERS, refusal } from "../../test/fixtures";
import {
  acceptUpload,
  discardUpload,
  getFileUrl,
  openStoredFile,
  updateResume,
  uploadFile,
  uploadLogo,
  uploadResume,
  validateLogo,
  validateResume,
} from "./index";

const pdf = (name: string, size: number, type = "application/pdf") => new File([new Uint8Array(size)], name, { type });

afterEach(() => vi.restoreAllMocks());

describe("validation before upload (same rules as the server's presign)", () => {
  it("resumes: PDF only, 1 byte to 5 MB", () => {
    expect(validateResume(pdf("cv.pdf", 1000))).toEqual({ ok: true });
    expect(validateResume(pdf("CV.PDF", 1000, ""))).toEqual({ ok: true });
    expect(validateResume(pdf("cv.docx", 1000, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).error).toBe(
      "That file isn't a PDF. Please upload your resume as a PDF file."
    );
    expect(validateResume(pdf("cv.pdf", 5 * 1024 * 1024)).ok).toBe(true);
    expect(validateResume(pdf("cv.pdf", 5 * 1024 * 1024 + 1)).error).toBe("That file is 5.0 MB — please upload a PDF under 5 MB.");
    expect(validateResume(pdf("cv.pdf", 0)).error).toBe("That file appears to be empty. Please choose another PDF.");
  });

  it("logos: PNG, JPG or WebP up to 1 MB — never SVG", () => {
    expect(validateLogo(pdf("l.png", 100, "image/png")).ok).toBe(true);
    expect(validateLogo(pdf("l.webp", 100, "image/webp")).ok).toBe(true);
    expect(validateLogo(pdf("l.svg", 100, "image/svg+xml")).error).toBe("Use a PNG, JPG or WebP image.");
    expect(validateLogo(pdf("l.gif", 100, "image/gif")).error).toBe("Use a PNG, JPG or WebP image.");
    expect(validateLogo(pdf("l.png", 1024 * 1024 + 1, "image/png")).error).toBe("Keep the logo under 1 MB.");
  });

  it("a file that fails validation never reaches the network", async () => {
    const calls = vi.fn();
    server.use(http.post(`${API}/uploads/presign`, () => {
      calls();
      return HttpResponse.json({});
    }));
    expect((await refusal(uploadResume(pdf("cv.docx", 10, "application/msword"), () => {}))).status).toBe(400);
    expect(calls).not.toHaveBeenCalled();
  });
});

describe("uploadFile — presign, PUT to storage, confirm", () => {
  it("normal: a good resume comes back checked, with progress up to 100", async () => {
    setFakeSession(DEMO_USERS.candidate);
    const progress: number[] = [];
    const outcome = await uploadResume(pdf("Priya CV.pdf", 250_000), (p) => progress.push(p));
    expect(outcome).toEqual({
      status: "ok",
      file: { key: expect.stringMatching(/^tmp\//), fileName: "Priya CV.pdf", sizeBytes: 250_000, warning: null },
    });
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(100);
  });

  it("the PUT goes to the presigned URL with the presigned headers, not to the API", async () => {
    setFakeSession(DEMO_USERS.candidate);
    const seen: { url: string; type: string | null }[] = [];
    server.use(
      http.put("http://storage.test/put/*", ({ request }) => {
        seen.push({ url: request.url, type: request.headers.get("content-type") });
        return new HttpResponse(null, { status: 200, headers: { "Access-Control-Allow-Origin": "*" } });
      })
    );
    await uploadResume(pdf("cv.pdf", 4000), () => {});
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url.startsWith("http://storage.test/put/tmp/")).toBe(true);
    expect(seen[0]!.type).toBe("application/pdf");
  });

  it("works for a guest (signup), e.g. a logo", async () => {
    setFakeSession(null);
    const outcome = await uploadLogo(pdf("logo.png", 2000, "image/png"), () => {});
    expect(outcome.status).toBe("ok");
  });

  it("warning: a doubtful file is held — accept keeps it, discard drops it", async () => {
    setFakeSession(DEMO_USERS.candidate);
    const first = await uploadResume(pdf("scan.pdf", 1200), () => {});
    expect(first).toMatchObject({ status: "warning", warning: "scanned", message: expect.stringMatching(/can't read the text/) });
    if (first.status !== "warning") throw new Error("expected a warning");
    const kept = await acceptUpload(first.key);
    expect(kept).toMatchObject({ key: first.key, warning: "scanned" });

    const second = await uploadResume(pdf("scan2.pdf", 1200), () => {});
    if (second.status !== "warning") throw new Error("expected a warning");
    await discardUpload(second.key);
    expect((await refusal(acceptUpload(second.key))).status).toBe(404);
  });

  it("refused by the server: the ApiError carries what is wrong and what to do", async () => {
    setFakeSession(DEMO_USERS.candidate);
    const err = await refusal(uploadResume(pdf("refuse-me.pdf", 4000), () => {}));
    expect([err.status, err.message, err.action]).toEqual([422, "This PDF is damaged and can't be opened.", "Export your resume again and upload the new file."]);
  });

  it("storage refusing the PUT, or no network, is a clear error — never a silent failure", async () => {
    setFakeSession(DEMO_USERS.candidate);
    server.use(http.put("http://storage.test/put/*", () => new HttpResponse(null, { status: 403, headers: { "Access-Control-Allow-Origin": "*" } })));
    expect((await refusal(uploadFile("resume", pdf("cv.pdf", 4000), () => {}))).message).toBe("The upload was refused by storage.");
    server.use(http.put("http://storage.test/put/*", () => HttpResponse.error()));
    expect((await refusal(uploadFile("resume", pdf("cv.pdf", 4000), () => {}))).message).toMatch(/Can't reach the server/);
  });

  it("a server-side size refusal at presign surfaces its message", async () => {
    setFakeSession(DEMO_USERS.candidate);
    server.use(http.post(`${API}/uploads/presign`, () => HttpResponse.json({ error: { message: "Too many uploads in a short time.", action: "Wait a few minutes and try again." } }, { status: 429 })));
    const err = await refusal(uploadResume(pdf("cv.pdf", 4000), () => {}));
    expect([err.status, err.message]).toEqual([429, "Too many uploads in a short time."]);
  });
});

describe("stored files — preview and download", () => {
  it("the owner gets a link; another candidate is refused; a missing file says so", async () => {
    setFakeSession(DEMO_USERS.candidate);
    expect(await getFileUrl("resumes/u-cand-1/profile.pdf")).toContain("disposition=inline");
    expect(await getFileUrl("resumes/u-cand-1/profile.pdf", { download: true })).toContain("disposition=attachment");
    setFakeSession(DEMO_USERS.recruiter); // Amit owns job-1, which Priya applied to
    expect(await getFileUrl("resumes/u-cand-1/app-1.pdf")).toContain("/get/resumes/u-cand-1/app-1.pdf");
    setFakeSession({ ...DEMO_USERS.candidate, id: "u-cand-2" });
    expect((await refusal(getFileUrl("resumes/u-cand-1/profile.pdf"))).status).toBe(403);
    expect((await refusal(getFileUrl("resumes/nobody/x.pdf"))).message).toBe("This file is no longer available.");
  });

  it("preview opens a tab in the click and points it at the link; download uses a link, no tab", async () => {
    setFakeSession(DEMO_USERS.candidate);
    const tab = { location: { replace: vi.fn() }, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    await openStoredFile("resumes/u-cand-1/profile.pdf");
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(tab.location.replace).toHaveBeenCalledWith(expect.stringContaining("disposition=inline"));

    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    open.mockClear();
    await openStoredFile("resumes/u-cand-1/profile.pdf", { download: true });
    expect(open).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("a refused preview closes the empty tab again", async () => {
    setFakeSession({ ...DEMO_USERS.candidate, id: "u-cand-2" });
    const tab = { location: { replace: vi.fn() }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    await refusal(openStoredFile("resumes/u-cand-1/profile.pdf"));
    expect(tab.close).toHaveBeenCalled();
    expect(tab.location.replace).not.toHaveBeenCalled();
  });
});

describe("updateResume needs a checked upload", () => {
  it("an unchecked or foreign key is refused; a checked one is stored and scored", async () => {
    setFakeSession(DEMO_USERS.candidate);
    expect((await refusal(updateResume("u-cand-1", { key: "tmp/nothing", fileName: "x.pdf", sizeBytes: 1 }))).status).toBe(404);
    const done = await uploadResume(pdf("new.pdf", 300_000), () => {});
    if (done.status !== "ok") throw new Error("expected ok");
    const saved = await updateResume("u-cand-1", done.file);
    expect(saved).toMatchObject({ fileName: "new.pdf", warning: null });
    expect(saved.generalScore).toBeTypeOf("number");
    expect((await refusal(updateResume("u-cand-1", done.file))).status).toBe(404); // single use
  });
});
