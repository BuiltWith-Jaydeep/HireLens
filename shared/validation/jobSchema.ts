// Zod schema for the job create/edit form.
// Shared with the backend later so one schema validates both sides
// (architecture.md §9.2).
//
// UML 3.2.4: "Save as Draft" needs only a title; "Publish" (and saving a
// published job) needs the full form. Salary is optional, but if both are
// given, max ≥ min. The pipeline is validated by lib/pipeline.ts.

import { z } from "zod";
import { JOB_TITLE_MESSAGE, PLACE_MESSAGE, isPlace, isTitle } from "./fieldRules.js";

export const DESCRIPTION_MAX = 2000;
export const LIST_ITEM_MAX = 160;
export const LIST_MAX = 12;
export const VACANCIES_MAX = 500;

const title = z
  .string()
  .trim()
  .min(3, "Give the role a title of at least 3 characters.")
  .max(80, "Keep the title under 80 characters.")
  .refine(isTitle, JOB_TITLE_MESSAGE);

const salary = z
  .number({ message: "Enter a number like 6L, 6,00,000 or 600000." })
  .int()
  .min(0, "Salary can't be negative.")
  .nullable();

const bulletList = z
  .array(
    z
      .string()
      .trim()
      .min(1, "Remove empty items or fill them in.")
      .max(LIST_ITEM_MAX, `Keep each item under ${LIST_ITEM_MAX} characters.`)
  )
  .max(LIST_MAX, `Keep the list to ${LIST_MAX} items or fewer.`);

export const jobSchema = z
  .object({
    title,
    company: z.string().trim().min(2, "Which company is hiring?").max(80),
    description: z
      .string()
      .trim()
      .min(40, "Describe the role in at least 40 characters.")
      .max(DESCRIPTION_MAX, `Keep the description under ${DESCRIPTION_MAX} characters.`),
    responsibilities: bulletList,
    requirements: bulletList,
    location: z.string().trim().min(2, "Where is this role based?").max(200, "That location looks too long.").refine(isPlace, PLACE_MESSAGE),
    type: z.enum(["full-time", "part-time", "internship", "contract"]),
    // Salary arrives from a forgiving text input ("6L", "6,00,000") and is
    // normalized to a number (or null when left empty) before validation.
    salaryMin: salary,
    salaryMax: salary,
    vacancies: z
      .number({ message: "How many people do you need to hire?" })
      .int("Use a whole number.")
      .min(1, "At least 1 vacancy.")
      .max(VACANCIES_MAX, `Keep it to ${VACANCIES_MAX} or fewer.`),
  })
  .refine(
    (v) => v.salaryMin == null || v.salaryMax == null || v.salaryMax >= v.salaryMin,
    { message: "The maximum must be at least the minimum.", path: ["salaryMax"] }
  );

export type JobFormValues = z.infer<typeof jobSchema>;

/** Save as Draft needs only a valid title. */
export const draftTitleSchema = title;
