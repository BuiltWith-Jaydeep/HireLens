// Cloudflare Turnstile. B7: the three signups and "send code" — the routes
// that make HireLens send an email to an address nobody has proved yet.
// B17: forgot password. B18: login after three wrong tries, and the hidden gate.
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

type HumanChecker = (token: unknown, ip: string) => Promise<boolean>;
let checker: HumanChecker | undefined;

/** Tests swap in their own answer; `undefined` puts the real check back. */
export function setHumanChecker(next: HumanChecker | undefined): void {
  checker = next;
}

/** Did a person send this? Tests never reach Cloudflare: there every token passes
 *  unless a test installed its own checker. */
export function isHuman(token: unknown, ip: string): Promise<boolean> {
  if (checker) return checker(token, ip);
  if (config.isTest) return Promise.resolve(true);
  return turnstilePasses(token, ip);
}

/** Refuses a request whose body has no valid `turnstileToken`. */
export const requireHuman: RequestHandler = async (req, _res, next) => {
  const token = (req.body as { turnstileToken?: unknown } | undefined)?.turnstileToken;
  if (!(await isHuman(token, clientIp(req)))) throw notHuman();
  next();
};
