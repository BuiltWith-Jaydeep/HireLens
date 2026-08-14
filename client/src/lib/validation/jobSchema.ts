// Zod schema for the job create/edit form.
// Shared with the backend later so one schema validates both sides
// (architecture.md §9.2).

import { z } from "zod";

export const DESCRIPTION_MAX = 2000;

export const jobSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Give the role a title of at least 3 characters.")
      .max(80, "Keep the title under 80 characters."),
    description: z
      .string()
      .trim()
      .min(40, "Describe the role in at least 40 characters.")
      .max(DESCRIPTION_MAX, `Keep the description under ${DESCRIPTION_MAX} characters.`),
    location: z.string().trim().min(2, "Where is this role based?"),
    type: z.enum(["full-time", "part-time", "internship", "contract"]),
    // Salary arrives from a forgiving text input ("6L", "6,00,000") and is
    // normalized to a number before it reaches this schema.
    salaryMin: z
      .number({ message: "Enter a minimum salary." })
      .int()
      .min(0, "Salary can't be negative."),
    salaryMax: z
      .number({ message: "Enter a maximum salary." })
      .int()
      .min(0, "Salary can't be negative."),
    status: z.enum(["draft", "published", "closed"]),
  })
  .refine((v) => v.salaryMax >= v.salaryMin, {
    message: "The maximum must be greater than the minimum.",
    path: ["salaryMax"],
  });

export type JobFormValues = z.infer<typeof jobSchema>;
