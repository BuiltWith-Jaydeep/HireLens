-- B19 — the six fields the candidate signup asked for and threw away (audit
-- GA-004, owner decision D4), and two indexes the audit found missing
-- (GA-020, GB-013). Hand-written (prisma migrate dev is interactive).

-- ============================================== D4: the candidate's fields ==
-- CreateEnum
CREATE TYPE "ExperienceLevel" AS ENUM ('fresher', '1-2', '3-5', '5+');
CREATE TYPE "WorkPreference" AS ENUM ('remote', 'hybrid', 'onsite');

-- AlterEnum: a candidate's photo is an upload of its own kind.
ALTER TYPE "UploadKind" ADD VALUE 'photo';

-- AlterTable
ALTER TABLE "CandidateProfile" ADD COLUMN     "fatherName" TEXT,
ADD COLUMN     "experienceLevel" "ExperienceLevel",
ADD COLUMN     "preferredLocation" TEXT,
ADD COLUMN     "expectedSalary" INTEGER,
ADD COLUMN     "workPreference" "WorkPreference",
ADD COLUMN     "photoKey" TEXT;

-- CreateIndex: one stored photo belongs to one profile.
CREATE UNIQUE INDEX "CandidateProfile_photoKey_key" ON "CandidateProfile"("photoKey");

-- CHECKs: the same bounds as the forms (shared/validation).
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_fatherName_check"
  CHECK ("fatherName" IS NULL OR (btrim("fatherName") <> '' AND char_length("fatherName") <= 80));
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_preferredLocation_check"
  CHECK ("preferredLocation" IS NULL OR (btrim("preferredLocation") <> '' AND char_length("preferredLocation") <= 120));
-- Whole rupees a year, up to one crore.
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_expectedSalary_check"
  CHECK ("expectedSalary" IS NULL OR "expectedSalary" BETWEEN 0 AND 10000000);
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_photoKey_check"
  CHECK ("photoKey" IS NULL OR "photoKey" LIKE 'photos/%');

-- ========================================== GA-020: emails sent per day ====
-- The daily email budget and /super/email count by "sentAt".
CREATE INDEX "EmailLog_sentAt_idx" ON "EmailLog"("sentAt");

-- ======================================= GB-013: the board's word search ===
-- The public board searches with ILIKE '%…%' on the title, the description,
-- the location and the company's name; a trigram index serves that kind of
-- search (a b-tree can't).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "Job_title_trgm_idx" ON "Job" USING GIN ("title" gin_trgm_ops);
CREATE INDEX "Job_description_trgm_idx" ON "Job" USING GIN ("description" gin_trgm_ops);
CREATE INDEX "Job_location_trgm_idx" ON "Job" USING GIN ("location" gin_trgm_ops);
CREATE INDEX "Company_name_trgm_idx" ON "Company" USING GIN ("name" gin_trgm_ops);
