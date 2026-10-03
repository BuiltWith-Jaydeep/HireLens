// Cloudflare Turnstile (B7: the three signups and "send code" — the routes
// that make HireLens send an email to an address nobody has proved yet).
// The browser's widget gives a one-time token; only Cloudflare can say whether
// it is real. Anything but a clear "yes" is a refusal.
import type { RequestHandler } from "express";
import { config } from "../config.js";
import { HttpError } from "./errors.js";
import { clientIp } from "./rateLimit.js";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const notHuman = () =>
  new HttpError(400, "We couldn't confirm you're not a robot.", "Refresh the page and try again.");

/** True only when Cloudflare confirms the token. */
export async function turnstilePasses(
  token: unknown,
  ip: string,
  secret: string | null = config.turnstileSecret,
  post: typeof fetch = fetch
): Promise<boolean> {
  if (!secret || typeof token !== "string" || token.length === 0 || token.length > 4000) return false;
  try {
    const res = await post(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    return ((await res.json()) as { success?: unknown }).success === true;
  } catch {
    return false;
  }
}

/** Refuses a request whose body has no valid `turnstileToken`. Skipped only in tests. */
export const requireHuman: RequestHandler = async (req, _res, next) => {
  if (config.isTest) return next();
  const token = (req.body as { turnstileToken?: unknown } | undefined)?.turnstileToken;
  if (!(await turnstilePasses(token, clientIp(req)))) throw notHuman();
  next();
};
