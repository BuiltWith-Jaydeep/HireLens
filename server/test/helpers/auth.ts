// Helpers for the auth route tests (phases.md B5).
import bcrypt from "bcryptjs";
import type { Express } from "express";
import request from "supertest";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { SESSION_COOKIE, signSession } from "../../src/lib/session.js";
import { mkUser, prisma } from "./factory.js";

/** The one password of every seeded demo account (server/.env). */
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "";

/** The password of accounts a test creates. Cost 4: a fast comparison. */
export const TEST_PASSWORD = "Test#Pass1";
export const TEST_PASSWORD_HASH = bcrypt.hashSync(TEST_PASSWORD, 4);

/** A user who can log in with TEST_PASSWORD (active and verified unless overridden). */
export function mkLoginUser(over: Partial<Prisma.UserUncheckedCreateInput> = {}) {
  return mkUser({ passwordHash: TEST_PASSWORD_HASH, emailVerifiedAt: new Date(), ...over });
}

export function postLogin(app: Express, email: string, password: string) {
  return request(app).post("/api/auth/login").send({ email, password });
}

/** The raw Set-Cookie line of the session cookie, if the response set one. */
export function sessionSetCookie(res: request.Response): string | undefined {
  const header = res.headers["set-cookie"] as unknown as string[] | string | undefined;
  const lines = Array.isArray(header) ? header : header ? [header] : [];
  return lines.find((line) => line.startsWith(`${SESSION_COOKIE}=`));
}

/** "hl_session=<token>" — ready for `.set("Cookie", …)`. */
export function cookieOf(res: request.Response): string {
  const line = sessionSetCookie(res);
  if (!line) throw new Error(`no session cookie in the response (${res.status} ${JSON.stringify(res.body)})`);
  return line.split(";")[0]!;
}

export const tokenOf = (cookie: string) => cookie.slice(SESSION_COOKIE.length + 1);
export const cookieFor = (token: string) => `${SESSION_COOKIE}=${token}`;

/** Log in and return the session cookie (fails the test when login is refused). */
export async function loginAs(app: Express, email: string, password = DEMO_PASSWORD): Promise<string> {
  const res = await postLogin(app, email, password);
  if (res.status !== 200) throw new Error(`login as ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return cookieOf(res);
}

/** A valid session cookie for this user, minted without a login — the only
 *  way to act as the super-admin in a test that isn't about the gate. */
export async function sessionCookieOf(userId: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return cookieFor(signSession({ sub: user.id, role: user.role, companyId: user.companyId, tv: user.tokenVersion }));
}

/** The 6-digit code in the newest email recorded for `to` (EmailLog — nothing is sent). */
export async function latestCode(to: string): Promise<string> {
  const mail = await prisma.emailLog.findFirst({ where: { to }, orderBy: { createdAt: "desc" } });
  const code = mail?.subject.match(/(\d{6})/)?.[1];
  if (!code) throw new Error(`no code emailed to ${to}`);
  return code;
}

/** Every test file shares one address (127.0.0.1): start each test with no counters. */
export async function clearRateLimits(): Promise<void> {
  await prisma.rateLimit.deleteMany({});
}

/** Each response must be free of anything secret or internal. */
export function expectNoSecrets(body: unknown): void {
  const text = JSON.stringify(body);
  for (const word of ["passwordHash", "tokenVersion", "$2a$", "$2b$", "codeHash"]) {
    if (text.includes(word)) throw new Error(`the response leaks "${word}": ${text}`);
  }
}
