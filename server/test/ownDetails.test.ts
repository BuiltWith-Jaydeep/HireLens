// BUG batch 2026-10-18: nothing typed in a form is lost, and people can fix
// their own details. A candidate's first name and surname are kept apart; a
// candidate edits their name and a company admin their name, mobile and
// designation on the Account page; every form stores the same 10-digit mobile;
// the field rules of BUG-011 hold on the server too.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { setEmailTransport } from "../src/lib/email.js";
import { clearRateLimits, loginAs, mkLoginUser, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";

const app = createApp();
const T = DB_TIMEOUT;
let amit: string; // recruiter of co-1
let neha: string; // admin of co-1
let n = 0;
const email = () => `own${Date.now().toString(36)}${n++}@example.com`;

beforeAll(async () => {
  await resetAndSeed();
  await clearRateLimits();
  amit = await loginAs(app, "amit@hirelens.com");
  neha = await loginAs(app, "neha@hirelens.com");
}, T);

beforeEach(async () => {
  setEmailTransport(null);
  await clearRateLimits();
});

async function candidateCookie(name = "Asha Patel") {
  const user = await mkLoginUser({ name, email: email() });
  return { user, cookie: await sessionCookieOf(user.id) };
}

describe("a candidate's name parts", () => {
  test("signup keeps first name and surname as typed", async () => {
    const to = email();
    const res = await request(app)
      .post("/api/auth/signup")
      .send({ firstName: "Neel", surname: "Shah", email: to, mobile: "9876543210", password: "Mine#2026", location: "Surat", skills: ["React"] });
    expect(res.status).toBe(201);
    const user = await prisma.user.findFirstOrThrow({ where: { email: to } });
    expect([user.name, user.firstName, user.surname]).toEqual(["Neel Shah", "Neel", "Shah"]);
  }, T);

  test("PATCH /api/me/name changes both parts and the joined name, and answers a fresh session", async () => {
    const { user, cookie } = await candidateCookie();
    const res = await request(app).patch("/api/me/name").set("Cookie", cookie).send({ firstName: " Asha ", surname: "D'Souza" });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: "Asha D'Souza", firstName: "Asha", surname: "D'Souza" });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect([row.name, row.firstName, row.surname]).toEqual(["Asha D'Souza", "Asha", "D'Souza"]);
    // The audit log never holds candidate data.
    expect(await prisma.auditLog.count({ where: { targetId: user.id } })).toBe(0);
  }, T);

  test("a name with digits is refused; only candidates may use it", async () => {
    const { cookie } = await candidateCookie();
    expect((await request(app).patch("/api/me/name").set("Cookie", cookie).send({ firstName: "Asha1", surname: "Rao" })).status).toBe(400);
    expect((await request(app).patch("/api/me/name").set("Cookie", amit).send({ firstName: "Amit", surname: "K" })).status).toBe(403);
  }, T);
});

describe("an admin's own details", () => {
  test("PATCH /api/me/details saves name, the 10-digit mobile and designation, audited", async () => {
    const res = await request(app)
      .patch("/api/me/details")
      .set("Cookie", neha)
      .send({ name: "Neha Kapoor", phone: "+91 98765-43210", designation: "Director" });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: "Neha Kapoor", phone: "9876543210", designation: "Director" });
    const entry = await prisma.auditLog.findFirst({ where: { action: "user.details-updated", targetId: res.body.user.id } });
    expect(entry?.companyId).toBe(res.body.user.companyId);
  }, T);

  test("a bad mobile or a designation off the list is refused; recruiters can't", async () => {
    const send = (cookie: string, body: object) => request(app).patch("/api/me/details").set("Cookie", cookie).send(body);
    expect((await send(neha, { name: "Neha Kapoor", phone: "12345", designation: "Director" })).status).toBe(400);
    expect((await send(neha, { name: "Neha Kapoor", phone: "9876543210", designation: "5656" })).status).toBe(400);
    expect((await send(amit, { name: "Amit", phone: "9876543210", designation: "Director" })).status).toBe(403);
  }, T);
});

describe("one mobile format, and BUG-011 field rules on the server", () => {
  test("the profile stores the same 10 digits as signup and refuses what isn't a mobile", async () => {
    const { user, cookie } = await candidateCookie();
    const patch = (phone: string) => request(app).patch("/api/me/profile").set("Cookie", cookie).send({ phone, skills: [] });
    expect((await patch("+91 98765 43210")).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).phone).toBe("9876543210");
    expect((await patch("12345")).status).toBe(400);
  }, T);

  test("the profile refuses a number-only headline, a symbol-only skill and a digits-only location", async () => {
    const { cookie } = await candidateCookie();
    const patch = (body: object) => request(app).patch("/api/me/profile").set("Cookie", cookie).send({ skills: [], ...body });
    expect((await patch({ headline: "5656" })).status).toBe(400);
    expect((await patch({ skills: ["!!!"] })).status).toBe(400);
    expect((await patch({ location: "411001" })).status).toBe(400);
    expect((await patch({ headline: "Level 2 Support", skills: ["C#"], location: "Navi Mumbai" })).status).toBe(200);
  }, T);

  test("a recruiter's designation needs letters; the mobile is stored as 10 digits", async () => {
    const create = (designation: string) =>
      request(app).post("/api/admin/recruiters").set("Cookie", neha).send({ name: "Ravi Iyer", email: email(), designation, phone: "+91 98765 43210" });
    expect((await create("5656")).status).toBe(400);
    const ok = await create("Talent Partner 2");
    expect(ok.status).toBe(201);
    const row = await prisma.user.findFirstOrThrow({ where: { name: "Ravi Iyer" }, orderBy: { createdAt: "desc" } });
    expect(row.phone).toBe("9876543210");
  }, T);
});
