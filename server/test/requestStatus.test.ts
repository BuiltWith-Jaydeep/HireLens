// BUG-007 — POST /api/auth/request-status: the "awaiting approval" screen's
// live poll. The one-time ticket verify-email handed back is the only
// credential; nobody without it learns anything, and a decided answer can
// only ever be read once.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { setEmailTransport } from "../src/lib/email.js";
import { clearRateLimits, latestCode } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";

const app = createApp();
const T = DB_TIMEOUT;
const PASSWORD = "Mine#2026";
let n = 0;
const uid = () => `t${Date.now().toString(36)}${n++}`;

beforeAll(resetAndSeed, T);
beforeEach(async () => {
  setEmailTransport(null);
  await clearRateLimits();
});

const post = (path: string, body: object) => request(app).post(`/api/auth/${path}`).send(body);
const verify = (email: string, code: string, password = PASSWORD) => post("verify-email", { email, code, password });
const requestStatus = (ticket: unknown) => post("request-status", { ticket });

const ABOUT = "We weave and sell handloom textiles from Surat to shops across India, online and offline.";

const companyBody = (email: string, site: string, over: object = {}) => ({
  fullName: "Kiran Shah",
  email,
  mobile: "9876500001",
  password: PASSWORD,
  designation: "Founder",
  company: {
    name: `Loomcraft ${site}`,
    website: `https://${site}.example`,
    linkedInUrl: `https://www.linkedin.com/company/${site}`,
    industryId: "it-software",
    size: "11-50",
    hqCity: "Surat",
    about: ABOUT,
    foundedYear: 2019,
  },
  ...over,
});

const recruiterBody = (email: string, over: object = {}) => ({
  fullName: "Raj Mehta",
  email,
  mobile: "9876500002",
  password: PASSWORD,
  designation: "Recruiter",
  company: {
    name: "HireLens Labs",
    website: "https://careers.hirelens.com",
    linkedInUrl: "https://www.linkedin.com/company/hirelens-labs",
    industryId: "it-software",
    size: "11-50",
    hqCity: "Pune",
    about: "",
  },
  ...over,
});

/** A verified company registration, waiting for a HireLens super-admin. */
async function pendingCompanyRequest(): Promise<{ email: string; ticket: string; companyName: string; requestId: string }> {
  const site = uid();
  const email = `ceo@${site}.example`;
  await post("company-signup", companyBody(email, site));
  const done = await verify(email, await latestCode(email));
  expect(done.status).toBe(200);
  expect(done.body.outcome).toBe("awaiting-approval");
  const user = await prisma.user.findFirstOrThrow({ where: { email } });
  const req = await prisma.accessRequest.findFirstOrThrow({ where: { userId: user.id } });
  return { email, ticket: done.body.ticket as string, companyName: done.body.companyName as string, requestId: req.id };
}

describe("a pending request", () => {
  test("answers 'pending' right after the code is verified", async () => {
    const { ticket } = await pendingCompanyRequest();
    const res = await requestStatus(ticket);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "pending" });

    // Reading it again changes nothing: a pending answer never uses up the ticket.
    expect((await requestStatus(ticket)).body).toEqual({ status: "pending" });
  }, T);

  test("the ticket's hash is stored, never the ticket itself", async () => {
    const { ticket, requestId } = await pendingCompanyRequest();
    const row = await prisma.accessRequest.findUniqueOrThrow({ where: { id: requestId } });
    expect(row.statusTicketHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.statusTicketHash).not.toBe(ticket);
  }, T);
});

