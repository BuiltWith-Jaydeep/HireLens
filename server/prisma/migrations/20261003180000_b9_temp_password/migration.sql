-- B9 — team management: when an invited recruiter's temporary password was
-- issued, so it can stop working after 7 days. Hand-written (prisma migrate dev
-- is interactive).

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "tempPasswordIssuedAt" TIMESTAMPTZ(3);

-- The invited accounts that already exist start their 7 days now.
UPDATE "User" SET "tempPasswordIssuedAt" = CURRENT_TIMESTAMP WHERE "status" = 'invited' AND "deletedAt" IS NULL;
