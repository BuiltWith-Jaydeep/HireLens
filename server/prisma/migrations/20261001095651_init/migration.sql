-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('candidate', 'recruiter', 'admin', 'superadmin');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'invited', 'pending', 'rejected', 'disabled');

-- CreateEnum
CREATE TYPE "CompanyStatus" AS ENUM ('pending', 'active', 'rejected', 'disabled');

-- CreateEnum
CREATE TYPE "CompanySize" AS ENUM ('1-10', '11-50', '51-200', '201-500', '501-1000', '1000+');

-- CreateEnum
CREATE TYPE "AccessRequestKind" AS ENUM ('company-registration', 'recruiter-join', 'company-change');

-- CreateEnum
CREATE TYPE "AccessRequestStatus" AS ENUM ('unverified', 'pending', 'approved', 'rejected', 'expired');

-- CreateEnum
CREATE TYPE "MatchedBy" AS ENUM ('website', 'name', 'linkedin');

-- CreateEnum
CREATE TYPE "CodePurpose" AS ENUM ('verify-email', 'account-setup');

-- CreateEnum
CREATE TYPE "ActorRole" AS ENUM ('candidate', 'recruiter', 'admin', 'superadmin', 'system');

-- CreateEnum
CREATE TYPE "AuditTargetType" AS ENUM ('company', 'user', 'request', 'job', 'industry', 'template', 'session');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('logged', 'queued', 'sent', 'failed');

-- CreateEnum
CREATE TYPE "TemplateScope" AS ENUM ('global', 'company');

-- CreateEnum
CREATE TYPE "UploadKind" AS ENUM ('resume', 'logo');

-- CreateEnum
CREATE TYPE "JobType" AS ENUM ('full-time', 'part-time', 'internship', 'contract');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('draft', 'published', 'closing', 'closed');

-- CreateEnum
CREATE TYPE "StageType" AS ENUM ('normal', 'exam');

-- CreateEnum
CREATE TYPE "ApplicationOutcome" AS ENUM ('rejected', 'withdrawn', 'declined');

-- CreateEnum
CREATE TYPE "StageKind" AS ENUM ('applied', 'active', 'final', 'rejected', 'withdrawn', 'declined');

-- CreateEnum
CREATE TYPE "ExamSource" AS ENUM ('excel', 'csv', 'pdf-text', 'ocr');

-- CreateEnum
CREATE TYPE "PassFail" AS ENUM ('pass', 'fail');

