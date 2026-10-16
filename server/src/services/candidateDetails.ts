// The six details of the candidate signup (B19, audit GA-004, owner decision
// D4): father's name, experience, preferred location, expected salary (whole
// rupees a year), work preference and a photo. Stored on CandidateProfile.
//
// WHO SEES THEM: the candidate (their profile) and the recruiters and admin of
// a job they applied to (the candidate panel). Never the AI — no prompt is
// built from the profile (services/scoring.ts reads the resume file only).
import type { CandidateDetails } from "@shared/types/index.js";
import type { CandidateProfile } from "../generated/prisma/client.js";
import { enums } from "../lib/enums.js";

/** What a form or the signup may send: every field optional, null or "" clears it. */
export interface CandidateDetailsInput {
  fatherName?: string | null | undefined;
  experienceLevel?: CandidateDetails["experienceLevel"] | undefined;
  preferredLocation?: string | null | undefined;
  expectedSalary?: number | null | undefined;
  workPreference?: CandidateDetails["workPreference"] | undefined;
}

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/** The columns to write. A field left out of the input is left as it is. */
export function detailsData(input: CandidateDetailsInput) {
  return {
    ...(input.fatherName !== undefined && { fatherName: text(input.fatherName) }),
    ...(input.experienceLevel !== undefined && {
      experienceLevel: input.experienceLevel ? enums.experienceLevel.toDb(input.experienceLevel) : null,
    }),
    ...(input.preferredLocation !== undefined && { preferredLocation: text(input.preferredLocation) }),
    ...(input.expectedSalary !== undefined && { expectedSalary: input.expectedSalary ?? null }),
    ...(input.workPreference !== undefined && {
      workPreference: input.workPreference ? enums.workPreference.toDb(input.workPreference) : null,
    }),
  };
}

type DetailsRow = Pick<
  CandidateProfile,
  "fatherName" | "experienceLevel" | "preferredLocation" | "expectedSalary" | "workPreference" | "photoKey"
>;

/** The answer's six fields. */
export function toDetails(row: DetailsRow): Required<CandidateDetails> {
  return {
    fatherName: row.fatherName,
    experienceLevel: row.experienceLevel ? enums.experienceLevel.fromDb(row.experienceLevel) : null,
    preferredLocation: row.preferredLocation,
    expectedSalary: row.expectedSalary,
    workPreference: row.workPreference ? enums.workPreference.fromDb(row.workPreference) : null,
    photoKey: row.photoKey,
  };
}
