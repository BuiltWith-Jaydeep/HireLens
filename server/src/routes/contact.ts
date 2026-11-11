// POST /api/contact — the public contact form (Phase 9, no session).
// In order: (the app) same-origin + JSON-only, an 8 KB body cap, the strict
// schema (unknown keys refused), a silent drop for the honeypot, the flood limit,
// Cloudflare Turnstile, the contact limits (5/h per address, 3/day per email,
// 200/day in all), then saved and copied to the Sheet. Every field is plain text.
import { Router, type RequestHandler } from "express";
import { CONTACT_BODY_MAX_BYTES, contactSchema, type ContactBody } from "@shared/validation/contact.js";
import { HttpError } from "../lib/errors.js";
import { CONTACT_ALL_RULE, CONTACT_EMAIL_RULE, CONTACT_IP_RULE, clientIp, limitKey, spend } from "../lib/rateLimit.js";
import { requireHuman } from "../lib/turnstile.js";
import { publicWriteLimit } from "../middleware/publicWriteLimit.js";
import { validate } from "../middleware/validate.js";
import { saveContact } from "../services/contact.js";

export const contactRouter = Router();

const smallBody: RequestHandler = (req, _res, next) => {
  const declared = Number(req.headers["content-length"] ?? 0);
  if (declared > CONTACT_BODY_MAX_BYTES) throw new HttpError(413, "That message is too large.", "Shorten it and try again.");
  next();
};

/** A bot filled the field no person can see: answer as if it worked and keep nothing. */
const honeypot: RequestHandler = (req, res, next) => {
  const trap = (req.body as ContactBody).website;
  if (typeof trap === "string" && trap.trim() !== "") {
    res.status(201).json({ ok: true });
    return;
  }
  next();
};

contactRouter.post("/", smallBody, publicWriteLimit, validate({ body: contactSchema }), honeypot, requireHuman, async (req, res) => {
  const body = req.body as ContactBody;
  await spend(
    [
      [limitKey.contactIp(clientIp(req)), CONTACT_IP_RULE],
      [limitKey.contactEmail(body.email), CONTACT_EMAIL_RULE],
      [limitKey.contactAll(), CONTACT_ALL_RULE],
    ],
    () => new HttpError(429, "Too many messages for now.", "Try again in a little while, or message us on Instagram.")
  );
  await saveContact(body);
  res.status(201).json({ ok: true });
});
