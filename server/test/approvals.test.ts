// B8 part 1 — approvals, the company profile and the super-admin's screens:
//   /api/admin/{recruiter-requests,company}   (the admin of an ACTIVE company, own company only)
//   /api/super/{overview,requests,companies,industries}   (the HireLens super-admin)
// Ported from the scenarios of client/src/lib/api/platform.test.ts.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { clearRateLimits, DEMO_PASSWORD, expectNoSecrets, loginAs, mkLoginUser, postLogin, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkCompany, newId, past } from "./helpers/factory.js";
import { mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
const DAY = 86_400_000;
let fake: FakeStorage;
let neha: string; // admin of co-1 (HireLens Labs)
let ritu: string; // admin of co-2 (Threadline Apparel)
let farida: string; // admin of co-3 (Brew & Bloom Cafe)
let amit: string; // recruiter of co-1
let priya: string; // candidate
let rhea: string; // the super-admin

beforeAll(async () => {
  await resetAndSeed();
  await clearRateLimits();
  neha = await loginAs(app, "neha@hirelens.com");
  ritu = await loginAs(app, "ritu@threadline.in");
  farida = await loginAs(app, "farida@brewandbloom.in");
  amit = await loginAs(app, "amit@hirelens.com");
  priya = await loginAs(app, "priya@example.com");
  rhea = await sessionCookieOf("u-super-1");
}, T);

beforeEach(async () => {
  fake = useFakeStorage();
  await clearRateLimits();
});

const get = (path: string, cookie?: string) => request(app).get(path).set("Cookie", cookie ?? "");
const send = (method: "post" | "patch", path: string, cookie: string | undefined, body: object = {}) =>
  request(app)[method](path).set("Cookie", cookie ?? "").send(body);
const post = (path: string, cookie: string | undefined, body: object = {}) => send("post", path, cookie, body);
const patch = (path: string, cookie: string | undefined, body: object = {}) => send("patch", path, cookie, body);

const mailsTo = (to: string, kind?: string) =>
  prisma.emailLog.findMany({ where: { to, ...(kind ? { kind } : {}) }, orderBy: { createdAt: "asc" } });
const noticesOf = (userId: string) => prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
const audits = (action: string, targetId: string) => prisma.auditLog.findMany({ where: { action, targetId } });

/** A recruiter who asked to join `companyId` (verified, waiting — unless overridden). */
async function mkJoinRequest(companyId: string, over: { status?: "pending" | "unverified"; expiresAt?: Date; createdAt?: Date } = {}) {
  const status = over.status ?? "pending";
  const user = await mkLoginUser({
    role: "recruiter",
    status: "pending",
    companyId,
    name: "Waiting Recruiter",
    emailVerifiedAt: status === "pending" ? new Date() : null,
  });
  const req = await prisma.accessRequest.create({
    data: {
      id: newId("accessRequest"),
      kind: "recruiter_join",
      status,
      userId: user.id,
      companyId,
      matchedBy: "website",
      submitted: { name: "Typed name", website: "https://typed.example", linkedInUrl: "https://www.linkedin.com/company/typed" },
      verifiedAt: status === "pending" ? new Date() : null,
      createdAt: over.createdAt ?? new Date(),
      expiresAt: over.expiresAt ?? new Date(Date.now() + 5 * DAY),
    },
  });
  return { user, req };
}

const profile = (over: object = {}) => ({
  size: "51-200",
  industryId: "retail-fashion",
  industryOther: null,
  hqCity: "Pune",
  foundedYear: 2022,
  about: "Threadline is a Pune clothing label making everyday wear with local karigars, in two stores and online.",
  ...over,
});

/** A signed-in admin's logo upload: presign → the browser's PUT → confirm. */
async function uploadLogo(cookie: string | undefined, file = "L01_png_transparent_512.png"): Promise<string> {
  const bytes = mustFixture("logo", file);
  const presigned = await post("/api/uploads/presign", cookie, { kind: "logo", fileName: "logo.png", contentType: "image/png", size: bytes.length });
  if (presigned.status !== 200) throw new Error(`presign failed: ${presigned.status} ${JSON.stringify(presigned.body)}`);
  fake.browserPut(presigned.body.key, bytes, "image/png");
  const confirmed = await post("/api/uploads/confirm", cookie, { key: presigned.body.key });
  if (confirmed.status !== 200) throw new Error(`confirm failed: ${confirmed.status} ${JSON.stringify(confirmed.body)}`);
  return presigned.body.key as string;
}

// ------------------------------------------------------------------ RBAC ---

describe("who may call what", () => {
  const adminRoutes: ["get" | "post" | "patch", string][] = [
    ["get", "/api/admin/recruiter-requests"],
    ["post", "/api/admin/recruiter-requests/req-3/approve"],
    ["post", "/api/admin/recruiter-requests/req-3/reject"],
    ["get", "/api/admin/company"],
    ["patch", "/api/admin/company"],
    ["post", "/api/admin/company/change-requests"],
  ];
  const superRoutes: ["get" | "post" | "patch", string][] = [
    ["get", "/api/super/overview"],
    ["get", "/api/super/requests"],
    ["post", "/api/super/requests/req-1/approve"],
    ["post", "/api/super/requests/req-1/reject"],
    ["get", "/api/super/companies"],
    ["patch", "/api/super/companies/co-2/status"],
    ["get", "/api/super/industries"],
    ["post", "/api/super/industries"],
    ["patch", "/api/super/industries/it-software"],
  ];
  const call = (method: "get" | "post" | "patch", path: string, cookie?: string) =>
    method === "get" ? get(path, cookie) : send(method, path, cookie, {});

  test("no session → 401 on every route, and nothing changes", async () => {
    for (const [method, path] of [...adminRoutes, ...superRoutes]) {
      const res = await call(method, path);
      expect(`${method} ${path} ${res.status}`).toBe(`${method} ${path} 401`);
    }
  }, T);

  test("a candidate, a recruiter and the super-admin get 403 on the company admin's routes", async () => {
    for (const [method, path] of adminRoutes) {
      for (const cookie of [priya, amit, rhea]) {
        const res = await call(method, path, cookie);
        expect(`${method} ${path} ${res.status}`).toBe(`${method} ${path} 403`);
      }
    }
  }, T);

  test("a candidate, a recruiter and a company admin get 403 on the super-admin's routes", async () => {
    for (const [method, path] of superRoutes) {
      for (const cookie of [priya, amit, neha]) {
        const res = await call(method, path, cookie);
        expect(`${method} ${path} ${res.status}`).toBe(`${method} ${path} 403`);
      }
    }
    // Nothing was decided by any of those calls.
    expect(await prisma.accessRequest.count({ where: { id: { in: ["req-1", "req-3"] }, status: "pending" } })).toBe(2);
  }, T);
});

// ---------------------------------------------- recruiter access requests ---

describe("recruiter requests — reviewed by THAT company's admin", () => {
  test("the admin sees only their company's waiting requests, with the flags", async () => {
    const res = await get("/api/admin/recruiter-requests", neha);
    expect(res.status).toBe(200);
    expectNoSecrets(res.body);
    expect(res.body.map((r: { id: string }) => r.id).sort()).toEqual(["req-3", "req-4"]);
    const fakeAmit = res.body.find((r: { id: string }) => r.id === "req-4");
    expect(fakeAmit).toMatchObject({
      kind: "recruiter-join",
      status: "pending",
      matchedBy: "name",
      companyName: "HireLens Labs",
      applicant: { email: "amit.verma.hiring@gmail.com", emailVerified: true },
    });
    const codes = fakeAmit.flags.map((f: { code: string }) => f.code);
    for (const code of ["matched-by-name", "website-differs", "duplicate-name", "duplicate-phone", "free-email"]) {
      expect(codes).toContain(code);
    }
    // The genuine colleague carries no warning (a note about a personal LinkedIn link at most).
    const nikhil = res.body.find((r: { id: string }) => r.id === "req-3");
    expect(nikhil.matchedBy).toBe("website");
    expect(nikhil.flags.filter((f: { severity: string }) => f.severity === "warning")).toEqual([]);

    // Another company's admin sees none of them.
    expect((await get("/api/admin/recruiter-requests", ritu)).body).toEqual([]);
  }, T);

  test("another company's admin gets the same 404 as for a request that doesn't exist", async () => {
    const other = await post("/api/admin/recruiter-requests/req-3/approve", ritu);
    const missing = await post("/api/admin/recruiter-requests/req-nope/approve", ritu);
    expect(other.status).toBe(404);
    expect(other.body).toEqual(missing.body);
    // A company registration is not a recruiter request either.
    expect((await post("/api/admin/recruiter-requests/req-1/approve", neha)).status).toBe(404);
    expect((await prisma.accessRequest.findUnique({ where: { id: "req-3" } }))!.status).toBe("pending");
  }, T);

  test("approve → the recruiter can log in, is told, and it is audited; a second approve → 409", async () => {
    expect((await postLogin(app, "nikhil@hirelens.com", DEMO_PASSWORD)).body.error.code).toBe("pending-approval");

    const res = await post("/api/admin/recruiter-requests/req-3/approve", neha);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "req-3", status: "approved", reviewerId: "u-admin-1" });
    expect(res.body.reviewedAt).toBeTruthy();

    expect((await prisma.user.findUnique({ where: { id: "u-rec-7" } }))!.status).toBe("active");
    const login = await postLogin(app, "nikhil@hirelens.com", DEMO_PASSWORD);
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ role: "recruiter", status: "active", companyId: "co-1" });

    expect((await noticesOf("u-rec-7"))[0]).toMatchObject({ kind: "account", href: "/recruiter", read: false });
    const [mail] = await mailsTo("nikhil@hirelens.com", "request-approved");
    expect(mail!.subject).toContain("HireLens Labs");
    expect(mail!.text).toContain("admin approved your request");
    const [row] = await audits("recruiter.approved", "u-rec-7");
    expect(row).toMatchObject({ actorId: "u-admin-1", companyId: "co-1", actorRole: "admin" });

    const again = await post("/api/admin/recruiter-requests/req-3/approve", neha);
    expect(again.status).toBe(409);
    expect(again.body.error.message).toBe("This request was already decided.");
    expect((await get("/api/admin/recruiter-requests", neha)).body.map((r: { id: string }) => r.id)).toEqual(["req-4"]);
  }, T);

  test("a rejection needs a reason; the applicant is emailed it, sees it at login and must wait to retry", async () => {
    for (const body of [{}, { reason: "no" }, { reason: "   " }, { reason: "x".repeat(301) }]) {
      const res = await post("/api/admin/recruiter-requests/req-4/reject", neha, body);
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe("Give a reason of 5–300 characters.");
    }
    expect((await post("/api/admin/recruiter-requests/req-4/reject", neha, { reason: 42 })).status).toBe(400);

    const reason = "You don't work in our HR team <b>sorry</b>.";
    const res = await post("/api/admin/recruiter-requests/req-4/reject", neha, { reason: `  ${reason}  ` });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "rejected", rejectionReason: reason, reviewerId: "u-admin-1" });
    expect((await prisma.user.findUnique({ where: { id: "u-rec-8" } }))!.status).toBe("rejected");

    const [mail] = await mailsTo("amit.verma.hiring@gmail.com", "request-rejected");
    expect(mail!.text).toContain(reason);
    expect(mail!.text).toContain("apply again after 24 hours");
    expect((await audits("recruiter.rejected", "u-rec-8"))[0]!.summary).toContain(reason);
    // A rejected person can't log in, so there is nobody to notify in the app.
    expect(await noticesOf("u-rec-8")).toEqual([]);

    const login = await postLogin(app, "amit.verma.hiring@gmail.com", DEMO_PASSWORD);
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe("request-rejected");
    expect(login.body.error.message).toContain(reason);
    expect(login.body.error.action).toContain("You can apply again after");

    // The same email can't sign up again inside the cooldown.
    const retry = await request(app).post("/api/auth/signup").send({
      firstName: "Amit",
      surname: "Verma",
      email: "amit.verma.hiring@gmail.com",
      mobile: "9876543210",
      password: "Mine#2026",
      location: "Pune",
      skills: ["Hiring"],
    });
    expect(retry.status).toBe(429);
    expect(retry.body.error.code).toBe("cooldown");

    expect((await post("/api/admin/recruiter-requests/req-4/approve", neha)).status).toBe(409);
  }, T);

  test("approve and reject at the same moment: exactly one wins", async () => {
    const { req, user } = await mkJoinRequest("co-1");
    const [a, b] = await Promise.all([
      post(`/api/admin/recruiter-requests/${req.id}/approve`, neha),
      post(`/api/admin/recruiter-requests/${req.id}/reject`, neha, { reason: "Not on our team." }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const after = await prisma.accessRequest.findUnique({ where: { id: req.id } });
    const person = await prisma.user.findUnique({ where: { id: user.id } });
    expect(person!.status).toBe(after!.status === "approved" ? "active" : "rejected");
    // One decision → one audit row, one email.
    expect(await prisma.auditLog.count({ where: { targetId: user.id, action: { in: ["recruiter.approved", "recruiter.rejected"] } } })).toBe(1);
    expect((await mailsTo(user.email)).length).toBe(1);
  }, T);

  test("a request nobody reviewed in time is expired, not approvable", async () => {
    const { req, user } = await mkJoinRequest("co-1", { createdAt: past(6 * DAY), expiresAt: past(3_600_000) });
    const res = await post(`/api/admin/recruiter-requests/${req.id}/approve`, neha);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe("This request has expired.");
    expect((await get("/api/admin/recruiter-requests", neha)).body.some((r: { id: string }) => r.id === req.id)).toBe(false);
    const person = await prisma.user.findUnique({ where: { id: user.id } });
    expect(person!.deletedAt).toBeTruthy();
    expect((await mailsTo(user.email, "request-expired")).length).toBe(1);
  }, T);

  test("a hostile id is a 404 or a 400, never a 500", async () => {
    const paths = [encodeURIComponent("' OR 1=1 --"), "..%2F..%2Fetc", "x".repeat(101), "req-3%00"];
    for (const id of paths) {
      const res = await post(`/api/admin/recruiter-requests/${id}/approve`, neha);
      expect([400, 404]).toContain(res.status);
    }
    expect((await prisma.accessRequest.findUnique({ where: { id: "req-3" } }))!.status).not.toBe("pending");
  }, T);
});

// --------------------------------------------------------- company profile ---

describe("company profile — the admin's own company", () => {
  test("GET answers the actor's company with its display names", async () => {
    const res = await get("/api/admin/company", ritu);
    expect(res.status).toBe(200);
    expectNoSecrets(res.body);
    expect(res.body).toMatchObject({
      id: "co-2",
      name: "Threadline Apparel",
      industryName: "Retail & Fashion",
      adminName: "Ritu Malhotra",
      status: "active",
      pendingChange: null,
      pendingChangeRequestId: null,
      logoUrl: null,
    });
    expect((await get("/api/admin/company", neha)).body.id).toBe("co-1");
  }, T);

  test("saves the direct fields at once, audited; ids in the body are ignored", async () => {
    const res = await patch("/api/admin/company", ritu, { ...profile(), id: "co-1", companyId: "co-1", name: "Hacked", status: "disabled" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "co-2", name: "Threadline Apparel", size: "51-200", hqCity: "Pune", status: "active" });
    expect((await prisma.company.findUnique({ where: { id: "co-1" } }))!.name).toBe("HireLens Labs");
    expect((await audits("company.profile-updated", "co-2")).length).toBe(1);

    const other = await patch("/api/admin/company", ritu, profile({ industryId: "other", industryOther: "  Handloom  " }));
    expect(other.body).toMatchObject({ industryId: "other", industryOther: "Handloom", industryName: "Handloom" });
    const row = await prisma.company.findUnique({ where: { id: "co-2" } });
    expect(row).toMatchObject({ industryId: null, industryOther: "Handloom" });
  }, T);

  test("refuses what can't be right, with the form's own message", async () => {
    const cases: [object, string][] = [
      [{ size: "5-7" }, "Pick the company size."],
      [{ industryId: "no-such-industry" }, "Pick the company's industry."],
      [{ industryId: "other", industryOther: "  " }, "Type the company's industry."],
      [{ hqCity: "   " }, "Enter the head-office city."],
      [{ about: "Too short." }, "Describe the company in 50 to 1000 characters."],
      [{ about: "x".repeat(1001) }, "Describe the company in 50 to 1000 characters."],
      [{ foundedYear: 1700 }, "The founding year doesn't look right."],
      [{ foundedYear: 1899 }, "The founding year doesn't look right."],
      [{ foundedYear: new Date().getFullYear() + 1 }, "The founding year doesn't look right."],
      [{ foundedYear: 2019.5 }, "The founding year doesn't look right."],
      [{ logoKey: "logos/co-1/someone-elses.webp" }, "That upload isn't valid."],
    ];
    const before = await prisma.company.findUnique({ where: { id: "co-2" } });
    for (const [over, message] of cases) {
      const res = await patch("/api/admin/company", ritu, profile(over));
      expect(`${JSON.stringify(over).slice(0, 40)} → ${res.status} ${res.body.error?.message}`).toBe(`${JSON.stringify(over).slice(0, 40)} → 400 ${message}`);
    }
    expect((await prisma.company.findUnique({ where: { id: "co-2" } }))!.updatedAt).toEqual(before!.updatedAt);
  }, T);

  test("the logo: claimed from the admin's upload, replaced, removed — and never someone else's upload", async () => {
    const first = await uploadLogo(ritu);
    const saved = await patch("/api/admin/company", ritu, profile({ logoKey: first }));
    expect(saved.status).toBe(200);
    const key1 = (await prisma.company.findUnique({ where: { id: "co-2" } }))!.logoKey!;
    expect(key1).toMatch(/^logos\/co-2\/[a-z0-9]+\.webp$/);
    expect(saved.body.logoUrl).toBe(`/api/files/${key1}`);
    expect(fake.keys("tmp/")).toEqual([]);
    expect(fake.keys("logos/co-2/")).toEqual([key1]);
    expect((await prisma.upload.findUnique({ where: { key: first } }))!.claimedAt).toBeTruthy();
    // Public while the company is live.
    expect((await get(`/api/files/${key1}`)).status).toBe(302);

    // Saving without a logoKey keeps it.
    await patch("/api/admin/company", ritu, profile());
    expect((await prisma.company.findUnique({ where: { id: "co-2" } }))!.logoKey).toBe(key1);

    // A claimed upload can't be used twice.
    expect((await patch("/api/admin/company", ritu, profile({ logoKey: first }))).status).toBe(404);

    // Replace: the old file goes.
    const second = await uploadLogo(ritu, "L02_jpeg_512.jpg");
    await patch("/api/admin/company", ritu, profile({ logoKey: second }));
    const key2 = (await prisma.company.findUnique({ where: { id: "co-2" } }))!.logoKey!;
    expect(key2).not.toBe(key1);
    expect(fake.keys("logos/co-2/")).toEqual([key2]);

    // An upload made by someone else (another admin, or a guest) is not hers to attach.
    for (const foreign of [await uploadLogo(neha), await uploadLogo(undefined)]) {
      expect((await patch("/api/admin/company", ritu, profile({ logoKey: foreign }))).status).toBe(404);
    }
    expect((await prisma.company.findUnique({ where: { id: "co-2" } }))!.logoKey).toBe(key2);

    // Remove.
    const removed = await patch("/api/admin/company", ritu, profile({ logoKey: null }));
    expect(removed.body.logoUrl).toBeNull();
    expect(fake.keys("logos/co-2/")).toEqual([]);
  }, T);
});

// --------------------------------------------------------- change requests ---

describe("name / website / LinkedIn change — asked by the admin, decided by HireLens", () => {
  test("refuses nothing-changed, a bad address and a website another company holds", async () => {
    const ask = (body: object) => post("/api/admin/company/change-requests", ritu, body);
    const same = await ask({ name: "Threadline Apparel", website: "threadline.in", linkedInUrl: "https://www.linkedin.com/company/threadline-apparel" });
    expect(same.status).toBe(400);
    expect(same.body.error.message).toBe("Nothing changed.");
    expect((await ask({})).body.error.message).toBe("Nothing changed.");
    expect((await ask({ name: "X" })).body.error.message).toBe("Enter the company's new name.");
    expect((await ask({ website: "not a website" })).body.error.message).toBe("The new website doesn't look like a web address.");
    expect((await ask({ linkedInUrl: "https://example.com/us" })).body.error.message).toBe("That isn't a LinkedIn company page or profile link.");

    // Held by an active company, and by one still waiting for review.
    for (const website of ["https://www.hirelens.com/careers", "greenleaf.co.in"]) {
      const taken = await ask({ website });
      expect(taken.status).toBe(409);
      expect(taken.body.error.message).toContain("belongs to another company on HireLens");
    }
    expect(await prisma.accessRequest.count({ where: { companyId: "co-2", kind: "company_change" } })).toBe(0);
  }, T);

  test("a name change waits for the super-admin (one at a time), then is live everywhere", async () => {
    const res = await post("/api/admin/company/change-requests", ritu, { name: "  Threadline Clothing  " });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Threadline Apparel", pendingChange: { name: { from: "Threadline Apparel", to: "Threadline Clothing" } } });
    const requestId = res.body.pendingChangeRequestId as string;
    expect(requestId).toMatch(/^req-/);

    const second = await post("/api/admin/company/change-requests", ritu, { name: "Other Name" });
    expect(second.status).toBe(409);
    expect(second.body.error.message).toBe("A change request is already waiting for HireLens review.");

    expect((await noticesOf("u-super-1"))[0]).toMatchObject({ kind: "access_requested", href: "/super/requests", message: "Threadline Apparel asked to change its name." });
    expect((await mailsTo("rhea@hirelens.app", "access-requested")).at(-1)!.subject).toBe("Company change to review: Threadline Apparel");
    expect((await audits("company.change-requested", requestId)).length).toBe(1);

    const listed = (await get("/api/super/requests", rhea)).body.find((r: { id: string }) => r.id === requestId);
    expect(listed).toMatchObject({ kind: "company-change", status: "pending", changes: { name: { to: "Threadline Clothing" } }, applicant: { email: "ritu@threadline.in" } });
    expect(listed.company).toBeUndefined();

    // Only the super-admin decides it — the admin's own route can't.
    expect((await post(`/api/admin/recruiter-requests/${requestId}/approve`, ritu)).status).toBe(404);

    const approved = await post(`/api/super/requests/${requestId}/approve`, rhea);
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ status: "approved", reviewerId: "u-super-1", companyName: "Threadline Clothing" });
    const row = await prisma.company.findUnique({ where: { id: "co-2" } });
    expect(row).toMatchObject({ name: "Threadline Clothing", website: "https://threadline.in", domainKey: "threadline.in" });
    expect(row!.nameKey).toContain("clothing");
    expect((await get("/api/admin/company", ritu)).body).toMatchObject({ name: "Threadline Clothing", pendingChange: null });
    // The session answer follows the row too.
    expect((await get("/api/auth/me", ritu)).body.user.company).toBe("Threadline Clothing");

    expect((await noticesOf("u-admin-2"))[0]).toMatchObject({ kind: "account", href: "/admin/company", message: "HireLens approved your company details change." });
    expect((await mailsTo("ritu@threadline.in", "company-change-decided")).at(-1)!.subject).toBe("Your company details change was approved");
    expect((await audits("company.change-approved", "co-2"))[0]).toMatchObject({ actorRole: "superadmin", summary: "Approved Threadline Apparel's change of name." });
    expect((await post(`/api/super/requests/${requestId}/approve`, rhea)).status).toBe(409);
  }, T);

  test("a rejected change leaves the company as it was, tells the admin why, and a new one can be asked", async () => {
    const asked = await post("/api/admin/company/change-requests", ritu, {
      website: "https://threadline-clothing.example/shop",
      linkedInUrl: "https://www.linkedin.com/in/ritu-malhotra",
    });
    expect(asked.status).toBe(201);
    const requestId = asked.body.pendingChangeRequestId as string;
    const stored = await prisma.accessRequest.findUnique({ where: { id: requestId } });
    expect((stored!.flags as { code: string }[]).map((f) => f.code)).toContain("personal-linkedin");

    expect((await post(`/api/super/requests/${requestId}/reject`, rhea, { reason: "no" })).status).toBe(400);
    const rejected = await post(`/api/super/requests/${requestId}/reject`, rhea, { reason: "The new website isn't live yet." });
    expect(rejected.status).toBe(200);
    expect(rejected.body).toMatchObject({ status: "rejected", rejectionReason: "The new website isn't live yet." });
    expect((await prisma.company.findUnique({ where: { id: "co-2" } }))!.website).toBe("https://threadline.in");
    expect((await prisma.user.findUnique({ where: { id: "u-admin-2" } }))!.status).toBe("active");
    expect((await noticesOf("u-admin-2"))[0]!.message).toBe("HireLens did not approve your company details change. Reason: The new website isn't live yet.");
    expect((await mailsTo("ritu@threadline.in", "company-change-decided")).at(-1)!.text).toContain("The new website isn't live yet.");
    expect((await audits("company.change-rejected", requestId)).length).toBe(1);

    expect((await post("/api/admin/company/change-requests", ritu, { website: "https://threadline-clothing.example" })).status).toBe(201);
  }, T);

  test("the website is checked again at approval: taken meanwhile → refused, nothing applied", async () => {
    const open = await prisma.accessRequest.findFirst({ where: { companyId: "co-2", kind: "company_change", status: "pending" } });
    // Another company registers that website while the request waits.
    await mkCompany({ domainKey: "threadline-clothing.example", name: "Squatter Co" });
    const res = await post(`/api/super/requests/${open!.id}/approve`, rhea);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe("That website now belongs to Squatter Co.");
    expect((await prisma.accessRequest.findUnique({ where: { id: open!.id } }))!.status).toBe("pending");
    expect((await prisma.company.findUnique({ where: { id: "co-2" } }))!.domainKey).toBe("threadline.in");
    await post(`/api/super/requests/${open!.id}/reject`, rhea, { reason: "That website belongs to another company now." });
  }, T);

  test("two change requests at the same moment: one is stored", async () => {
    const [a, b] = await Promise.all([
      post("/api/admin/company/change-requests", farida, { name: "Brew and Bloom Coffee" }),
      post("/api/admin/company/change-requests", farida, { name: "Brew Bloom" }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const open = await prisma.accessRequest.findMany({ where: { companyId: "co-3", kind: "company_change", status: "pending" } });
    expect(open.length).toBe(1);
    await post(`/api/super/requests/${open[0]!.id}/reject`, rhea, { reason: "Test clean-up." });
  }, T);
});

// ----------------------------------------------------- company registrations ---

describe("company registrations — reviewed by the super-admin", () => {
  test("lists what waits, oldest first, with the company profile and the warnings — and nothing about candidates", async () => {
    const res = await get("/api/super/requests", rhea);
    expect(res.status).toBe(200);
    expectNoSecrets(res.body);
    const registrations = res.body.filter((r: { kind: string }) => r.kind === "company-registration");
    expect(registrations.map((r: { id: string }) => r.id)).toEqual(["req-2", "req-1"]);
    const sunrise = registrations[0];
    expect(sunrise).toMatchObject({
      companyName: "Sunrise Tutors",
      applicant: { email: "sunrisetutors@gmail.com", emailVerified: true },
      company: { industryName: "Education & Training", size: "1-10", hqCity: "Chennai", foundedYear: null, logoUrl: null },
    });
    const codes = sunrise.flags.map((f: { code: string }) => f.code);
    for (const code of ["shared-host", "free-email", "personal-linkedin"]) expect(codes).toContain(code);
    // No recruiter request reaches the super-admin.
    expect(res.body.some((r: { kind: string }) => r.kind === "recruiter-join")).toBe(false);
  }, T);

  test("approve → the company is live, its admin can log in and hears about waiting colleagues", async () => {
    const waiting = await mkJoinRequest("co-4");
    expect((await postLogin(app, "mohan@greenleaf.co.in", DEMO_PASSWORD)).body.error.code).toBe("pending-approval");

    const res = await post("/api/super/requests/req-1/approve", rhea);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "req-1", status: "approved", reviewerId: "u-super-1" });

    const company = await prisma.company.findUnique({ where: { id: "co-4" } });
    expect(company!.status).toBe("active");
    expect(company!.approvedAt).toBeTruthy();
    const mohan = await loginAs(app, "mohan@greenleaf.co.in");
    expect((await get("/api/admin/company", mohan)).body).toMatchObject({ id: "co-4", status: "active" });

    const notices = await noticesOf("u-admin-4");
    expect(notices.map((n) => n.kind).sort()).toEqual(["access_requested", "account"]);
    expect(notices.find((n) => n.kind === "access_requested")).toMatchObject({
      message: "1 recruiter is waiting for your approval to join GreenLeaf Organics.",
      href: "/admin/recruiters?tab=requests",
    });
    expect((await mailsTo("mohan@greenleaf.co.in", "request-approved"))[0]!.subject).toBe("GreenLeaf Organics is approved on HireLens");
    expect((await audits("company.approved", "co-4"))[0]).toMatchObject({ actorId: "u-super-1", companyId: "co-4" });

    // The colleague who asked while it was pending is now the new admin's to decide.
    const list = await get("/api/admin/recruiter-requests", mohan);
    expect(list.body.map((r: { id: string }) => r.id)).toEqual([waiting.req.id]);
    expect((await post(`/api/admin/recruiter-requests/${waiting.req.id}/approve`, mohan)).status).toBe(200);

    expect((await post("/api/super/requests/req-1/approve", rhea)).status).toBe(409);
    expect((await post("/api/super/requests/req-1/reject", rhea, { reason: "Changed my mind." })).status).toBe(409);
  }, T);

  test("reject → the company and its admin are turned away with the reason, and the waiting colleagues are closed and told", async () => {
    const verified = await mkJoinRequest("co-5");
    const unverified = await mkJoinRequest("co-5", { status: "unverified" });

    expect((await post("/api/super/requests/req-2/reject", rhea, {})).status).toBe(400);
    const res = await post("/api/super/requests/req-2/reject", rhea, { reason: "We couldn't confirm the company exists." });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "rejected", rejectionReason: "We couldn't confirm the company exists." });

    expect(await prisma.company.findUnique({ where: { id: "co-5" } })).toMatchObject({ status: "rejected", rejectionReason: "We couldn't confirm the company exists." });
    const login = await postLogin(app, "sunrisetutors@gmail.com", DEMO_PASSWORD);
    expect(login.body.error.code).toBe("request-rejected");
    expect(login.body.error.message).toContain("We couldn't confirm the company exists.");
    expect((await mailsTo("sunrisetutors@gmail.com", "request-rejected"))[0]!.text).toContain("We couldn't confirm the company exists.");
    expect((await audits("company.rejected", "co-5")).length).toBe(1);

    for (const { req, user } of [verified, unverified]) {
      expect((await prisma.accessRequest.findUnique({ where: { id: req.id } }))!.status).toBe("expired");
      const person = await prisma.user.findUnique({ where: { id: user.id } });
      expect(person).toMatchObject({ status: "rejected" });
      expect(person!.deletedAt).toBeTruthy();
      const [mail] = await mailsTo(user.email, "request-expired");
      expect(mail!.text).toContain("Sunrise Tutors was not approved on HireLens, so your request to join it was closed.");
    }
    // A rejected company is no longer on the super-admin's company list.
    expect((await get("/api/super/companies", rhea)).body.some((c: { id: string }) => c.id === "co-5")).toBe(false);
  }, T);
});

