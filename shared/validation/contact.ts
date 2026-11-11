// POST /api/contact — the public contact form (Phase 9). One schema for the
// browser and the server. Everything is plain text: the server never treats any
// of it as markup, a formula or a query. Unknown keys are refused.
import { z } from "zod";
import { CONTROL_EXCEPT_NEWLINES } from "./signup.js";
import { PERSON_NAME_MESSAGE, isPersonName } from "./names.js";

export const CONTACT_TOPICS = ["account", "company", "feedback", "bug", "other"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];
export const CONTACT_TOPIC_LABELS: Record<ContactTopic, string> = {
  account: "Account help",
  company: "Company signup",
  feedback: "Feedback",
  bug: "Bug report",
  other: "Other",
};

export const CONTACT_NAME_MAX = 80;
export const CONTACT_EMAIL_MAX = 254;
export const CONTACT_MESSAGE_MIN = 10;
export const CONTACT_MESSAGE_MAX = 2000;
/** The most a body may weigh on the wire. The fields above add up to far less. */
export const CONTACT_BODY_MAX_BYTES = 8 * 1024;

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
// Characters that make a line invisible or reorder it (zero-width, bidi overrides).
const HIDDEN = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/;

export const contactSchema = z
  .object({
    name: z
      .string({ error: "Enter your name." })
      .trim()
      .min(1, "Enter your name.")
      .max(CONTACT_NAME_MAX, "That name is too long.")
      .refine(isPersonName, PERSON_NAME_MESSAGE),
    email: z
      .string({ error: "Enter your email address." })
      .trim()
      .toLowerCase()
      .min(1, "Enter your email address.")
      .max(CONTACT_EMAIL_MAX, "That email address is too long.")
      .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address.")
      .refine((v) => !CONTROL.test(v) && !HIDDEN.test(v), "Enter a valid email address."),
    topic: z.enum(CONTACT_TOPICS, { error: "Choose what this is about." }),
    message: z
      .string({ error: "Write your message." })
      .trim()
      .min(CONTACT_MESSAGE_MIN, `Write at least ${CONTACT_MESSAGE_MIN} characters.`)
      .max(CONTACT_MESSAGE_MAX, `Keep it to ${CONTACT_MESSAGE_MAX} characters.`)
      .refine((v) => !CONTROL_EXCEPT_NEWLINES.test(v) && !HIDDEN.test(v), "That contains characters we can't accept."),
    /** The honeypot: a real visitor never sees or fills it. */
    website: z.string().max(200).optional(),
    turnstileToken: z.string().max(4000).optional(),
  })
  .strict();

export type ContactBody = z.infer<typeof contactSchema>;
