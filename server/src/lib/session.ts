// The session: a signed JWT in an httpOnly cookie (phases.md B5).
//
// The token only says WHO is asking and which `tokenVersion` it was issued
// for. Role, company and status are read from the database on every request
// (middleware/requireAuth.ts) — a claim in the token is never trusted alone.
import type { CookieOptions, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "@shared/types/index.js";
import { config } from "../config.js";

export const SESSION_COOKIE = "hl_session";

const ISSUER = "hirelens";
const AUDIENCE = "hirelens-web";
// Pinned: the token's own header never chooses the algorithm ("alg: none").
const ALGORITHM = "HS256" as const;

export interface SessionClaims {
  /** User id. */
  sub: string;
  role: Role;
  companyId: string | null;
  /** The user's tokenVersion when the session was issued. */
  tv: number;
  /** false = "Remember me" was left unticked at login (B18): the cookie has no
   *  lifetime of its own, so the browser drops it when it closes. */
  remember?: boolean | undefined;
}

export function signSession(claims: SessionClaims): string {
  const { sub, remember, ...rest } = claims;
  return jwt.sign(remember === false ? { ...rest, rm: false } : rest, config.jwtSecret, {
    algorithm: ALGORITHM,
    subject: sub,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: config.sessionTtlSeconds,
  });
}

/** The claims of a genuine token, or null for anything else (never throws). */
export function readSession(token: unknown, options: { ignoreExpiration?: boolean } = {}): SessionClaims | null {
  if (typeof token !== "string" || token === "") return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: AUDIENCE,
      ignoreExpiration: options.ignoreExpiration === true,
    });
    if (typeof payload === "string") return null;
    const { sub, tv } = payload as { sub?: unknown; tv?: unknown };
    if (typeof sub !== "string" || sub === "" || typeof tv !== "number" || !Number.isInteger(tv)) return null;
    const { role, companyId } = payload as { role: Role; companyId: string | null };
    const remember = (payload as { rm?: unknown }).rm !== false;
    return { sub, role, companyId: companyId ?? null, tv, remember };
  } catch {
    return null;
  }
}

export function sessionFromRequest(req: Request, options?: { ignoreExpiration?: boolean }): SessionClaims | null {
  return readSession((req.cookies as Record<string, unknown> | undefined)?.[SESSION_COOKIE], options);
}

/** One definition, so the cookie is cleared with the attributes it was set with. */
function cookieOptions(): CookieOptions {
  return { httpOnly: true, sameSite: "lax", secure: config.secureCookies, path: "/" };
}

/** BUG-005: a plain "someone is signed in here" flag the browser can read. It holds
 *  nothing (no id, no role, no token) — the client only uses it to skip the
 *  "who am I?" call, and its 401 in the console, when nobody has signed in. */
export const SESSION_HINT_COOKIE = "hl_in";

export function setSessionCookie(res: Response, claims: SessionClaims): void {
  // The token inside expires after a day either way; only the cookie's own lifetime differs.
  const lifetime = claims.remember === false ? {} : { maxAge: config.sessionTtlSeconds * 1000 };
  res.cookie(SESSION_COOKIE, signSession(claims), { ...cookieOptions(), ...lifetime });
  res.cookie(SESSION_HINT_COOKIE, "1", { ...cookieOptions(), httpOnly: false, ...lifetime });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
  res.clearCookie(SESSION_HINT_COOKIE, { ...cookieOptions(), httpOnly: false });
}