describe("a decided request", () => {
  test("approved: the ticket reveals it once, then stops working", async () => {
    const { ticket, requestId, companyName } = await pendingCompanyRequest();
    await prisma.accessRequest.update({
      where: { id: requestId },
      data: { status: "approved", reviewerId: "u-super-1", reviewedAt: new Date() },
    });

    const first = await requestStatus(ticket);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ status: "approved", companyName });

    // Read once: the ticket is cleared, so a copied link can't replay the decision.
    const row = await prisma.accessRequest.findUniqueOrThrow({ where: { id: requestId } });
    expect(row.statusTicketHash).toBeNull();
    expect((await requestStatus(ticket)).body).toEqual({ status: "pending" });
  }, T);

  test("rejected: same one-read rule", async () => {
    const { ticket, requestId, companyName } = await pendingCompanyRequest();
    await prisma.accessRequest.update({
      where: { id: requestId },
      data: { status: "rejected", reviewerId: "u-super-1", reviewedAt: new Date(), rejectionReason: "Could not verify the company." },
    });

    expect((await requestStatus(ticket)).body).toEqual({ status: "rejected", companyName });
    expect((await requestStatus(ticket)).body).toEqual({ status: "pending" });
  }, T);

  test("two reads at the same moment: only one ever sees the decision", async () => {
    const { ticket, requestId, companyName } = await pendingCompanyRequest();
    await prisma.accessRequest.update({ where: { id: requestId }, data: { status: "approved", reviewerId: "u-super-1", reviewedAt: new Date() } });

    const [a, b] = await Promise.all([requestStatus(ticket), requestStatus(ticket)]);
    const bodies = [a.body, b.body];
    expect(bodies.filter((body) => body.status === "approved")).toHaveLength(1);
    expect(bodies).toContainEqual({ status: "approved", companyName });
    expect(bodies).toContainEqual({ status: "pending" });
  }, T);
});

describe("nobody without the ticket learns anything", () => {
  test("an unknown, malformed or missing ticket answers exactly like a pending one", async () => {
    for (const ticket of ["f".repeat(64), "not-a-ticket", "' OR '1'='1", "../../etc/passwd"]) {
      expect((await requestStatus(ticket)).body).toEqual({ status: "pending" });
    }
    for (const ticket of [undefined, null, 12345, ["x"], ""]) {
      const res = await requestStatus(ticket);
      // Shape refusals (missing/empty) are still 400s from the schema; the
      // point is that none of them ever reveal a decision either way.
      expect([200, 400]).toContain(res.status);
      if (res.status === 200) expect(res.body).toEqual({ status: "pending" });
    }
  }, T);

  test("a recruiter-join request works the same way as a company registration", async () => {
    const email = `${uid()}@hirelens.com`;
    await post("recruiter-requests", recruiterBody(email));
    const done = await verify(email, await latestCode(email));
    expect(done.body.outcome).toBe("awaiting-approval");
    const ticket = done.body.ticket as string;

    expect((await requestStatus(ticket)).body).toEqual({ status: "pending" });

    const user = await prisma.user.findFirstOrThrow({ where: { email } });
    const req = await prisma.accessRequest.findFirstOrThrow({ where: { userId: user.id } });
    await prisma.accessRequest.update({ where: { id: req.id }, data: { status: "rejected", reviewerId: "u-admin-1", reviewedAt: new Date(), rejectionReason: "Not a match." } });

    expect((await requestStatus(ticket)).body).toEqual({ status: "rejected", companyName: "HireLens Labs" });
  }, T);

  test("a candidate signup (signed in at once) never gets a status ticket", async () => {
    const email = `${uid()}@example.com`;
    await post("signup", {
      firstName: "Neel",
      surname: "D'Souza",
      email,
      mobile: "9876543210",
      password: PASSWORD,
      location: "Surat",
      skills: ["React"],
    });
    const done = await verify(email, await latestCode(email));
    expect(done.body.outcome).toBe("signed-in");
    expect(await prisma.accessRequest.count({ where: { user: { email } } })).toBe(0);
  }, T);
});

describe("an expired request", () => {
  test("once swept, its ticket answers like any other unknown one", async () => {
    const { ticket, requestId } = await pendingCompanyRequest();
    await prisma.accessRequest.update({ where: { id: requestId }, data: { expiresAt: new Date(Date.now() - 1000) } });

    // The first call runs the sweep itself (requestStatus calls sweepExpired).
    expect((await requestStatus(ticket)).body).toEqual({ status: "pending" });
    const row = await prisma.accessRequest.findUniqueOrThrow({ where: { id: requestId } });
    expect(row.status).toBe("expired");
  }, T);
});
