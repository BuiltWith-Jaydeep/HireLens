// What the three signups and email verification may send (phases.md B7).
// These bound the SHAPE (types, lengths, no control characters); the rules with
// their own messages — password strength, the company details, one email one
// account — are checked by the server's services, ported from the mock.

import { z } from "zod";
import { COMPANY_SIZES } from "../types/company.js";
import { MAX_EXPECTED_SALARY } from "../types/user.js";
import { INDUSTRY_MESSAGE, JOB_TITLE_MESSAGE, LABEL_MESSAGE, PLACE_MESSAGE, hasLetter, isLabel, isPlace, isTitle } from "./fieldRules.js";
import { PERSON_NAME_MESSAGE, isPersonName } from "./names.js";
import { uploadKey } from "./upload.js";

// Postgres text can't hold a NUL; no field here needs any control character.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
export const CONTROL_EXCEPT_NEWLINES = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export const line = (max: number, missing: string) =>
  z
    .string({ error: missing })
    .trim()
    .max(max, "That is too long.")
    .refine((v) => !CONTROL.test(v), "That contains characters we can't accept.");

const required = (max: number, missing: string) => line(max, missing).min(1, missing);

const email = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .max(254, "That email address is too long.")
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address.")
  .refine((v) => !CONTROL.test(v), "Enter a valid email address.");

/** Any text: an address that can't exist gets the same answer as an unknown one. */
const anyEmail = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .min(1, "Enter your email address.")
  .max(254, "That email address is too long.")
  .refine((v) => !CONTROL.test(v), "That email address isn't valid.");

const mobile = z
  .string({ error: "Enter your mobile number." })
  .regex(/^[6-9]\d{9}$/, "Must be a 10-digit number starting with 6, 7, 8, or 9.");

/** Strength is checked by the service (`passwordProblem`), so the answer names what is missing. */
const password = z
  .string({ error: "Choose a password." })
  .min(1, "Choose a password.")
  .max(200, "That password is too long.")
  .refine((v) => !CONTROL.test(v), "That password contains characters we can't accept.");

const personName = (missing: string) =>
  required(80, missing).refine(isPersonName, PERSON_NAME_MESSAGE);

/** A web link or nothing — the same rule as the profile page (formSchemas.ts). */
const optionalUrl = line(300, "Enter a valid URL")
  .refine((value) => value === "" || /^https?:\/\//i.test(value), "Enter a full URL, starting with https://")
  .optional();

/** The Turnstile widget's answer; checked by the server before anything else. */
const turnstileToken = z.string().max(4000).optional();

/** The six details of the candidate signup (B19, D4) — also the profile's. */
export const candidateDetailsShape = {
  /** Optional, but a person's name when given. */
  fatherName: line(80, "Enter your father's name.")
    .refine((v) => v === "" || isPersonName(v), PERSON_NAME_MESSAGE)
    .nullish(),
  experienceLevel: z.enum(["fresher", "1-2", "3-5", "5+"], { error: "Choose your experience." }).nullish(),
  preferredLocation: line(120, "Enter where you'd like to work.").refine(isPlace, PLACE_MESSAGE).nullish(),
  expectedSalary: z
    .number({ error: "Enter the salary as a number of rupees a year." })
    .int("Enter whole rupees.")
    .min(0, "The salary can't be negative.")
    .max(MAX_EXPECTED_SALARY, "Enter a yearly salary up to ₹1,00,00,000.")
    .nullish(),
  workPreference: z.enum(["remote", "hybrid", "onsite"], { error: "Choose how you'd like to work." }).nullish(),
};

/** POST /api/auth/signup */
export const candidateSignupSchema = z.object({
  firstName: personName("First name is required."),
  surname: personName("Surname is required."),
  email,
  mobile,
  password,
  // The profile's own limits (location 60, headline 80), so a signup can always be saved there later.
  location: required(60, "Current location is required.").refine(isPlace, PLACE_MESSAGE),
  jobTitle: line(80, "Enter your job title.").refine(isTitle, JOB_TITLE_MESSAGE).optional(),
  skills: z.array(required(40, "Add at least one skill.").refine(isLabel, LABEL_MESSAGE)).min(1, "Add at least one skill.").max(20, "Keep it to 20 skills."),
  linkedIn: optionalUrl,
  portfolio: optionalUrl,
  /** A checked upload (POST /api/uploads/confirm) made on the signup page. */
  resumeKey: uploadKey.nullish(),
  ...candidateDetailsShape,
  /** A checked photo upload (kind "photo") made on the signup page. */
  photoKey: uploadKey.nullish(),
  turnstileToken,
});
export type CandidateSignupBody = z.infer<typeof candidateSignupSchema>;

const companyDetails = z.object({
  name: line(120, "Enter the company's name.").refine(isLabel, LABEL_MESSAGE),
  website: line(300, "Enter the company's website."),
  linkedInUrl: line(300, "Enter the LinkedIn link."),
  industryId: line(80, "Pick the company's industry."),
  industryOther: line(80, "Type the company's industry.").refine(hasLetter, INDUSTRY_MESSAGE).nullish(),
  size: z.enum(COMPANY_SIZES, { error: "Pick the company size." }),
  hqCity: required(120, "Enter the city.").refine(isPlace, PLACE_MESSAGE),
  about: z
    .string()
    .trim()
    .max(1000, "Describe the company in 50 to 1,000 characters.")
    .refine((v) => !CONTROL_EXCEPT_NEWLINES.test(v), "That contains characters we can't accept.")
    .default(""),
  foundedYear: z.number().int("The founding year doesn't look right.").nullish(),
  logoKey: uploadKey.nullish(),
});
export type CompanyDetailsBody = z.infer<typeof companyDetails>;

/** POST /api/auth/company-signup */
export const companySignupSchema = z.object({
  fullName: personName("Enter your full name."),
  email,
  mobile,
  password,
  designation: line(40, "Pick your designation."),
  company: companyDetails,
  turnstileToken,
});
export type CompanySignupBody = z.infer<typeof companySignupSchema>;

/** POST /api/auth/recruiter-requests */
export const recruiterSignupSchema = companySignupSchema;
export type RecruiterSignupBody = CompanySignupBody;

/** POST /api/auth/verify-email/send. The email's format is not judged here:
 *  the answer must be the same whether or not an account exists. */
export const sendCodeSchema = z.object({ email: anyEmail, turnstileToken });

/** POST /api/auth/verify-email */
export const verifyEmailSchema = z.object({
  email: anyEmail,
  code: z.string({ error: "Enter the 6-digit code." }).trim().regex(/^\d{6}$/, "Enter the 6-digit code."),
  /** The password chosen at signup (audit GA-001): the code alone never signs anyone in. */
  password: z
    .string({ error: "Enter your password." })
    .min(1, "Enter your password.")
    .max(200, "That password is too long."),
});

/** POST /api/auth/request-status (BUG-007). An unknown or malformed ticket is
 *  refused the same way as a real-but-decided one: "pending". */
export const requestStatusSchema = z.object({
  ticket: z.string({ error: "Missing ticket." }).max(200, "Missing ticket."),
});
