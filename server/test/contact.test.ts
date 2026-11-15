// Phase 9 — POST /api/contact: the public contact form. Saved to the database
// first, copied to the Google Sheet after; every limit, the robot check, the
// honeypot, the strict body and the formula guard are checked here. The real
// Google is never called: the sender and the Turnstile answer are swapped in.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import request from "supertest";
import { CONTACT_BODY_MAX_BYTES } from "@shared/validation/contact.js";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { backgroundSettled } from "../src/lib/background.js";
import { appendRow, neutralise, setSheetSender } from "../src/lib/sheets.js";
import { CONTACT_ALL_RULE, CONTACT_EMAIL_RULE, CONTACT_IP_RULE, limitKey } from "../src/lib/rateLimit.js";
import { setHumanChecker } from "../src/lib/turnstile.js";
import { CONTACT_KEEP_DAYS, sweepContact } from "../src/services/contact.js";
import { clearRateLimits } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";

const app = createApp();
const T = DB_TIMEOUT;
let n = 0;
const body = (over: object = {}) => ({
  name: "Riya Shah",
  email: `riya${Date.now().toString(36)}${n++}@example.com`,
  topic: "feedback",
  message: "The board is lovely, but I could not find where to see my notes.",
  turnstileToken: "ok",
  ...over,
});
const send = (b: object) => request(app).post("/api/contact").send(b);

let rows: string[][] = [];
beforeAll(resetAndSeed, T);
beforeEach(async () => {
  setHumanChecker(undefined);
  setSheetSender(async (row) => {
    rows.push(row);
  });
  rows = [];
  await clearRateLimits();
  await prisma.contactMessage.deleteMany();
});
afterAll(() => {
  setSheetSender(undefined);
  setHumanChecker(undefined);
});

describe("POST /api/contact", () => {
  test("saves the message, then copies it to the sheet", async () => {
    const b = body();
    const res = await send(b);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true });
    await backgroundSettled();
    const saved = await prisma.contactMessage.findFirstOrThrow({ where: { email: b.email } });
    expect(saved).toMatchObject({ name: "Riya Shah", topic: "feedback", message: b.message });
    expect(saved.sheetSentAt).not.toBeNull();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.slice(1)).toEqual(["Riya Shah", b.email, "Feedback", b.message]); // no database id: the sheet numbers the row (BUG-009)
  }, T);

  test("a failed sheet copy keeps the message waiting and the daily sweep copies it later", async () => {
    setSheetSender(async () => {
      throw new Error("Google is down");
    });
    const b = body();
    expect((await send(b)).status).toBe(201);
    await backgroundSettled();
    const waiting = await prisma.contactMessage.findFirstOrThrow({ where: { email: b.email } });
    expect(waiting.sheetSentAt).toBeNull();
    expect(waiting.sheetTries).toBe(1);

    setSheetSender(async (row) => {
      rows.push(row);
    });
    const done = await sweepContact(new Date(), Date.now() + 60_000);
    expect(done.copied).toBe(1);
    expect((await prisma.contactMessage.findUniqueOrThrow({ where: { id: waiting.id } })).sheetSentAt).not.toBeNull();
    expect(rows).toHaveLength(1);
  }, T);

  test("the sweep forgets rows that reached the sheet long ago, and only those", async () => {
    const old = new Date(Date.now() - (CONTACT_KEEP_DAYS + 1) * 86_400_000);
    const make = (over: object) => prisma.contactMessage.create({ data: { name: "A", email: "a@b.co", topic: "other", message: "0123456789", ...over } });
    const gone = await make({ sheetSentAt: old });
    const recent = await make({ sheetSentAt: new Date() });
    const waiting = await make({ createdAt: old });
    await sweepContact(new Date(), Date.now() + 60_000);
    const left = (await prisma.contactMessage.findMany()).map((r) => r.id);
    expect(left).not.toContain(gone.id);
    expect(left).toContain(recent.id);
    expect(left).toContain(waiting.id);
  }, T);

  test("a double click saves one message", async () => {
    const b = body();
    expect((await send(b)).status).toBe(201);
    expect((await send(b)).status).toBe(201);
    expect(await prisma.contactMessage.count({ where: { email: b.email } })).toBe(1);
  }, T);

  test("text that looks like markup or a formula is stored as typed and only neutralised for the sheet", async () => {
    const message = '=HYPERLINK("http://evil.example","click") <script>alert(1)</script> \'; DROP TABLE "User"; --';
    const b = body({ message });
    expect((await send(b)).status).toBe(201);
    await backgroundSettled();
    expect((await prisma.contactMessage.findFirstOrThrow({ where: { email: b.email } })).message).toBe(message);
    expect(rows[0]![4]).toBe(`'${message}`);
    expect(await prisma.user.count()).toBeGreaterThan(0);
  }, T);

  test("refuses a body the schema doesn't know, with a field named in the answer", async () => {
    for (const bad of [
      body({ role: "admin" }),
      body({ name: "" }),
      body({ name: "R2D2<script>" }),
      body({ email: "not-an-email" }),
      body({ topic: "spam" }),
      body({ message: "short" }),
      body({ message: "x".repeat(2001) }),
      body({ message: "hello there friend\u0000 with a NUL" }),
      body({ message: "hello there friend‮ reversed" }),
      body({ name: 42 }),
    ]) {
      const res = await send(bad);
      expect(res.status, JSON.stringify(bad).slice(0, 80)).toBe(400);
    }
    expect(await prisma.contactMessage.count()).toBe(0);
  }, T);

  test("a body over 8 KB is refused before it is read", async () => {
    const res = await send(body({ message: "y".repeat(CONTACT_BODY_MAX_BYTES + 100) }));
    expect(res.status).toBe(413);
    expect(await prisma.contactMessage.count()).toBe(0);
  }, T);

  test("the hidden field: answered as a success, nothing kept, nothing counted", async () => {
    const res = await send(body({ website: "https://spam.example" }));
    expect(res.status).toBe(201);
    expect(await prisma.contactMessage.count()).toBe(0);
    expect(rows).toHaveLength(0);
    expect(await prisma.rateLimit.count({ where: { key: { startsWith: "contact:" } } })).toBe(0);
  }, T);

  test("no robot confirmation: refused, nothing kept, nothing counted against the limits", async () => {
    setHumanChecker(async () => false);
    const res = await send(body());
    expect(res.status).toBe(400);
    expect(await prisma.contactMessage.count()).toBe(0);
    expect(await prisma.rateLimit.count({ where: { key: { startsWith: "contact:" } } })).toBe(0);
  }, T);

  test("an address may send 5 an hour: the sixth is turned away with Retry-After", async () => {
    for (let i = 0; i < CONTACT_IP_RULE.limit; i++) expect((await send(body())).status).toBe(201);
    const res = await send(body());
    expect(res.status).toBe(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    expect(await prisma.contactMessage.count()).toBe(CONTACT_IP_RULE.limit);
  }, T);

  test("one email may send 3 a day, from any address", async () => {
    const email = "same@example.com";
    for (let i = 0; i < CONTACT_EMAIL_RULE.limit; i++) {
      expect((await send(body({ email, message: `Message number ${i} to the team.` }))).status).toBe(201);
    }
    expect((await send(body({ email, message: "One more, a different one." }))).status).toBe(429);
  }, T);

  test("200 a day in all: once that is used up, everyone waits", async () => {
    await prisma.rateLimit.create({
      data: { key: limitKey.contactAll(), count: CONTACT_ALL_RULE.limit - 1, windowStart: new Date() },
    });
    expect((await send(body())).status).toBe(201);
    expect((await send(body())).status).toBe(429);
  }, T);

  test("with no sheet configured the message is still kept and waits", async () => {
    setSheetSender(undefined);
    expect(config.contactSheet).toBeNull();
    const b = body();
    expect((await send(b)).status).toBe(201);
    await backgroundSettled();
    expect((await prisma.contactMessage.findFirstOrThrow({ where: { email: b.email } })).sheetSentAt).toBeNull();
  }, T);
});

