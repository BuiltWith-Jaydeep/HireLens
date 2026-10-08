-- B13c / B13d — AI quality and safety, and the profile suggestions.
--   aiModel / aiPrompt   which model wrote a score, under which prompt version
--   foundHeadline/Skills what the general call found in the resume (offered to
--                        the candidate for their profile)
--   addressesAi          the resume holds a sentence addressed to an AI
-- Hand-written (prisma migrate dev is interactive). Every column is optional or
-- has a default: rows written before today stay as they are.

-- AlterTable
ALTER TABLE "Resume" ADD COLUMN     "aiModel" TEXT,
ADD COLUMN     "aiPrompt" TEXT,
ADD COLUMN     "foundHeadline" TEXT,
ADD COLUMN     "foundSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "addressesAi" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "aiModel" TEXT,
ADD COLUMN     "aiPrompt" TEXT;

-- AlterTable
ALTER TABLE "Upload" ADD COLUMN     "addressesAi" BOOLEAN NOT NULL DEFAULT false;