-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('stage-change', 'new-applicant', 'application-withdrawn', 'offer-declined', 'job-closed', 'capacity-reached', 'close-requested', 'close-cancelled', 'candidate-hired', 'job-reassigned', 'access-requested', 'account');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT,
    "role" "Role" NOT NULL,
    "status" "UserStatus" NOT NULL,
    "companyId" TEXT,
    "phone" TEXT,
    "designation" TEXT,
    "linkedIn" TEXT,
    "emailVerifiedAt" TIMESTAMPTZ(3),
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "website" TEXT NOT NULL,
    "domainKey" TEXT NOT NULL,
    "sharedHost" BOOLEAN NOT NULL DEFAULT false,
    "linkedInUrl" TEXT NOT NULL,
    "linkedInKey" TEXT,
    "industryId" TEXT,
    "industryOther" TEXT,
    "size" "CompanySize" NOT NULL,
    "hqCity" TEXT NOT NULL,
    "foundedYear" INTEGER,
    "about" TEXT NOT NULL,
    "logoKey" TEXT,
    "status" "CompanyStatus" NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "rejectionReason" TEXT,
    "approvedAt" TIMESTAMPTZ(3),
    "disabledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateProfile" (
    "userId" TEXT NOT NULL,
    "headline" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL DEFAULT '',
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "linkedIn" TEXT,
    "portfolio" TEXT,
    "resumeId" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CandidateProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Resume" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "generalScore" INTEGER,
    "generalFeedback" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scoredAt" TIMESTAMPTZ(3),

    CONSTRAINT "Resume_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessRequest" (
    "id" TEXT NOT NULL,
    "kind" "AccessRequestKind" NOT NULL,
    "status" "AccessRequestStatus" NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "matchedBy" "MatchedBy",
    "submitted" JSONB,
    "changes" JSONB,
    "flags" JSONB NOT NULL DEFAULT '[]',
    "verifiedAt" TIMESTAMPTZ(3),
    "reviewerId" TEXT,
    "reviewedAt" TIMESTAMPTZ(3),
    "rejectionReason" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AccessRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "purpose" "CodePurpose" NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMPTZ(3),

    CONSTRAINT "VerificationCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SetupTicket" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SetupTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SuperadminGate" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SuperadminGate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "windowStart" TIMESTAMPTZ(3) NOT NULL,
    "lockedUntil" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Upload" (
    "key" TEXT NOT NULL,
    "kind" "UploadKind" NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "ownerId" TEXT,
    "confirmedAt" TIMESTAMPTZ(3),
    "claimedAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Upload_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Industry" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Industry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "stages" TEXT[],
    "examStages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scope" "TemplateScope" NOT NULL,
    "companyId" TEXT,
    "createdById" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PipelineTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "SharedHost" (
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SharedHost_pkey" PRIMARY KEY ("value")
);

-- CreateTable
CREATE TABLE "SecondLevelSuffix" (
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecondLevelSuffix_pkey" PRIMARY KEY ("value")
);

-- CreateTable
CREATE TABLE "CompanyNameStopword" (
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyNameStopword_pkey" PRIMARY KEY ("value")
);

-- CreateTable
CREATE TABLE "FreeEmailDomain" (
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FreeEmailDomain_pkey" PRIMARY KEY ("value")
);

-- CreateTable
CREATE TABLE "Job" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "responsibilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "requirements" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "location" TEXT NOT NULL DEFAULT '',
    "type" "JobType" NOT NULL,
    "salaryMin" INTEGER,
    "salaryMax" INTEGER,
    "vacancies" INTEGER NOT NULL,
    "status" "JobStatus" NOT NULL,
    "postedByRecruiterId" TEXT NOT NULL,
    "closeRequestedAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),
    "capacityNotifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineStage" (
    "jobId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "type" "StageType" NOT NULL DEFAULT 'normal',
    "exam" JSONB,

    CONSTRAINT "PipelineStage_pkey" PRIMARY KEY ("jobId","id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "stageId" TEXT,
    "outcome" "ApplicationOutcome",
    "resumeId" TEXT NOT NULL,
    "coverNote" TEXT,
    "rejectionReason" TEXT,
    "declineReason" TEXT,
    "matchScore" INTEGER,
    "matchFeedback" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StageEvent" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "stageName" TEXT NOT NULL,
    "kind" "StageKind" NOT NULL,
    "label" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Evaluation" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "recruiterId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "stageName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamImport" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "stageName" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "source" "ExamSource" NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "imported" INTEGER NOT NULL,
    "unmatched" INTEGER NOT NULL,
    "needsReview" INTEGER NOT NULL,
    "excluded" INTEGER NOT NULL,
    "invalid" INTEGER NOT NULL,
    "importedById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamResult" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "absent" BOOLEAN NOT NULL DEFAULT false,
    "obtained" DOUBLE PRECISION,
    "total" DOUBLE PRECISION,
    "percentage" DOUBLE PRECISION,
    "fileResult" "PassFail",
    "fileCategory" TEXT,
    "correct" DOUBLE PRECISION,
    "incorrect" DOUBLE PRECISION,
    "rank" TEXT,
    "externalId" TEXT,
    "attemptLabel" TEXT,
    "source" "ExamSource" NOT NULL,
    "sourceRow" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "message" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "href" TEXT,
    "jobId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "actorRole" "ActorRole" NOT NULL,
    "companyId" TEXT,
    "action" TEXT NOT NULL,
    "targetType" "AuditTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailLog" (
    "id" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" "EmailStatus" NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "EmailLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "User_companyId_role_idx" ON "User"("companyId", "role");

-- CreateIndex
CREATE INDEX "User_role_status_idx" ON "User"("role", "status");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_live_key" ON "User"("email") WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "Company_adminUserId_key" ON "Company"("adminUserId");

-- CreateIndex
CREATE INDEX "Company_nameKey_idx" ON "Company"("nameKey");

-- CreateIndex
CREATE INDEX "Company_linkedInKey_idx" ON "Company"("linkedInKey");

-- CreateIndex
CREATE INDEX "Company_status_idx" ON "Company"("status");

-- CreateIndex
CREATE INDEX "Company_industryId_idx" ON "Company"("industryId");

-- CreateIndex
CREATE UNIQUE INDEX "Company_domainKey_live_key" ON "Company"("domainKey") WHERE (status <> 'rejected');

-- CreateIndex
CREATE UNIQUE INDEX "CandidateProfile_resumeId_key" ON "CandidateProfile"("resumeId");

-- CreateIndex
CREATE UNIQUE INDEX "CandidateProfile_resumeId_userId_key" ON "CandidateProfile"("resumeId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Resume_key_key" ON "Resume"("key");

-- CreateIndex
CREATE INDEX "Resume_candidateId_idx" ON "Resume"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "Resume_id_candidateId_key" ON "Resume"("id", "candidateId");

-- CreateIndex
CREATE INDEX "AccessRequest_companyId_kind_status_idx" ON "AccessRequest"("companyId", "kind", "status");

-- CreateIndex
CREATE INDEX "AccessRequest_userId_createdAt_idx" ON "AccessRequest"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AccessRequest_status_expiresAt_idx" ON "AccessRequest"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AccessRequest_open_change_key" ON "AccessRequest"("companyId") WHERE (kind = 'company-change' AND (status = 'unverified' OR status = 'pending'));

-- CreateIndex
CREATE UNIQUE INDEX "VerificationCode_active_key" ON "VerificationCode"("userId", "purpose") WHERE ("usedAt" IS NULL);

-- CreateIndex
CREATE INDEX "SetupTicket_userId_idx" ON "SetupTicket"("userId");

-- CreateIndex
CREATE INDEX "Upload_expiresAt_idx" ON "Upload"("expiresAt");

-- CreateIndex
CREATE INDEX "Upload_ownerId_idx" ON "Upload"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "Industry_nameKey_key" ON "Industry"("nameKey");

-- CreateIndex
CREATE INDEX "PipelineTemplate_companyId_idx" ON "PipelineTemplate"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineTemplate_global_name_key" ON "PipelineTemplate"("nameKey") WHERE (scope = 'global');

-- CreateIndex
CREATE UNIQUE INDEX "PipelineTemplate_company_name_key" ON "PipelineTemplate"("companyId", "nameKey") WHERE (scope = 'company');

-- CreateIndex
CREATE UNIQUE INDEX "PipelineTemplate_one_default_key" ON "PipelineTemplate"("isDefault") WHERE ("isDefault");

-- CreateIndex
CREATE INDEX "Job_companyId_status_idx" ON "Job"("companyId", "status");

-- CreateIndex
CREATE INDEX "Job_postedByRecruiterId_idx" ON "Job"("postedByRecruiterId");

-- CreateIndex
CREATE INDEX "Job_status_createdAt_idx" ON "Job"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PipelineStage_jobId_order_idx" ON "PipelineStage"("jobId", "order");

-- CreateIndex
CREATE INDEX "Application_candidateId_idx" ON "Application"("candidateId");

-- CreateIndex
CREATE INDEX "Application_jobId_stageId_idx" ON "Application"("jobId", "stageId");

-- CreateIndex
CREATE INDEX "Application_resumeId_idx" ON "Application"("resumeId");

-- CreateIndex
CREATE UNIQUE INDEX "Application_jobId_candidateId_key" ON "Application"("jobId", "candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "Application_id_jobId_key" ON "Application"("id", "jobId");

-- CreateIndex
CREATE INDEX "StageEvent_applicationId_at_idx" ON "StageEvent"("applicationId", "at");

-- CreateIndex
CREATE INDEX "Evaluation_applicationId_createdAt_idx" ON "Evaluation"("applicationId", "createdAt");

-- CreateIndex
CREATE INDEX "Evaluation_recruiterId_idx" ON "Evaluation"("recruiterId");

-- CreateIndex
CREATE INDEX "ExamImport_jobId_stageId_createdAt_idx" ON "ExamImport"("jobId", "stageId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExamImport_id_jobId_stageId_key" ON "ExamImport"("id", "jobId", "stageId");

-- CreateIndex
CREATE INDEX "ExamResult_jobId_stageId_idx" ON "ExamResult"("jobId", "stageId");

-- CreateIndex
CREATE INDEX "ExamResult_importId_idx" ON "ExamResult"("importId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamResult_applicationId_stageId_attempt_key" ON "ExamResult"("applicationId", "stageId", "attempt");

-- CreateIndex
CREATE INDEX "Notification_userId_read_createdAt_idx" ON "Notification"("userId", "read", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_jobId_idx" ON "Notification"("jobId");

-- CreateIndex
CREATE INDEX "AuditLog_companyId_createdAt_idx" ON "AuditLog"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "EmailLog_to_createdAt_idx" ON "EmailLog"("to", "createdAt");

-- CreateIndex
CREATE INDEX "EmailLog_createdAt_idx" ON "EmailLog"("createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Company" ADD CONSTRAINT "Company_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Company" ADD CONSTRAINT "Company_industryId_fkey" FOREIGN KEY ("industryId") REFERENCES "Industry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_resumeId_userId_fkey" FOREIGN KEY ("resumeId", "userId") REFERENCES "Resume"("id", "candidateId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resume" ADD CONSTRAINT "Resume_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationCode" ADD CONSTRAINT "VerificationCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SetupTicket" ADD CONSTRAINT "SetupTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Upload" ADD CONSTRAINT "Upload_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PipelineTemplate" ADD CONSTRAINT "PipelineTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PipelineTemplate" ADD CONSTRAINT "PipelineTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_postedByRecruiterId_fkey" FOREIGN KEY ("postedByRecruiterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PipelineStage" ADD CONSTRAINT "PipelineStage_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_jobId_stageId_fkey" FOREIGN KEY ("jobId", "stageId") REFERENCES "PipelineStage"("jobId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_resumeId_candidateId_fkey" FOREIGN KEY ("resumeId", "candidateId") REFERENCES "Resume"("id", "candidateId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StageEvent" ADD CONSTRAINT "StageEvent_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_recruiterId_fkey" FOREIGN KEY ("recruiterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamImport" ADD CONSTRAINT "ExamImport_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamImport" ADD CONSTRAINT "ExamImport_jobId_stageId_fkey" FOREIGN KEY ("jobId", "stageId") REFERENCES "PipelineStage"("jobId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamImport" ADD CONSTRAINT "ExamImport_importedById_fkey" FOREIGN KEY ("importedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_jobId_stageId_fkey" FOREIGN KEY ("jobId", "stageId") REFERENCES "PipelineStage"("jobId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_applicationId_jobId_fkey" FOREIGN KEY ("applicationId", "jobId") REFERENCES "Application"("id", "jobId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_importId_jobId_stageId_fkey" FOREIGN KEY ("importId", "jobId", "stageId") REFERENCES "ExamImport"("id", "jobId", "stageId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- CHECK constraints (written by hand — the Prisma schema language can't express
-- them; Prisma Migrate leaves them alone). Each is also noted on its model in
-- schema.prisma. Phase B3. Rule of thumb: the database refuses values that can
-- never be right, whatever the code does; lengths and formats of user text
-- stay with the Zod schemas in shared/validation.
-- ---------------------------------------------------------------------------

-- ============================================================== User ======
-- Candidates and the super-admin never belong to a company. (Recruiters and
-- admins may be null for a moment inside the signup transaction: the admin row
-- exists before its company does.)
ALTER TABLE "User" ADD CONSTRAINT "User_company_role_check"
  CHECK ("role" IN ('recruiter', 'admin') OR "companyId" IS NULL);
-- Emails are stored lower-case, so the live-email unique index ignores case.
ALTER TABLE "User" ADD CONSTRAINT "User_email_lower_check"
  CHECK ("email" = lower("email"));
ALTER TABLE "User" ADD CONSTRAINT "User_email_format_check"
  CHECK ("email" ~ '^[^[:space:]@]+@[^[:space:]@]+$');
ALTER TABLE "User" ADD CONSTRAINT "User_name_check"
  CHECK (btrim("name") <> '');
ALTER TABLE "User" ADD CONSTRAINT "User_tokenVersion_check"
  CHECK ("tokenVersion" >= 0);

-- =========================================================== Company ======
-- A listed industry OR an "Other (type it)" text — exactly one.
ALTER TABLE "Company" ADD CONSTRAINT "Company_industry_check"
  CHECK (("industryId" IS NULL) <> ("industryOther" IS NULL));
ALTER TABLE "Company" ADD CONSTRAINT "Company_foundedYear_check"
  CHECK ("foundedYear" IS NULL OR "foundedYear" BETWEEN 1800 AND 2100);
ALTER TABLE "Company" ADD CONSTRAINT "Company_name_check"
  CHECK (btrim("name") <> '' AND btrim("domainKey") <> '');
-- disabledAt is set exactly while the company is disabled.
ALTER TABLE "Company" ADD CONSTRAINT "Company_disabled_check"
  CHECK (("status" = 'disabled') = ("disabledAt" IS NOT NULL));
-- A company that is (or was) live has an approval date.
ALTER TABLE "Company" ADD CONSTRAINT "Company_approved_check"
  CHECK ("status" NOT IN ('active', 'disabled') OR "approvedAt" IS NOT NULL);

-- ================================================== CandidateProfile ======
ALTER TABLE "CandidateProfile" ADD CONSTRAINT "CandidateProfile_skills_check"
  CHECK (cardinality("skills") <= 20);

-- ============================================================ Resume ======
ALTER TABLE "Resume" ADD CONSTRAINT "Resume_generalScore_check"
  CHECK ("generalScore" IS NULL OR "generalScore" BETWEEN 0 AND 100);
ALTER TABLE "Resume" ADD CONSTRAINT "Resume_sizeBytes_check"
  CHECK ("sizeBytes" > 0);
-- A score and its timestamp come together.
ALTER TABLE "Resume" ADD CONSTRAINT "Resume_scored_check"
  CHECK (("generalScore" IS NULL) = ("scoredAt" IS NULL));
ALTER TABLE "Resume" ADD CONSTRAINT "Resume_key_check"
  CHECK (btrim("key") <> '' AND btrim("fileName") <> '');

-- ===================================================== AccessRequest ======
-- Only a recruiter's join request is "matched"; only a change request has changes.
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_matchedBy_check"
  CHECK ("matchedBy" IS NULL OR "kind" = 'recruiter-join');
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_changes_check"
  CHECK (("kind" = 'company-change') = ("changes" IS NOT NULL));
-- Approved / rejected <=> somebody reviewed it; a rejection always has a reason.
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_reviewed_check"
  CHECK (("status" IN ('approved', 'rejected')) = ("reviewerId" IS NOT NULL AND "reviewedAt" IS NOT NULL)
     AND ("reviewerId" IS NULL) = ("reviewedAt" IS NULL));
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_rejection_check"
  CHECK ("status" <> 'rejected' OR btrim(coalesce("rejectionReason", '')) <> '');
-- Unverified = the email code wasn't entered; anything reviewed was verified.
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_verified_check"
  CHECK (("status" <> 'unverified' OR "verifiedAt" IS NULL)
     AND ("status" NOT IN ('pending', 'approved', 'rejected') OR "verifiedAt" IS NOT NULL));
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_expiresAt_check"
  CHECK ("expiresAt" > "createdAt");
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_flags_check"
  CHECK (jsonb_typeof("flags") = 'array');

-- ================================================== codes & tickets ======
ALTER TABLE "VerificationCode" ADD CONSTRAINT "VerificationCode_attempts_check"
  CHECK ("attempts" >= 0);
ALTER TABLE "VerificationCode" ADD CONSTRAINT "VerificationCode_expiresAt_check"
  CHECK ("expiresAt" > "sentAt");
ALTER TABLE "VerificationCode" ADD CONSTRAINT "VerificationCode_codeHash_check"
  CHECK (btrim("codeHash") <> '');
ALTER TABLE "SetupTicket" ADD CONSTRAINT "SetupTicket_expiresAt_check"
  CHECK ("expiresAt" > "createdAt");
-- The hidden gate's counter is a single row.
ALTER TABLE "SuperadminGate" ADD CONSTRAINT "SuperadminGate_single_row_check"
  CHECK ("id" = 1);
ALTER TABLE "SuperadminGate" ADD CONSTRAINT "SuperadminGate_failures_check"
  CHECK ("failures" >= 0);
ALTER TABLE "RateLimit" ADD CONSTRAINT "RateLimit_count_check"
  CHECK ("count" >= 0 AND btrim("key") <> '');
ALTER TABLE "Upload" ADD CONSTRAINT "Upload_sizeBytes_check"
  CHECK ("sizeBytes" > 0);
ALTER TABLE "Upload" ADD CONSTRAINT "Upload_expiresAt_check"
  CHECK ("expiresAt" > "createdAt");

-- ==================================================== platform data ======
ALTER TABLE "Industry" ADD CONSTRAINT "Industry_name_check"
  CHECK (btrim("name") <> '' AND btrim("nameKey") <> '' AND "order" >= 0);
-- A global template has no company; a company template has one.
ALTER TABLE "PipelineTemplate" ADD CONSTRAINT "PipelineTemplate_scope_check"
  CHECK (("scope" = 'global') = ("companyId" IS NULL));
-- The default template is a global one.
ALTER TABLE "PipelineTemplate" ADD CONSTRAINT "PipelineTemplate_default_check"
  CHECK (NOT "isDefault" OR "scope" = 'global');
-- 2-10 stages (shared/pipeline.ts); exam stages are MIDDLE stages of the list.
ALTER TABLE "PipelineTemplate" ADD CONSTRAINT "PipelineTemplate_stages_check"
  CHECK (cardinality("stages") BETWEEN 2 AND 10
     AND "examStages" <@ "stages"
     AND NOT ("stages"[1] = ANY ("examStages"))
     AND NOT ("stages"[cardinality("stages")] = ANY ("examStages")));
ALTER TABLE "PipelineTemplate" ADD CONSTRAINT "PipelineTemplate_name_check"
  CHECK (btrim("name") <> '' AND btrim("nameKey") <> '');
ALTER TABLE "PlatformSetting" ADD CONSTRAINT "PlatformSetting_key_check"
  CHECK (btrim("key") <> '');
-- Lookup words: non-empty, no surrounding spaces.
ALTER TABLE "SharedHost" ADD CONSTRAINT "SharedHost_value_check"
  CHECK ("value" <> '' AND "value" = btrim("value"));
ALTER TABLE "SecondLevelSuffix" ADD CONSTRAINT "SecondLevelSuffix_value_check"
  CHECK ("value" <> '' AND "value" = btrim("value"));
ALTER TABLE "CompanyNameStopword" ADD CONSTRAINT "CompanyNameStopword_value_check"
  CHECK ("value" <> '' AND "value" = btrim("value"));
ALTER TABLE "FreeEmailDomain" ADD CONSTRAINT "FreeEmailDomain_value_check"
  CHECK ("value" <> '' AND "value" = btrim("value"));

-- =============================================================== Job ======
ALTER TABLE "Job" ADD CONSTRAINT "Job_vacancies_check"
  CHECK ("vacancies" >= 1);
ALTER TABLE "Job" ADD CONSTRAINT "Job_salary_check"
  CHECK (("salaryMin" IS NULL OR "salaryMin" >= 0)
     AND ("salaryMax" IS NULL OR "salaryMax" >= 0)
     AND ("salaryMin" IS NULL OR "salaryMax" IS NULL OR "salaryMax" >= "salaryMin"));
ALTER TABLE "Job" ADD CONSTRAINT "Job_title_check"
  CHECK (btrim("title") <> '');
-- closedAt is set exactly when the job is closed; closeRequestedAt exactly
-- while it is "closing" (a withdrawn request and a finalized close clear it).
ALTER TABLE "Job" ADD CONSTRAINT "Job_closed_check"
  CHECK (("status" = 'closed') = ("closedAt" IS NOT NULL));
ALTER TABLE "Job" ADD CONSTRAINT "Job_closing_check"
  CHECK (("status" = 'closing') = ("closeRequestedAt" IS NOT NULL));

-- ===================================================== PipelineStage ======
-- An exam stage carries its config; a normal stage carries none.
ALTER TABLE "PipelineStage" ADD CONSTRAINT "PipelineStage_exam_check"
  CHECK (("type" = 'exam') = ("exam" IS NOT NULL));
ALTER TABLE "PipelineStage" ADD CONSTRAINT "PipelineStage_order_check"
  CHECK ("order" >= 0);
-- The API shows a stage id and an outcome in ONE field, so a stage may never
-- be called like an outcome.
ALTER TABLE "PipelineStage" ADD CONSTRAINT "PipelineStage_id_check"
  CHECK (btrim("id") <> '' AND "id" NOT IN ('rejected', 'withdrawn', 'declined'));
ALTER TABLE "PipelineStage" ADD CONSTRAINT "PipelineStage_name_check"
  CHECK (btrim("name") <> '');

-- ======================================================= Application ======
-- An application sits in a stage of its own job OR in a system outcome —
-- exactly one. (The stage half is the composite foreign key above.)
ALTER TABLE "Application" ADD CONSTRAINT "Application_stage_xor_outcome_check"
  CHECK (("stageId" IS NULL) <> ("outcome" IS NULL));
ALTER TABLE "Application" ADD CONSTRAINT "Application_matchScore_check"
  CHECK ("matchScore" IS NULL OR "matchScore" BETWEEN 0 AND 100);
-- A reason only exists for the outcome it explains. ("outcome" is NULL while the
-- card is in a stage, and NULL = x is "unknown", which a CHECK lets through —
-- hence IS NOT DISTINCT FROM.)
ALTER TABLE "Application" ADD CONSTRAINT "Application_rejectionReason_check"
  CHECK ("rejectionReason" IS NULL OR "outcome" IS NOT DISTINCT FROM 'rejected');
ALTER TABLE "Application" ADD CONSTRAINT "Application_declineReason_check"
  CHECK ("declineReason" IS NULL OR "outcome" IS NOT DISTINCT FROM 'declined');

-- ======================================================== Evaluation ======
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_score_check"
  CHECK ("score" BETWEEN 1 AND 10);
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_note_check"
  CHECK (btrim("note") <> '');

-- ============================================================= exams ======
ALTER TABLE "ExamImport" ADD CONSTRAINT "ExamImport_counts_check"
  CHECK ("rowCount" >= 0 AND "imported" >= 0 AND "unmatched" >= 0
     AND "needsReview" >= 0 AND "excluded" >= 0 AND "invalid" >= 0);
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_attempt_check"
  CHECK ("attempt" >= 1 AND "sourceRow" >= 1);
-- An absent candidate has no marks.
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_absent_check"
  CHECK (NOT "absent" OR ("obtained" IS NULL AND "total" IS NULL AND "percentage" IS NULL AND "fileResult" IS NULL));
-- A present candidate has a percentage 0-100 and marks inside 0...total.
ALTER TABLE "ExamResult" ADD CONSTRAINT "ExamResult_marks_check"
  CHECK ("absent" OR ("percentage" IS NOT NULL AND "percentage" BETWEEN 0 AND 100
     AND ("total" IS NULL OR "total" > 0)
     AND ("obtained" IS NULL OR "obtained" >= 0)
     AND ("obtained" IS NULL OR "total" IS NULL OR "obtained" <= "total")));

-- ============================================================== logs ======
-- In-app links are always paths inside the app.
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_message_check"
  CHECK (btrim("message") <> '' AND ("href" IS NULL OR "href" LIKE '/%'));
-- Actions look like "company.approved", "user.email-verified".
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_action_check"
  CHECK ("action" ~ '^[a-z]+\.[a-z-]+$' AND btrim("summary") <> '');
ALTER TABLE "EmailLog" ADD CONSTRAINT "EmailLog_sent_check"
  CHECK (("status" = 'sent') = ("sentAt" IS NOT NULL));
ALTER TABLE "EmailLog" ADD CONSTRAINT "EmailLog_to_check"
  CHECK ("to" LIKE '%@%' AND btrim("kind") <> '');
