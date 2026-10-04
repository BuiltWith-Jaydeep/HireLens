-- B13 — AI resume scoring: what the match call tells the recruiter besides the
-- score (a short summary, strengths and gaps), and an audit target for the
-- platform settings the super-admin changes. Hand-written (prisma migrate dev
-- is interactive).

-- AlterEnum
ALTER TYPE "AuditTargetType" ADD VALUE 'setting';

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "aiSummary" TEXT,
ADD COLUMN     "aiStrengths" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "aiGaps" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- The AI's help comes with the match score, never without it.
ALTER TABLE "Application" ADD CONSTRAINT "Application_aiSummary_check"
  CHECK ("aiSummary" IS NULL OR ("matchScore" IS NOT NULL AND btrim("aiSummary") <> ''));