describe("the sheet writer", () => {
  test("neutralise: anything a spreadsheet could run gets a leading apostrophe, plain text is left alone", () => {
    for (const hot of ["=1+1", "+44 123", "-2+3", "@SUM(A1)", "|calc", "%x", "  =cmd", "\t=cmd"]) {
      expect(neutralise(hot).startsWith("'"), hot).toBe(true);
    }
    expect(neutralise("Hello, = fine inside")).toBe("Hello, = fine inside");
    expect(neutralise("bell\u0007control")).toBe("bellcontrol");
  });

  test("appendRow signs in with the service account, then appends RAW rows to its sheet", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const before = config.contactSheet;
    config.contactSheet = { id: "SHEET123", email: "bot@project.iam.gserviceaccount.com", key: pem };
    setSheetSender(undefined);
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return url.includes("oauth2")
        ? new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 })
        : new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    try {
      await appendRow(["a", "=evil()"], fake);
      expect(calls).toHaveLength(2); // no row reported back → no numbering call
      expect(String(calls[1]!.url)).toContain("/spreadsheets/SHEET123/values/");
      expect(String(calls[1]!.url)).toContain("valueInputOption=RAW");
      expect((calls[1]!.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
      expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ values: [["a", "'=evil()"]] });
    } finally {
      config.contactSheet = before;
    }
  });

  test("the row is numbered from the row Google used: row 5 is message 4 (BUG-009)", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const before = config.contactSheet;
    config.contactSheet = { id: "SHEET123", email: "bot@project.iam.gserviceaccount.com", key: pem };
    setSheetSender(undefined);
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.includes("oauth2")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
      if (init.method === "PUT") return new Response("{}", { status: 200 });
      return new Response(JSON.stringify({ updates: { updatedRange: "Messages!A5:F5" } }), { status: 200 });
    }) as unknown as typeof fetch;
    try {
      await appendRow(["a", "b"], fake);
      const put = calls.find((c) => c.init.method === "PUT")!;
      expect(decodeURIComponent(put.url)).toContain("Messages!F5");
      expect(JSON.parse(String(put.init.body))).toEqual({ values: [[4]] });
    } finally {
      config.contactSheet = before;
    }
  });
});
