-- BUG-007 — a one-time ticket so the verify-email "awaiting approval" screen
-- can poll its own request's status without a session. Hand-written
-- (prisma migrate dev is interactive).

-- AlterTable
ALTER TABLE "AccessRequest" ADD COLUMN     "statusTicketHash" TEXT;

-- CreateIndex: /auth/request-status looks the ticket's hash up directly.
CREATE INDEX "AccessRequest_statusTicketHash_idx" ON "AccessRequest"("statusTicketHash");
