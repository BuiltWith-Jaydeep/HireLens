-- B13b — search by meaning: the numbers (an embedding) that stand for the
-- meaning of a job, a resume, a scanned resume's AI summary or a typed search.
-- Hand-written (prisma migrate dev is interactive).
--
-- One table, no foreign keys: a row is a cache of what the AI answered, found
-- by the id it belongs to. A row whose job / resume / application is gone is
-- removed by the daily sweep.

-- pgvector (available on every Neon plan).
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable
CREATE TABLE "Embedding" (
    "kind" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "embedding" vector(768),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Embedding_pkey" PRIMARY KEY ("kind","refId")
);

-- A known kind, a real id; only a resume may be remembered as "nothing to
-- read" (a scan: no numbers), so it isn't opened again every night.
ALTER TABLE "Embedding" ADD CONSTRAINT "Embedding_kind_check"
  CHECK ("kind" IN ('job', 'resume', 'application', 'query')
    AND btrim("refId") <> ''
    AND ("embedding" IS NOT NULL OR "kind" = 'resume'));
