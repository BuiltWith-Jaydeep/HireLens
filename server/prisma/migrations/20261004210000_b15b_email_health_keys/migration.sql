-- B15b: sending accounts take turns and a failed email is tried again (EmailLog
-- remembers who sent, how often it was tried and what to send); AI keys the
-- super-admin adds from the app; a notice kind for the super-admin.
ALTER TYPE "NotificationKind" ADD VALUE 'platform';

ALTER TABLE "EmailLog"
  ADD COLUMN "sender" TEXT,
  ADD COLUMN "tries" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "triedAt" TIMESTAMPTZ(3),
  ADD COLUMN "payload" JSONB;

CREATE INDEX "EmailLog_status_createdAt_idx" ON "EmailLog"("status", "createdAt");

CREATE TABLE "AiKey" (
    "fingerprint" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "secret" TEXT,
    "last4" TEXT NOT NULL,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiKey_pkey" PRIMARY KEY ("fingerprint")
);

ALTER TABLE "AiKey" ADD CONSTRAINT "AiKey_provider_check"
  CHECK ("provider" IN ('gemini', 'groq') AND btrim("fingerprint") <> '');
