// "View in browser" (B15): an animated copy of an email that holds no code and
// no person's name — the capacity notice and the closing report, as a job
// title and counts.
//
// The link carries the numbers themselves, signed with the server's secret and
// good for 24 hours. Nothing is looked up when it is opened, so it can't be
// turned into a way to read anything else; and it is not a session — the
// signature is made for this purpose only, so it can't be used to sign in.
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config } from "../config.js";
import { HttpError } from "./errors.js";

export const EMAIL_VIEW_HOURS = 24;

const count = z.number().int().min(0).max(10_000_000);
const viewSchema = z
  .object({
    kind: z.enum(["capacity-reached", "job-closed"]),
    title: z.string().min(1).max(200),
    meter: z.object({ label: z.string().max(60), value: count, of: count }).strict().optional(),
    split: z
      .object({ title: z.string().max(80), parts: z.array(z.object({ label: z.string().max(40), value: count }).strict()).max(8) })
      .strict()
      .optional(),
    table: z
      .object({ title: z.string().max(80), rows: z.array(z.object({ label: z.string().max(80), value: z.string().max(12) }).strict()).max(30) })
      .strict()
      .optional(),
  })
  .strict();
export type EmailView = z.infer<typeof viewSchema>;

const sign = (body: string) => createHmac("sha256", config.jwtSecret).update(`email-view:${body}`).digest("base64url");

/** The address of the web copy, for the email's footer. */
export function webViewUrl(view: EmailView, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ v: view, exp: now + EMAIL_VIEW_HOURS * 3_600_000 })).toString("base64url");
  return `${config.email.linkBase}/#/email/${body}.${sign(body)}`;
}

const gone = () => new HttpError(404, "This link has expired.", "Open HireLens to see the latest numbers.");

/** What a link shows — or 404 for a link that is old, changed or made up. */
export function readEmailView(token: string, now = Date.now()): EmailView {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined || token.length > 6000) throw gone();
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw gone();
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { v?: unknown; exp?: unknown };
    if (typeof parsed.exp !== "number" || parsed.exp < now) throw gone();
    return viewSchema.parse(parsed.v);
  } catch {
    throw gone();
  }
}
