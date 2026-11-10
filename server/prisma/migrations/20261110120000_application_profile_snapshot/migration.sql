-- Phase 6: the candidate's profile as it was when they applied, stored on the
-- application so a later profile edit never changes what filters see.
-- Hand-written (prisma migrate dev is interactive).

-- AlterTable
ALTER TABLE "Application" ADD COLUMN "profileAtApply" JSONB;

-- Backfill: applications that already exist get the candidate's CURRENT profile,
-- marked "migration" (the best data there is). Candidates with no profile row
-- get an empty snapshot so the column is never half-filled.
UPDATE "Application" a
SET "profileAtApply" = jsonb_build_object(
  'v', 1,
  'asOf', 'migration',
  'skills', to_jsonb(COALESCE(p."skills", ARRAY[]::text[])),
  'headline', COALESCE(p."headline", ''),
  'location', COALESCE(p."location", ''),
  'phone', u."phone",
  'linkedIn', p."linkedIn",
  'portfolio', p."portfolio",
  'fatherName', p."fatherName",
  -- the database labels are the same strings the API uses ("1-2", "3-5", "5+")
  'experienceLevel', p."experienceLevel"::text,
  'preferredLocation', p."preferredLocation",
  'expectedSalary', p."expectedSalary",
  'workPreference', p."workPreference"::text,
  'photoKey', p."photoKey"
)
FROM "User" u
LEFT JOIN "CandidateProfile" p ON p."userId" = u."id"
WHERE u."id" = a."candidateId";
