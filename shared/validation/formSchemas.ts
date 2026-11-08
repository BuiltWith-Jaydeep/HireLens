// Zod schemas for the remaining app forms (evaluation, create-recruiter,
// profile, apply). Auth schemas already live in features/auth and are not
// touched.

import { z } from "zod";
import { MAX_EXPECTED_SALARY, NOTE_MAX_LENGTH } from "../types/index.js";
import { ADMIN_DESIGNATIONS } from "../types/company.js";
import { DESIGNATION_MESSAGE, JOB_TITLE_MESSAGE, LABEL_MESSAGE, MOBILE_MESSAGE, PLACE_MESSAGE, indianMobile, isLabel, isMobileOrEmpty, isPlace, isTitle } from "./fieldRules.js";
import { PERSON_NAME_MESSAGE, isPersonName } from "./names.js";
import { candidateDetailsShape } from "./signup.js";

/** Recruiter's score + note on a candidate. */
export const evaluationSchema = z.object({
  score: z
    .number({ message: "Give a score from 1 to 10." })
    .min(1, "The lowest score is 1.")
    .max(10, "The highest score is 10."),
  note: z
    .string()
    .trim()
    .min(10, "Add a note of at least 10 characters so the decision is traceable.")
    .max(NOTE_MAX_LENGTH, `Keep the note under ${NOTE_MAX_LENGTH} characters.`),
});
export type EvaluationFormValues = z.infer<typeof evaluationSchema>;

/** A company admin creates/edits a recruiter of THEIR company. The company
 *  is never typed here — it is always the admin's own (S12). */
export const createRecruiterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter the recruiter's full name.")
    .max(60, "That name looks too long.")
    .refine(isPersonName, PERSON_NAME_MESSAGE),
  email: z
    .string()
    .trim()
    .min(1, "Enter a work email address.")
    .email("That doesn't look like a valid email address."),
  designation: z.string().trim().max(60, "Keep the designation under 60 characters.").refine(isTitle, DESIGNATION_MESSAGE),
  // Forgiving (Rule 7.6): dashes, spaces, +91 are fine — an Indian mobile is needed.
  phone: z.string().trim().refine(isMobileOrEmpty, MOBILE_MESSAGE),
});
export type CreateRecruiterValues = z.infer<typeof createRecruiterSchema>;

/** Candidate profile. Phone is forgiving — any separators are accepted. */
export const profileSchema = z.object({
  headline: z
    .string()
    .trim()
    .max(80, "Keep your headline under 80 characters.")
    .refine(isTitle, JOB_TITLE_MESSAGE)
    .optional()
    .or(z.literal("")),
  location: z.string().trim().max(60, "That location looks too long.").refine(isPlace, PLACE_MESSAGE).optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .refine(isMobileOrEmpty, MOBILE_MESSAGE)
    .optional()
    .or(z.literal("")),
  skills: z.array(z.string().refine(isLabel, LABEL_MESSAGE)).max(20, "You can list up to 20 skills."),
  linkedIn: z
    .string()
    .trim()
    .url("Enter a full URL, starting with https://")
    .optional()
    .or(z.literal("")),
  portfolio: z
    .string()
    .trim()
    .url("Enter a full URL, starting with https://")
    .optional()
    .or(z.literal("")),
  // The six signup details (B19, D4), as the form holds them: text, "" = not given.
  fatherName: z
    .string()
    .trim()
    .max(80, "Keep it under 80 characters.")
    .refine((v) => v === "" || isPersonName(v), PERSON_NAME_MESSAGE)
    .optional(),
  experienceLevel: z.enum(["fresher", "1-2", "3-5", "5+"]).or(z.literal("")).optional(),
  preferredLocation: z.string().trim().max(120, "That location looks too long.").refine(isPlace, PLACE_MESSAGE).optional(),
  expectedSalary: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= MAX_EXPECTED_SALARY), "Enter whole rupees a year, up to ₹1,00,00,000.")
    .optional(),
  workPreference: z.enum(["remote", "hybrid", "onsite"]).or(z.literal("")).optional(),
});
export type ProfileFormValues = z.infer<typeof profileSchema>;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** PATCH /api/me/profile — the form's rules, plus what only the server must
 *  insist on: bounded skills, web links only, no control characters (Postgres
 *  text can't hold a NUL). */
export const profileInputSchema = profileSchema
  .extend({
    ...candidateDetailsShape,
    skills: z
      .array(z.string().trim().min(1, "A skill can't be empty.").max(40, "Keep each skill under 40 characters.").refine(isLabel, LABEL_MESSAGE))
      .max(20, "You can list up to 20 skills."),
  })
  .superRefine((value, ctx) => {
    const texts = [value.headline, value.location, value.phone, value.linkedIn, value.portfolio, ...value.skills];
    if (texts.some((t) => t !== undefined && CONTROL_CHARS.test(t))) {
      ctx.addIssue({ code: "custom", message: "Some of the details contain characters we can't store." });
    }
    for (const link of [value.linkedIn, value.portfolio]) {
      if (link && !/^https?:\/\//i.test(link)) ctx.addIssue({ code: "custom", message: "Enter a full URL, starting with https://" });
      if (link && link.length > 300) ctx.addIssue({ code: "custom", message: "That link is too long." });
    }
  });
export type ProfileInputValues = z.infer<typeof profileInputSchema>;

export const COVER_NOTE_MAX = 300;

/** The apply modal: optional cover note; the resume is validated separately. */
export const applySchema = z.object({
  coverNote: z
    .string()
    .trim()
    .max(COVER_NOTE_MAX, `Keep your note under ${COVER_NOTE_MAX} characters.`)
    .optional()
    .or(z.literal("")),
});
export type ApplyFormValues = z.infer<typeof applySchema>;

const ownName = (missing: string) =>
  z
    .string({ error: missing })
    .trim()
    .min(1, missing)
    .max(80, "That name looks too long.")
    .refine(isPersonName, PERSON_NAME_MESSAGE)
    .refine((v) => !CONTROL_CHARS.test(v), "That contains characters we can't accept.");

/** PATCH /api/me/name — a candidate fixes their own first name and surname
 *  (Account page). The middle name stays on the profile. */
export const candidateNameSchema = z.object({
  firstName: ownName("Enter your first name."),
  surname: ownName("Enter your surname."),
});
export type CandidateNameValues = z.infer<typeof candidateNameSchema>;

/** PATCH /api/me/details — a company admin's own name, mobile and designation
 *  (Account page). Recruiters' details stay with their admin (S12). */
export const adminDetailsSchema = z.object({
  name: ownName("Enter your full name.").refine((v) => v.length >= 2, "Enter your full name."),
  phone: z.string({ error: MOBILE_MESSAGE }).trim().max(20, MOBILE_MESSAGE).refine((v) => indianMobile(v) !== null, MOBILE_MESSAGE),
  // "" = not given (an admin without one can still fix their name and mobile).
  designation: z.enum(ADMIN_DESIGNATIONS, { error: "Pick your designation." }).or(z.literal("")),
});
export type AdminDetailsValues = z.infer<typeof adminDetailsSchema>;
