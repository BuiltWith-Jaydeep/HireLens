-- B14 — exam results on the server: the imported file is kept in storage
-- until its job closes (owner decision 2026-10-04), and the same file is
-- recognised when it is imported again. Hand-written (prisma migrate dev is
-- interactive).

-- AlterEnum
ALTER TYPE "UploadKind" ADD VALUE 'exam';

-- AlterTable
ALTER TABLE "ExamImport" ADD COLUMN     "fileKey" TEXT,
ADD COLUMN     "fileSha256" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ExamImport_fileKey_key" ON "ExamImport"("fileKey");

-- ============================================================ CHECKs ======
-- A hash is 64 lower-case hex characters, or absent.
ALTER TABLE "ExamImport" ADD CONSTRAINT "ExamImport_fileSha256_check"
  CHECK ("fileSha256" IS NULL OR "fileSha256" ~ '^[0-9a-f]{64}$');
