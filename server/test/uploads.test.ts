// B6 — uploads, the candidate's profile and resume, and file access:
//   POST /api/uploads/{presign,confirm,discard}
//   GET|PATCH /api/me/profile · PUT /api/me/resume · POST /api/me/resume/score
//   GET /api/files/{resumes,logos}/…
// The bucket is the in-memory fake (helpers/fakeStorage.ts); the real one is
// exercised by storage.b2.test.ts. `fake.browserPut` stands for the browser's
// PUT to the presigned URL.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { clearRateLimits, cookieOf, expectNoSecrets, loginAs, mkLoginUser, postLogin, TEST_PASSWORD } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { FAKE_GENERAL, aiCalls, useFakeAi } from "./helpers/ai.js";
import { TEST_GATE_PASSPHRASE } from "./helpers/env.js";
import { mkApplication, mkJob, past } from "./helpers/factory.js";
import { FAKE_HOST, mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
let fake: FakeStorage;

const GOOD = "A01_standard_one_page.pdf";
const pdf = (file = GOOD) => mustFixture("resume", file);

interface Session {
  id: string;
  cookie: string;
}

/** A fresh, signed-in candidate. */
async function candidate(): Promise<Session> {
  const user = await mkLoginUser();
  const res = await postLogin(app, user.email, TEST_PASSWORD);
  return { id: user.id, cookie: cookieOf(res) };
}

const as = (cookie: string | null, req: request.Test) => (cookie ? req.set("Cookie", cookie) : req);

function presign(cookie: string | null, body: Record<string, unknown>) {
  return as(cookie, request(app).post("/api/uploads/presign")).send(body);
}
function confirm(cookie: string | null, key: string, acceptWarning?: boolean) {
  return as(cookie, request(app).post("/api/uploads/confirm")).send({ key, acceptWarning });
}

/** Presign + the browser's PUT. Returns the tmp key. */
async function sendFile(cookie: string | null, bytes: Uint8Array, fileName = "cv.pdf", kind = "resume", contentType = "application/pdf") {
  const res = await presign(cookie, { kind, fileName, contentType, size: bytes.length });
  if (res.status !== 200) throw new Error(`presign failed: ${res.status} ${JSON.stringify(res.body)}`);
  fake.browserPut(res.body.key, bytes, contentType);
  return res.body.key as string;
}

/** Presign + PUT + confirm (accepting a warning). Returns the confirm answer. */
async function upload(cookie: string | null, bytes: Uint8Array, fileName = "cv.pdf") {
  const key = await sendFile(cookie, bytes, fileName);
  const res = await confirm(cookie, key, true);
  if (res.status !== 200) throw new Error(`confirm failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { key: string; sizeBytes: number; warning: string | null; fileName: string };
}

async function setResume(who: Session, bytes: Uint8Array, fileName = "cv.pdf") {
  const done = await upload(who.cookie, bytes, fileName);
  return request(app).put("/api/me/resume").set("Cookie", who.cookie).send({ key: done.key });
}

beforeAll(async () => {
  await resetAndSeed();
}, T);

beforeEach(async () => {
  fake = useFakeStorage();
  useFakeAi();
  await clearRateLimits();
});

// ================================================================ presign ===
describe("POST /api/uploads/presign", () => {
  test("normal: a signed-in candidate gets a tmp key, an upload URL and an Upload row", async () => {
    const me = await candidate();
    const res = await presign(me.cookie, { kind: "resume", fileName: "My CV.pdf", contentType: "application/pdf", size: 4321 });
    expect(res.status).toBe(200);
    expect(res.body.key).toMatch(/^tmp\/[a-z0-9]{32}$/);
    expect(res.body.uploadUrl).toBe(`${FAKE_HOST}/put/${res.body.key}?size=4321`);
    expect(res.body.headers).toEqual({ "Content-Type": "application/pdf" });
    const row = await prisma.upload.findUniqueOrThrow({ where: { key: res.body.key } });
    expect([row.ownerId, row.kind, row.sizeBytes, row.fileName, row.confirmedAt, row.claimedAt]).toEqual([me.id, "resume", 4321, "My CV.pdf", null, null]);
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000);
  }, T);

  test("normal: a guest (signup) may presign too — the row has no owner", async () => {
    const res = await presign(null, { kind: "logo", fileName: "logo.PNG", contentType: "", size: 2000 });
    expect(res.status).toBe(200);
    const row = await prisma.upload.findUniqueOrThrow({ where: { key: res.body.key } });
    expect([row.ownerId, row.kind, row.contentType]).toEqual([null, "logo", "image/png"]); // type from the extension
  }, T);

  test("edge: oversize, empty and wrong type → 400 with the UI's message; nothing is created", async () => {
    const before = await prisma.upload.count();
    const cases: [Record<string, unknown>, string][] = [
      [{ kind: "resume", fileName: "cv.pdf", contentType: "application/pdf", size: 6 * 1024 * 1024 }, "That file is 6.0 MB — please upload a PDF under 5 MB."],
      [{ kind: "resume", fileName: "cv.pdf", contentType: "application/pdf", size: 5 * 1024 * 1024 + 1 }, "That file is 5.0 MB — please upload a PDF under 5 MB."],
      [{ kind: "resume", fileName: "cv.pdf", contentType: "application/pdf", size: 0 }, "That file appears to be empty. Please choose another PDF."],
      [{ kind: "resume", fileName: "cv.docx", contentType: "application/msword", size: 100 }, "That file isn't a PDF. Please upload your resume as a PDF file."],
      [{ kind: "logo", fileName: "logo.svg", contentType: "image/svg+xml", size: 100 }, "Use a PNG, JPG or WebP image."],
      [{ kind: "logo", fileName: "logo.png", contentType: "image/png", size: 1024 * 1024 + 1 }, "Keep the logo under 1 MB."],
    ];
    for (const [body, message] of cases) {
      const res = await presign(null, body);
      expect([res.status, res.body.error?.message], JSON.stringify(body)).toEqual([400, message]);
    }
    expect((await presign(null, { kind: "resume", fileName: "cv.pdf", contentType: "application/pdf", size: 5 * 1024 * 1024 })).status).toBe(200); // exactly 5 MB
    for (const bad of [{}, { kind: "video", fileName: "a.pdf", contentType: "application/pdf", size: 1 }, { kind: "resume", fileName: "a.pdf", contentType: "application/pdf", size: "12" }, { kind: "resume", fileName: "a.pdf", contentType: "application/pdf", size: 1.5 }]) {
      expect((await presign(null, bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(await prisma.upload.count()).toBe(before + 1);
  }, T);

  test("edge: a hostile file name is stored clean; a key can't be chosen by the caller", async () => {
    const res = await presign(null, { kind: "resume", fileName: "..\\..\\evil\u0000<script>.pdf", contentType: "application/pdf", size: 10, key: "resumes/u-cand-1/profile.pdf" });
    expect(res.status).toBe(200);
    expect(res.body.key.startsWith("tmp/")).toBe(true);
    expect((await prisma.upload.findUniqueOrThrow({ where: { key: res.body.key } })).fileName).toBe("evil<script>.pdf");
    // A resume is served as a PDF, so its stored name ends in .pdf whatever the browser called it.
    const bare = await presign(null, { kind: "resume", fileName: "My CV", contentType: "application/pdf", size: 10 });
    expect((await prisma.upload.findUniqueOrThrow({ where: { key: bare.body.key } })).fileName).toBe("My CV.pdf");
  }, T);

  test("edge: guests are rate-limited per address — the 21st presign in 15 minutes is refused", async () => {
    const body = { kind: "resume", fileName: "cv.pdf", contentType: "application/pdf", size: 10 };
    for (let i = 0; i < 20; i++) expect((await presign(null, body)).status).toBe(200);
    const res = await presign(null, body);
    expect(res.status).toBe(429);
    expect(res.body.error.message).toBe("Too many uploads in a short time.");
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    // A signed-in user has their own, larger allowance.
    const me = await candidate();
    expect((await presign(me.cookie, body)).status).toBe(200);
  }, T);
});

// ================================================================ confirm ===
describe("POST /api/uploads/confirm", () => {
  test("normal: a good resume is checked, compressed in place and marked confirmed", async () => {
    const me = await candidate();
    const original = pdf();
    const key = await sendFile(me.cookie, original, "Priya.pdf");
    const res = await confirm(me.cookie, key);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", key, fileName: "Priya.pdf", sizeBytes: expect.any(Number), warning: null });
    expect(res.body.sizeBytes).toBeLessThan(original.length);
    expect(fake.objects.get(key)?.bytes.length).toBe(res.body.sizeBytes); // the stored copy IS the compressed one
    const row = await prisma.upload.findUniqueOrThrow({ where: { key } });
    expect(row.confirmedAt).not.toBeNull();
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row.sizeBytes).toBe(res.body.sizeBytes);
    // Confirming twice changes nothing.
    expect((await confirm(me.cookie, key)).body).toEqual(res.body);
  }, T);

  test("edge: confirm with no object in the bucket → 400", async () => {
    const me = await candidate();
    const res0 = await presign(me.cookie, { kind: "resume", fileName: "cv.pdf", contentType: "application/pdf", size: 100 });
    const res = await confirm(me.cookie, res0.body.key);
    expect([res.status, res.body.error.message]).toEqual([400, "The file didn't finish uploading."]);
  }, T);

  test("edge: every refused file answers 422 with its reason, and is deleted from the bucket and the table", async () => {
    const me = await candidate();
    const cases: [string, RegExp][] = [
      ["E02_docx_renamed.pdf", /isn't a PDF/],
      ["E07_html_script_renamed.pdf", /isn't a PDF/],
      ["E12_junk_before_header.pdf", /isn't a PDF/],
      ["F03_truncated_half.pdf", /damaged/],
      ["F05_password_to_open.pdf", /password-protected/],
      ["F07_javascript_on_open.pdf", /scripts or attached files/],
      ["F08_embedded_attachment.pdf", /scripts or attached files/],
      ["D09_research_paper_8_pages.pdf", /at most 5 pages — this file has 8/],
      ["C03_blank_page.pdf", /empty/],
    ];
    for (const [file, message] of cases) {
      const key = await sendFile(me.cookie, pdf(file));
      const res = await confirm(me.cookie, key, true); // accepting a warning never rescues a refused file
      expect(res.status, file).toBe(422);
      expect(res.body.error.message, file).toMatch(message);
      expect(res.body.error.action, file).toBeTruthy();
      expect(fake.objects.has(key), file).toBe(false);
      expect(await prisma.upload.findUnique({ where: { key } }), file).toBeNull();
    }
  }, T);

  test("edge: an object larger than the limit (a bypassed presign) is deleted, not read", async () => {
    const me = await candidate();
    const res0 = await presign(me.cookie, { kind: "resume", fileName: "cv.pdf", contentType: "application/pdf", size: 100 });
    fake.browserPut(res0.body.key, new Uint8Array(5 * 1024 * 1024 + 1));
    const res = await confirm(me.cookie, res0.body.key);
    expect([res.status, res.body.error.message]).toEqual([400, "That file is too large."]);
    expect(fake.objects.has(res0.body.key)).toBe(false);
  }, T);

  test("warning: a doubtful file is held until the person answers — then stored with its warning", async () => {
    const me = await candidate();
    for (const [file, warning, words] of [
      ["C01_scanned_image_only.pdf", "scanned", /can't read the text/],
      ["D01_invoice.pdf", "not-resume", /doesn't look like a resume/],
      ["D11_three_resumes_merged.pdf", "several-people", /more than one person/],
    ] as const) {
      const key = await sendFile(me.cookie, pdf(file));
      const asked = await confirm(me.cookie, key);
      expect(asked.status, file).toBe(200);
      expect(asked.body).toEqual({ status: "warning", key, warning, message: expect.stringMatching(words) });
      const held = await prisma.upload.findUniqueOrThrow({ where: { key } });
      expect([held.confirmedAt, held.warning]).toEqual([null, null]);
      expect(fake.objects.has(key)).toBe(true);

      const kept = await confirm(me.cookie, key, true);
      expect(kept.body).toMatchObject({ status: "ok", key, warning });
      expect((await prisma.upload.findUniqueOrThrow({ where: { key } })).warning).not.toBeNull();
    }
  }, T);

  test("warning: cancelling discards the file at once (idempotent)", async () => {
    const me = await candidate();
    const key = await sendFile(me.cookie, pdf("D05_bank_statement.pdf"));
    expect((await confirm(me.cookie, key)).body.status).toBe("warning");
    const gone = await request(app).post("/api/uploads/discard").set("Cookie", me.cookie).send({ key });
    expect(gone.status).toBe(204);
    expect(fake.objects.has(key)).toBe(false);
    expect(await prisma.upload.findUnique({ where: { key } })).toBeNull();
    expect((await request(app).post("/api/uploads/discard").set("Cookie", me.cookie).send({ key })).status).toBe(204);
    expect((await confirm(me.cookie, key)).status).toBe(404);
  }, T);

  test("normal: a logo is re-encoded to WebP; broken and disguised images are refused and deleted", async () => {
    const png = mustFixture("logo", "L07_large_2000x2000.png");
    const key = await sendFile(null, png, "logo.png", "logo", "image/png");
    const res = await confirm(null, key);
    expect(res.body).toMatchObject({ status: "ok", warning: null });
    expect(res.body.sizeBytes).toBeLessThan(png.length);
    expect(fake.objects.get(key)?.contentType).toBe("image/webp");
    expect((await prisma.upload.findUniqueOrThrow({ where: { key } })).contentType).toBe("image/webp");

    for (const [file, message] of [["L20_pdf_named.png", /isn't a PNG, JPG or WebP/], ["L22_truncated.png", /damaged/], ["L21_html_named.png", /isn't a PNG, JPG or WebP/]] as const) {
      const bad = await sendFile(null, mustFixture("logo", file), "logo.png", "logo", "image/png");
      const refused = await confirm(null, bad);
      expect([refused.status, message.test(refused.body.error.message)], file).toEqual([422, true]);
      expect(fake.objects.has(bad), file).toBe(false);
    }
    // A PDF can't be passed off as a logo, nor an image as a resume.
    const swapped = await sendFile(null, png, "cv.pdf", "resume", "application/pdf");
    expect((await confirm(null, swapped)).status).toBe(422);
  }, T);

  test("ownership: another user's upload answers the same 404 as a missing one; a guest's is held by its key", async () => {
    const [me, other] = [await candidate(), await candidate()];
    const mine = await sendFile(me.cookie, pdf());
    for (const who of [other.cookie, null]) {
      const res = await confirm(who, mine);
      expect([res.status, res.body.error.message]).toEqual([404, "We couldn't find that upload."]);
      await as(who, request(app).post("/api/uploads/discard")).send({ key: mine });
    }
    expect(fake.objects.has(mine)).toBe(true); // nobody else could discard it either
    expect((await confirm(me.cookie, "tmp/" + "z".repeat(32))).status).toBe(404);
    for (const bad of ["resumes/u-cand-1/profile.pdf", "tmp/../x", "", "tmp/SHOUT" + "a".repeat(30)]) {
      expect((await confirm(me.cookie, bad)).status, bad).toBe(400);
    }
    const guest = await sendFile(null, pdf());
    expect((await confirm(null, guest)).body.status).toBe("ok");
  }, T);

  test("edge: an expired upload can't be confirmed", async () => {
    const me = await candidate();
    const key = await sendFile(me.cookie, pdf());
    await prisma.$executeRaw`UPDATE "Upload" SET "createdAt" = ${past(3 * 86_400_000)}, "expiresAt" = ${past()} WHERE "key" = ${key}`;
    expect((await confirm(me.cookie, key)).status).toBe(404);
  }, T);
});

// ================================================================ profile ===
describe("GET / PATCH /api/me/profile", () => {
  test("normal: a new candidate gets the empty shape; a saved one their data", async () => {
    const me = await candidate();
    const empty = await request(app).get("/api/me/profile").set("Cookie", me.cookie);
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ userId: me.id, headline: "", location: "", phone: "", skills: [], resume: null, fatherName: null, experienceLevel: null, preferredLocation: null, expectedSalary: null, workPreference: null, photoKey: null });

    const priya = await loginAs(app, "priya@example.com");
    const seeded = await request(app).get("/api/me/profile").set("Cookie", priya);
    expect(seeded.body).toMatchObject({ userId: "u-cand-1", headline: "Frontend Developer · React & TypeScript", phone: "9876543210" });
    expect(seeded.body.resume).toMatchObject({ key: "resumes/u-cand-1/profile.pdf", fileName: "priya-resume.pdf", warning: null });
    expect(seeded.body.resume.generalScore).toBeGreaterThan(0);
    expectNoSecrets(seeded.body);
  }, T);

  test("normal: save, read back; the phone is normalised and lives on the user", async () => {
    const me = await candidate();
    const input = { headline: "QA Engineer", location: "Pune", phone: "+91 98765-43210", skills: [" Cypress ", "SQL"], linkedIn: "https://linkedin.com/in/me", portfolio: "" };
    const res = await request(app).patch("/api/me/profile").set("Cookie", me.cookie).send(input);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId: me.id, headline: "QA Engineer", location: "Pune", phone: "9876543210", skills: ["Cypress", "SQL"], linkedIn: "https://linkedin.com/in/me", resume: null, fatherName: null, experienceLevel: null, preferredLocation: null, expectedSalary: null, workPreference: null, photoKey: null });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: me.id } })).phone).toBe("9876543210");
    expect((await request(app).get("/api/me/profile").set("Cookie", me.cookie)).body).toEqual(res.body);
    // Clearing fields works, and another user's id in the body is ignored.
    const cleared = await request(app).patch("/api/me/profile").set("Cookie", me.cookie).send({ headline: "", location: "", phone: "", skills: [], userId: "u-cand-1" });
    expect(cleared.body).toEqual({ userId: me.id, headline: "", location: "", phone: "", skills: [], resume: null, fatherName: null, experienceLevel: null, preferredLocation: null, expectedSalary: null, workPreference: null, photoKey: null });
    expect((await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: "u-cand-1" } })).headline).not.toBe("");
  }, T);

  test("edge: validation — each bad field answers 400 with a readable message, and nothing is saved", async () => {
    const me = await candidate();
    const base = { headline: "x", location: "y", phone: "", skills: [] as string[] };
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ ...base, headline: "h".repeat(81) }, /headline under 80/],
      [{ ...base, location: "l".repeat(61) }, /location looks too long/],
      [{ ...base, phone: "12345" }, /10-digit Indian mobile/],
      [{ ...base, skills: Array.from({ length: 21 }, (_, i) => `s${i}`) }, /up to 20 skills/],
      [{ ...base, skills: ["s".repeat(41)] }, /under 40 characters/],
      [{ ...base, skills: [" "] }, /can't be empty/],
      [{ ...base, linkedIn: "not a url" }, /full URL/],
      [{ ...base, portfolio: "javascript:alert(1)" }, /full URL/],
      [{ ...base, headline: "bad\u0000name" }, /can't store/],
      [{ ...base, skills: "React" }, /./],
      [{ headline: 5, skills: [] }, /./],
    ];
    for (const [body, message] of cases) {
      const res = await request(app).patch("/api/me/profile").set("Cookie", me.cookie).send(body);
      expect(res.status, JSON.stringify(body).slice(0, 60)).toBe(400);
      expect(res.body.error.message).toMatch(message);
    }
    expect(await prisma.candidateProfile.findUnique({ where: { userId: me.id } })).toBeNull();
  }, T);

  test("RBAC: no session → 401; a recruiter, an admin and the super-admin → 403, on every profile and resume route", async () => {
    const routes: [string, string][] = [["get", "/api/me/profile"], ["patch", "/api/me/profile"], ["put", "/api/me/resume"], ["post", "/api/me/resume/score"]];
    const call = (method: string, path: string, cookie?: string) => {
      const req = (request(app) as unknown as Record<string, (p: string) => request.Test>)[method]!(path);
      return (cookie ? req.set("Cookie", cookie) : req).send(method === "get" ? undefined : { key: "tmp/" + "a".repeat(32), skills: [] });
    };
    const gate = await request(app).post("/api/auth/superadmin").send({ passphrase: TEST_GATE_PASSPHRASE });
    const cookies = [await loginAs(app, "amit@hirelens.com"), await loginAs(app, "neha@hirelens.com"), cookieOf(gate)];
    for (const [method, path] of routes) {
      expect((await call(method, path)).status, `${method} ${path} guest`).toBe(401);
      for (const cookie of cookies) expect((await call(method, path, cookie)).status, `${method} ${path}`).toBe(403);
    }
  }, T);
});

// ================================================================= resume ===
describe("PUT /api/me/resume", () => {
  test("normal: the checked upload moves tmp → final, is scored, and the tmp object is gone", async () => {
    const me = await candidate();
    const done = await upload(me.cookie, pdf(), "Rohan CV.pdf");
    const res = await request(app).put("/api/me/resume").set("Cookie", me.cookie).send({ key: done.key });
    expect(res.status).toBe(200);
    expect(res.body.key).toMatch(new RegExp(`^resumes/${me.id}/[a-z0-9]{24}\\.pdf$`));
    expect(res.body).toMatchObject({ fileName: "Rohan CV.pdf", sizeBytes: done.sizeBytes, generalScore: FAKE_GENERAL.score, generalFeedback: FAKE_GENERAL.feedback, warning: null });
    expect(res.body.scoredAt).toBeTruthy();
    expect(fake.keys()).toEqual([res.body.key]); // only the final object remains
    const upl = await prisma.upload.findUniqueOrThrow({ where: { key: done.key } });
    expect(upl.claimedAt).not.toBeNull();
    const profile = await request(app).get("/api/me/profile").set("Cookie", me.cookie);
    expect(profile.body.resume).toEqual(res.body);
    // The claim is single-use.
    expect((await request(app).put("/api/me/resume").set("Cookie", me.cookie).send({ key: done.key })).status).toBe(404);
  }, T);

  test("normal: a tiny but readable resume IS scored (the mock called every file under 3 KB unreadable)", async () => {
    const me = await candidate();
    const res = await setResume(me, pdf("A07_sparse_fresher.pdf"));
    expect(res.body.sizeBytes).toBeLessThan(3 * 1024);
    expect(res.body.generalScore).toBeGreaterThan(0);
  }, T);

  test("warning: a scan is scored from the file itself and keeps its badge; 'not a resume' the AI accepts is stored, scored and badged", async () => {
    const me = await candidate();
    const scan = await setResume(me, pdf("C01_scanned_image_only.pdf"), "scan.pdf");
    expect(scan.status).toBe(200);
    expect(scan.body).toMatchObject({ warning: "scanned", generalScore: FAKE_GENERAL.score });
    // A resume that has its score is answered as it is: a re-run costs no call.
    const calls = aiCalls.length;
    const again = await request(app).post("/api/me/resume/score").set("Cookie", me.cookie);
    expect([again.status, again.body.generalScore, aiCalls.length]).toEqual([200, FAKE_GENERAL.score, calls]);

    const other = await setResume(me, pdf("D06_course_certificate.pdf"), "certificate.pdf");
    expect(other.body.warning).toBe("not-resume");
    expect(other.body.generalScore).toBeGreaterThan(0);
  }, T);

  test("replace: the old object and row are deleted once the new one is stored", async () => {
    const me = await candidate();
    const first = (await setResume(me, pdf("A01_standard_one_page.pdf"), "v1.pdf")).body;
    const second = (await setResume(me, pdf("A02_two_pages_experienced.pdf"), "v2.pdf")).body;
    expect(second.key).not.toBe(first.key);
    expect(fake.keys()).toEqual([second.key]);
    expect(await prisma.resume.findUnique({ where: { key: first.key } })).toBeNull();
    expect(await prisma.resume.count({ where: { candidateId: me.id } })).toBe(1);
  }, T);

  test("replace: a resume an application was sent with is KEPT (row and file)", async () => {
    const me = await candidate();
    const first = (await setResume(me, pdf("A01_standard_one_page.pdf"), "v1.pdf")).body;
    const row = await prisma.resume.findUniqueOrThrow({ where: { key: first.key } });
    const job = await mkJob();
    await prisma.application.create({ data: { id: `app-t-${Date.now()}`, jobId: job.id, candidateId: me.id, stageId: "applied", resumeId: row.id } });
    const second = (await setResume(me, pdf("A04_non_it_retail.pdf"), "v2.pdf")).body;
    expect(fake.keys()).toEqual([first.key, second.key].sort());
    expect(await prisma.resume.count({ where: { candidateId: me.id } })).toBe(2);
    expect((await request(app).get("/api/me/profile").set("Cookie", me.cookie)).body.resume.key).toBe(second.key);
  }, T);

  test("duplicate: the same file again is not stored twice", async () => {
    const me = await candidate();
    const first = (await setResume(me, pdf("A01_standard_one_page.pdf"), "cv.pdf")).body;
    const again = await setResume(me, pdf("A14_duplicate_of_A01.pdf"), "cv-copy.pdf");
    expect(again.status).toBe(200);
    expect(again.body.key).toBe(first.key);
    expect(fake.keys()).toEqual([first.key]);
    expect(await prisma.resume.count({ where: { candidateId: me.id } })).toBe(1);
    // …but two different candidates uploading the same file each get their own copy.
    const other = await candidate();
    const theirs = (await setResume(other, pdf("A01_standard_one_page.pdf"))).body;
    expect(theirs.key).not.toBe(first.key);
    expect(theirs.key.startsWith(`resumes/${other.id}/`)).toBe(true);
  }, T);

  test("edge: unconfirmed, someone else's, a guest's, a logo and a made-up key are all refused; nothing changes", async () => {
    const [me, other] = [await candidate(), await candidate()];
    const put = (key: string) => request(app).put("/api/me/resume").set("Cookie", me.cookie).send({ key });

    const unconfirmed = await sendFile(me.cookie, pdf());
    expect([(await put(unconfirmed)).status]).toEqual([400]);
    const theirs = (await upload(other.cookie, pdf())).key;
    expect((await put(theirs)).status).toBe(404);
    const guests = (await upload(null, pdf())).key;
    expect((await put(guests)).status).toBe(404);
    const logoKey = await sendFile(me.cookie, mustFixture("logo", "L01_png_transparent_512.png"), "l.png", "logo", "image/png");
    await confirm(me.cookie, logoKey);
    expect((await put(logoKey)).status).toBe(404);
    expect((await put("tmp/" + "q".repeat(32))).status).toBe(404);
    expect((await put("resumes/u-cand-1/profile.pdf")).status).toBe(400);
    expect((await request(app).put("/api/me/resume").set("Cookie", me.cookie).send({})).status).toBe(400);

    expect(await prisma.resume.count({ where: { candidateId: me.id } })).toBe(0);
    expect((await request(app).post("/api/me/resume/score").set("Cookie", me.cookie)).status).toBe(404);
  }, T);

  test("edge: two simultaneous claims of one upload store one resume", async () => {
    const me = await candidate();
    const done = await upload(me.cookie, pdf());
    const put = () => request(app).put("/api/me/resume").set("Cookie", me.cookie).send({ key: done.key });
    const results = await Promise.all([put(), put()]);
    expect(results.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    expect(await prisma.resume.count({ where: { candidateId: me.id } })).toBe(1);
    expect(fake.keys(`resumes/${me.id}/`).length).toBe(1);
  }, T);

  test("re-score: POST /api/me/resume/score fills in a score that is missing", async () => {
    const me = await candidate();
    const saved = (await setResume(me, pdf())).body;
    await prisma.resume.update({ where: { key: saved.key }, data: { generalScore: null, scoredAt: null, generalFeedback: [] } });
    const res = await request(app).post("/api/me/resume/score").set("Cookie", me.cookie);
    expect(res.status).toBe(200);
    expect(res.body.generalScore).toBe(saved.generalScore);
  }, T);
});

// ================================================================== files ===
describe("GET /api/files/…", () => {
  async function applied() {
    const made = await mkApplication("job-1"); // job-1: company co-1, owned by Amit (u-rec-1)
    fake.browserPut(made.resume.key, pdf());
    await prisma.user.update({ where: { id: made.candidate.id }, data: { passwordHash: (await mkLoginUser()).passwordHash, emailVerifiedAt: new Date() } });
    const owner = cookieOf(await postLogin(app, made.candidate.email, TEST_PASSWORD));
    return { ...made, owner, path: `/api/files/${made.resume.key}` };
  }

  test("normal: the owner, the job's recruiter and the company's admin get a one-minute link", async () => {
    const { path, owner, resume } = await applied();
    for (const cookie of [owner, await loginAs(app, "amit@hirelens.com"), await loginAs(app, "neha@hirelens.com")]) {
      const res = await request(app).get(path).set("Cookie", cookie);
      expect(res.status).toBe(302);
      const to = new URL(res.headers.location!);
      expect(to.origin + to.pathname).toBe(`${FAKE_HOST}/get/${resume.key}`);
      expect(to.searchParams.get("type")).toBe("application/pdf");
      expect(to.searchParams.get("disposition")).toMatch(/^inline; filename="resume\.pdf"/); // preview
      expect(res.headers["cache-control"]).toBe("no-store");
    }
    const download = await request(app).get(`${path}?download=1&as=json`).set("Cookie", owner);
    expect(download.status).toBe(200);
    expect(new URL(download.body.url).searchParams.get("disposition")).toMatch(/^attachment; /);
  }, T);

  test("access: no session → 401 · another candidate, another recruiter of the company, another company's recruiter and admin, the super-admin → 403", async () => {
    const { path } = await applied();
    expect((await request(app).get(path)).status).toBe(401);
    const stranger = await candidate();
    const gate = await request(app).post("/api/auth/superadmin").send({ passphrase: TEST_GATE_PASSPHRASE });
    const denied = {
      "another candidate": stranger.cookie,
      "a colleague who doesn't own the job": await loginAs(app, "sara@hirelens.com"),
      "another company's recruiter": await loginAs(app, "sanjay@threadline.in"),
      "another company's admin": await loginAs(app, "ritu@threadline.in"),
      "the super-admin": cookieOf(gate),
    };
    for (const [who, cookie] of Object.entries(denied)) {
      const res = await request(app).get(`${path}?as=json`).set("Cookie", cookie);
      expect([res.status, res.body.error?.message], who).toEqual([403, "You don't have access to this file."]);
      expect(res.body.url).toBeUndefined();
    }
  }, T);

  test("edge: unknown key, a row without a file, tmp/ and path tricks → 404; nothing under tmp/ is ever served", async () => {
    const me = await candidate();
    const get = (path: string) => request(app).get(path).set("Cookie", me.cookie);
    expect((await get("/api/files/resumes/nobody/none.pdf")).status).toBe(404);
    const made = await mkApplication("job-1"); // a row whose file was never uploaded (a demo row before db:seed:files)
    const amit = await loginAs(app, "amit@hirelens.com");
    const missing = await request(app).get(`/api/files/${made.resume.key}?as=json`).set("Cookie", amit);
    expect([missing.status, missing.body.error.message]).toEqual([404, "This file is no longer available."]);
    const tmp = await sendFile(me.cookie, pdf());
    for (const path of [`/api/files/${tmp}`, "/api/files/", "/api/files/resumes/", `/api/files/resumes/../${tmp}`, "/api/files/logos/../resumes/x.pdf", "/api/files/other/x"]) {
      expect((await get(path)).status, path).toBe(404);
    }
    expect((await get("/api/files/resumes/a%00b.pdf")).status).toBe(400);
  }, T);

  test("logos: an active company's logo is public; a disabled or pending company's answers 404", async () => {
    const key = "logos/co-1/test.webp";
    fake.browserPut(key, mustFixture("logo", "L03_webp_512.webp"), "image/webp");
    await prisma.company.update({ where: { id: "co-1" }, data: { logoKey: key } });
    try {
      const open = await request(app).get(`/api/files/${key}`);
      expect(open.status).toBe(302);
      expect(new URL(open.headers.location!).searchParams.get("type")).toBe("image/webp");
      // The company's own answers carry the link.
      const me = await request(app).get("/api/auth/me").set("Cookie", await loginAs(app, "neha@hirelens.com"));
      expect(me.body.company.logoUrl).toBe(`/api/files/${key}`);

      await prisma.company.update({ where: { id: "co-1" }, data: { status: "disabled", disabledAt: new Date() } });
      expect((await request(app).get(`/api/files/${key}`)).status).toBe(404);
    } finally {
      await prisma.company.update({ where: { id: "co-1" }, data: { status: "active", disabledAt: null, logoKey: null } });
    }
    expect((await request(app).get(`/api/files/${key}`)).status).toBe(404); // no company points at it any more
    expect((await request(app).get("/api/files/logos/nope.webp")).status).toBe(404);
  }, T);

  test("write routes still pass the same-origin check: a cross-site presign is refused", async () => {
    const res = await request(app).post("/api/uploads/presign").set("Origin", "https://evil.example").send({ kind: "resume", fileName: "a.pdf", contentType: "application/pdf", size: 10 });
    expect(res.status).toBe(403);
  }, T);
});
