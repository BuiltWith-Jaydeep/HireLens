-- BUG batch 2026-10-18: keep a candidate's first name and surname as typed at signup.
-- Existing rows stay NULL: their single "name" is unchanged and still shown everywhere.
ALTER TABLE "User" ADD COLUMN "firstName" TEXT;
ALTER TABLE "User" ADD COLUMN "surname" TEXT;
