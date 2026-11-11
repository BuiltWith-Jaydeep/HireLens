-- Phase 9: messages from the public contact form, kept until they are copied to
-- the owner's Google Sheet. Hand-written (prisma migrate dev is interactive).

-- CreateTable
CREATE TABLE "ContactMessage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sheetSentAt" TIMESTAMPTZ(3),
    "sheetTries" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ContactMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContactMessage_sheetSentAt_createdAt_idx" ON "ContactMessage"("sheetSentAt", "createdAt");