// --------------------------------------------------- companies + overview ---

describe("companies and platform counts", () => {
  test("the company list carries counts only", async () => {
    const res = await get("/api/super/companies", rhea);
    expect(res.status).toBe(200);
    expectNoSecrets(res.body);
    const names = res.body.map((c: { name: string }) => c.name);
    expect(names).toEqual([...names].sort((a: string, b: string) => a.localeCompare(b)));
    const labs = res.body.find((c: { id: string }) => c.id === "co-1");
    expect(labs).toMatchObject({ name: "HireLens Labs", adminName: "Neha Kapoor", industryName: "IT & Software" });
    expect(labs.recruiters).toBe(
      await prisma.user.count({ where: { companyId: "co-1", role: "recruiter", deletedAt: null, status: { in: ["active", "invited"] } } })
    );
    expect(labs.jobs).toEqual({
      published: await prisma.job.count({ where: { companyId: "co-1", status: "published" } }),
      total: await prisma.job.count({ where: { companyId: "co-1" } }),
    });
    // Governs, doesn't snoop: no person but the admin's name, no applicant, resume or score.
    const text = JSON.stringify(res.body);
    for (const word of ["priya", "resume", "matchScore", "@example.com", "candidate"]) expect(text.toLowerCase()).not.toContain(word.toLowerCase());
  }, T);

  test("the overview is counts only and matches the database", async () => {
    const res = await get("/api/super/overview", rhea);
    expect(res.status).toBe(200);
    const count = (status: "pending" | "active" | "rejected" | "disabled") => prisma.company.count({ where: { status } });
    expect(res.body.companies).toEqual({
      pending: await count("pending"),
      active: await count("active"),
      rejected: await count("rejected"),
      disabled: await count("disabled"),
    });
    expect(res.body.pendingCompanyRequests).toBe(await prisma.accessRequest.count({ where: { kind: "company_registration", status: "pending" } }));
    expect(res.body.pendingChangeRequests).toBe(await prisma.accessRequest.count({ where: { kind: "company_change", status: "pending" } }));
    // BUG-004: only active accounts are counted (not invited, disabled, pending or rejected).
    const live = { deletedAt: null, status: "active" as const };
    expect(res.body.users).toEqual({
      candidates: await prisma.user.count({ where: { ...live, role: "candidate" } }),
      recruiters: await prisma.user.count({ where: { ...live, role: "recruiter" } }),
      admins: await prisma.user.count({ where: { ...live, role: "admin" } }),
    });
    expect(res.body.jobs).toEqual({
      published: await prisma.job.count({ where: { status: "published" } }),
      total: await prisma.job.count(),
    });
    expect(Object.keys(res.body).sort()).toEqual(["companies", "emailUpdatesOff", "jobs", "pendingChangeRequests", "pendingCompanyRequests", "users"]);
    for (const value of Object.values(res.body.users)) expect(typeof value).toBe("number");
  }, T);

  test("disable → the team is signed out and refused, waiting recruiters are told; enable brings it back", async () => {
    const waiting = await mkJoinRequest("co-3");
    const joseph = await loginAs(app, "joseph@brewandbloom.in");
    const before = await prisma.user.findUnique({ where: { id: "u-admin-3" } });

    for (const body of [{ status: "disabled" }, { status: "disabled", reason: "no" }]) {
      const res = await patch("/api/super/companies/co-3/status", rhea, body);
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe("Give a reason of 5–300 characters.");
    }
    expect((await patch("/api/super/companies/co-3/status", rhea, { status: "deleted", reason: "Whatever it is." })).status).toBe(400);

    const res = await patch("/api/super/companies/co-3/status", rhea, { status: "disabled", reason: "Candidates reported fee requests." });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: "co-3", status: "disabled" });
    expect(res.body.disabledAt).toBeTruthy();

    // Every session of its people is over — and they are told why.
    for (const cookie of [farida, joseph]) {
      expect((await get("/api/auth/me", cookie)).status).toBe(401);
      expect((await get("/api/me/account-status", cookie)).body).toEqual({ status: "company-disabled" });
    }
    expect((await get("/api/admin/company", farida)).status).toBe(401);
    expect((await prisma.user.findUnique({ where: { id: "u-admin-3" } }))!.tokenVersion).toBe(before!.tokenVersion + 1);
    for (const email of ["farida@brewandbloom.in", "joseph@brewandbloom.in"]) {
      const login = await postLogin(app, email, DEMO_PASSWORD);
      expect(login.status).toBe(403);
      expect(login.body.error.code).toBe("company-disabled");
    }
    // Other companies are untouched.
    expect((await get("/api/auth/me", neha)).status).toBe(200);

    expect((await prisma.accessRequest.findUnique({ where: { id: waiting.req.id } }))!.status).toBe("expired");
    expect((await prisma.user.findUnique({ where: { id: waiting.user.id } }))!.deletedAt).toBeTruthy();
    expect((await mailsTo(waiting.user.email, "request-expired"))[0]!.text).toContain("so your request to join it was closed");
    const [mail] = await mailsTo("farida@brewandbloom.in", "company-disabled");
    expect(mail!.text).toContain("Candidates reported fee requests.");
    expect((await audits("company.disabled", "co-3")).length).toBe(1);

    // Disabling it again changes nothing (no second email, no second audit row).
    expect((await patch("/api/super/companies/co-3/status", rhea, { status: "disabled", reason: "Candidates reported fee requests." })).status).toBe(200);
    expect((await audits("company.disabled", "co-3")).length).toBe(1);
    expect((await mailsTo("farida@brewandbloom.in", "company-disabled")).length).toBe(1);

    const enabled = await patch("/api/super/companies/co-3/status", rhea, { status: "active" });
    expect(enabled.body).toMatchObject({ status: "active", disabledAt: null });
    farida = await loginAs(app, "farida@brewandbloom.in");
    expect((await get("/api/admin/company", farida)).status).toBe(200);
    expect((await audits("company.enabled", "co-3")).length).toBe(1);
    expect((await mailsTo("farida@brewandbloom.in", "company-enabled")).at(-1)!.subject).toBe("Brew & Bloom Cafe is enabled again");
    // Logged under its own kind (audit GB-008), not as a second "disabled" email.
    expect((await mailsTo("farida@brewandbloom.in", "company-disabled")).length).toBe(1);
  }, T);

  test("only an approved company can be disabled; an unknown id is a 404", async () => {
    const { company } = await mkCompany();
    const pending = await patch(`/api/super/companies/${company.id}/status`, rhea, { status: "disabled", reason: "Not reviewed yet." });
    expect(pending.status).toBe(409);
    expect(pending.body.error.message).toBe("Only an approved company can be disabled or enabled.");
    expect((await patch("/api/super/companies/co-5/status", rhea, { status: "active" })).status).toBe(409);
    expect((await patch("/api/super/companies/co-nope/status", rhea, { status: "active" })).status).toBe(404);
  }, T);

  test("a logo of a company that isn't live is shown to the super-admin only", async () => {
    const { company, admin } = await mkCompany();
    const logoKey = `logos/${company.id}/pending.webp`;
    await prisma.company.update({ where: { id: company.id }, data: { logoKey } });
    await fake.put(logoKey, mustFixture("logo", "L03_webp_512.webp"), "image/webp");
    await prisma.accessRequest.create({
      data: {
        id: newId("accessRequest"),
        kind: "company_registration",
        status: "pending",
        userId: admin.id,
        companyId: company.id,
        verifiedAt: new Date(),
        expiresAt: new Date(Date.now() + 5 * DAY),
      },
    });
    const listed = (await get("/api/super/requests", rhea)).body.find((r: { companyId: string }) => r.companyId === company.id);
    expect(listed.company.logoUrl).toBe(`/api/files/${logoKey}`);
    expect((await get(`/api/files/${logoKey}`, rhea)).status).toBe(302);
    expect((await get(`/api/files/${logoKey}`)).status).toBe(404);
    expect((await get(`/api/files/${logoKey}`, neha)).status).toBe(404);
  }, T);
});

