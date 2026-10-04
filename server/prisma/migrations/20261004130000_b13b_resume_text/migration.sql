-- B13b — exact-word match on resumes (owner decision 2026-10-04): search by
-- meaning reads a resume as a whole, so one small detail ("chess") was never
-- found. The text read from a resume file is kept beside its numbers and the
-- typed words are looked for in it. Hand-written (prisma migrate dev is
-- interactive).
--
-- Only a resume's row carries text. It goes when the resume goes.
ALTER TABLE "Embedding" ADD COLUMN "text" TEXT;
