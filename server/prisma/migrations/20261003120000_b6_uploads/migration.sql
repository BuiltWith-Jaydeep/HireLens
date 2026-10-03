-- B6 — file uploads: a resume's warning badge and content hash; an upload's
-- display name, hash and warning. Hand-written (prisma migrate dev is interactive).

-- CreateEnum
CREATE TYPE "ResumeWarning" AS ENUM ('scanned', 'not-resume', 'several-people');

-- AlterTable
ALTER TABLE "Resume" ADD COLUMN     "sha256" TEXT,
ADD COLUMN     "warning" "ResumeWarning";

-- AlterTable
ALTER TABLE "Upload" ADD COLUMN     "fileName" TEXT NOT NULL,
ADD COLUMN     "sha256" TEXT,
ADD COLUMN     "warning" "ResumeWarning";

-- CreateIndex
CREATE INDEX "Resume_candidateId_sha256_idx" ON "Resume"("candidateId", "sha256");

-- ============================================================ CHECKs ======
-- A hash is 64 lower-case hex characters, or absent.
ALTER TABLE "Resume" ADD CONSTRAINT "Resume_sha256_check"
  CHECK ("sha256" IS NULL OR "sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "Upload" ADD CONSTRAINT "Upload_sha256_check"
  CHECK ("sha256" IS NULL OR "sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "Upload" ADD CONSTRAINT "Upload_fileName_check"
  CHECK (btrim("fileName") <> '');