// ------------------------------------------------------------ industries ---

describe("industries — managed by the super-admin", () => {
  test("add, rename, hide and offer again — each audited, names unique whatever the case", async () => {
    const list = await get("/api/super/industries", rhea);
    expect(list.body.length).toBe(20);
    expect(list.body.map((i: { order: number }) => i.order)).toEqual([...list.body.map((i: { order: number }) => i.order)].sort((a: number, b: number) => a - b));

    const added = await post("/api/super/industries", rhea, { name: "  Space Tech  " });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ name: "Space Tech", active: true, order: 20 });
    expect(added.body.id).toMatch(/^ind-/);
    expect((await audits("industry.added", added.body.id))[0]).toMatchObject({ companyId: null, actorRole: "superadmin", summary: 'Added the industry "Space Tech".' });

    const dup = await post("/api/super/industries", rhea, { name: "space TECH" });
    expect(dup.status).toBe(409);
    expect(dup.body.error.message).toBe('"space TECH" is already on the list.');
    for (const name of ["x", "y".repeat(61), "   "]) {
      const res = await post("/api/super/industries", rhea, { name });
      expect(res.status).toBe(400);
    }
    expect((await post("/api/super/industries", rhea, { name: "Retail & Fashion" })).status).toBe(409);

    const renamed = await patch(`/api/super/industries/${added.body.id}`, rhea, { name: "Space Technology" });
    expect(renamed.body).toMatchObject({ name: "Space Technology", active: true });
    // Renaming something to its own name (another case) is fine; to another's is not.
    expect((await patch(`/api/super/industries/${added.body.id}`, rhea, { name: "space technology" })).status).toBe(200);
    expect((await patch(`/api/super/industries/${added.body.id}`, rhea, { name: "Education & Training" })).status).toBe(409);
    expect((await patch("/api/super/industries/ind-nope", rhea, { active: false })).status).toBe(404);

    const offered = () => request(app).get("/api/lookups/signup").then((r) => r.body.industries.map((i: { id: string }) => i.id));
    expect(await offered()).toContain(added.body.id);
    const hidden = await patch(`/api/super/industries/${added.body.id}`, rhea, { active: false });
    expect(hidden.body.active).toBe(false);
    expect(await offered()).not.toContain(added.body.id);
    expect((await get("/api/super/industries", rhea)).body.some((i: { id: string }) => i.id === added.body.id)).toBe(true);
    expect((await audits("industry.updated", added.body.id)).at(-1)!.summary).toContain("(hidden from signup)");
    await patch(`/api/super/industries/${added.body.id}`, rhea, { active: true });
    expect(await offered()).toContain(added.body.id);
  }, T);

  test("a hidden industry stays on the company that uses it", async () => {
    await patch("/api/super/industries/it-software", rhea, { active: false });
    expect((await get("/api/admin/company", neha)).body).toMatchObject({ industryId: "it-software", industryName: "IT & Software" });
    // …and the admin can still save the profile with it.
    const saved = await patch("/api/admin/company", neha, {
      size: "11-50",
      industryId: "it-software",
      hqCity: "Bengaluru",
      foundedYear: 2024,
      about: "HireLens Labs builds hiring software for small teams of engineers and designers who care about fair hiring.",
    });
    expect(saved.status).toBe(200);
    await patch("/api/super/industries/it-software", rhea, { active: true });
  }, T);

  test("the same new name twice at the same moment: one row", async () => {
    const [a, b] = await Promise.all([
      post("/api/super/industries", rhea, { name: "Marine Services" }),
      post("/api/super/industries", rhea, { name: "marine services" }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await prisma.industry.count({ where: { nameKey: "marine services" } })).toBe(1);
  }, T);
});
