// DEMO seed — Neon dev + server tests ONLY (phases.md B3). Writes the mock
// world from shared/demo (the very rows the frontend mock starts from), with
// the same ids: companies co-1…co-5, users, jobs job-1…job-11 and their
// stage ids, applications, requests req-1…req-4, the company template,
// notifications and audit rows.
//
// Every demo account gets the bcrypt hash of DEMO_PASSWORD (server/.env, never
// in git) — also Rajesh's temporary password (he is "invited").
//
// Idempotent and ADD-ONLY like the base seed: a re-run adds missing rows and
// leaves existing ones alone. For a pristine demo world: `bun run db:reset:dev`
// then `bun run db:seed`. Callers must run guard.assertNotProduction first.
//
// Schema differences the seed bridges (the API will bridge them the same way):
//   • an application's stage → `stageId` (its job's stage) OR `outcome`
//     (rejected / withdrawn / declined);
//   • resumes → Resume rows: one per application (the file it was submitted
//     with) plus Priya's profile resume. No files exist in B2 yet (B6);
//   • phone lives on User (Priya's comes from her profile);
//   • the "Other" industry → industryId null + industryOther text.
import bcrypt from "bcryptjs";
import {
  mockApplications,
  mockEvaluations,
  mockExamImports,
  mockExamResults,
  mockJobs,
  mockNotifications,
  mockProfiles,
  mockUsers,
} from "@shared/demo/mockData.js";
import {
  mockAccessRequests,
  mockAuditLog,
  mockCompanies,
  mockPlatformNotifications,
  mockTemplates,
} from "@shared/demo/mockPlatform.js";
import { OTHER_INDUSTRY_ID } from "@shared/types/index.js";
import type { OutcomeStageId } from "@shared/types/index.js";
import { Prisma, type PrismaClient } from "../../src/generated/prisma/client.js";
import { enums } from "../../src/lib/enums.js";
import { BCRYPT_COST } from "../../src/lib/password.js";

export { BCRYPT_COST };

const OUTCOMES = new Set<string>(["rejected", "withdrawn", "declined"]);

const date = (iso: string) => new Date(iso);
const dateOrNull = (iso: string | null | undefined) => (iso ? new Date(iso) : null);
/** Plain JSON for a Json column (drops `undefined`, keeps the shape). */
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

/** The resume an application was submitted with. */
export const applicationResumeId = (appId: string) => `res-${appId}`;
/** A candidate's profile resume. */
export const profileResumeId = (userId: string) => `res-${userId}-profile`;

/** Same rule as every signup form: 8+ characters, a number, a symbol. */
export function demoPasswordProblem(password: string | undefined): string | null {
  if (!password) return "DEMO_PASSWORD is missing — add it to server/.env (it is never committed).";
  if (password.length < 8) return "DEMO_PASSWORD must have at least 8 characters.";
  if (!/[0-9]/.test(password)) return "DEMO_PASSWORD must contain a number.";
  if (!/[^A-Za-z0-9]/.test(password)) return "DEMO_PASSWORD must contain a symbol.";
  return null;
}

export async function hashDemoPassword(password: string | undefined): Promise<string> {
  const problem = demoPasswordProblem(password);
  if (problem) throw new Error(problem);
  return bcrypt.hash(password!, BCRYPT_COST);
}

export async function seedDemo(prisma: PrismaClient, opts: { passwordHash: string }): Promise<void> {
  const people = mockUsers.filter((u) => u.role !== "superadmin"); // the base seed owns u-super-1
  const profilePhone = new Map(mockProfiles.map((p) => [p.userId, p.phone]));

  await prisma.$transaction(
    async (tx) => {
      // 1. People — without their company first: an admin row must exist
      //    before its company can point at it (Company.adminUserId).
      await tx.user.createMany({
        data: people.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email.toLowerCase(),
          passwordHash: opts.passwordHash,
          role: enums.role.toDb(u.role),
          status: enums.userStatus.toDb(u.status),
          companyId: null,
          phone: u.phone ?? profilePhone.get(u.id) ?? null,
          designation: u.designation ?? null,
          linkedIn: u.linkedIn ?? null,
          emailVerifiedAt: dateOrNull(u.emailVerifiedAt),
          // An invited recruiter's temporary password (DEMO_PASSWORD) counts from the seeding.
          tempPasswordIssuedAt: u.status === "invited" ? new Date() : null,
          deletedAt: dateOrNull(u.deletedAt),
          createdAt: date(u.createdAt),
        })),
        skipDuplicates: true,
      });

      // 2. Companies.
      await tx.company.createMany({
        data: mockCompanies.map((c) => {
          const other = c.industryId === OTHER_INDUSTRY_ID;
          return {
            id: c.id,
            name: c.name,
            nameKey: c.nameKey,
            website: c.website,
            domainKey: c.domainKey,
            sharedHost: c.sharedHost,
            linkedInUrl: c.linkedInUrl,
            linkedInKey: c.linkedInKey,
            industryId: other ? null : c.industryId,
            industryOther: other ? (c.industryOther ?? "Other") : null,
            size: enums.companySize.toDb(c.size),
            hqCity: c.hqCity,
            foundedYear: c.foundedYear,
            about: c.about,
            logoKey: null, // logos are B2 files (B6); the mock's data URLs aren't migrated
            status: enums.companyStatus.toDb(c.status),
            adminUserId: c.adminUserId,
            rejectionReason: c.rejectionReason,
            approvedAt: dateOrNull(c.approvedAt),
            disabledAt: dateOrNull(c.disabledAt),
            createdAt: date(c.createdAt),
            updatedAt: date(c.updatedAt),
          };
        }),
        skipDuplicates: true,
      });

      // 3. …then link the recruiters and admins to their company.
      const byCompany = new Map<string, string[]>();
      for (const u of people) {
        if (u.companyId) byCompany.set(u.companyId, [...(byCompany.get(u.companyId) ?? []), u.id]);
      }
      for (const [companyId, ids] of byCompany) {
        await tx.user.updateMany({ where: { id: { in: ids }, companyId: null }, data: { companyId } });
      }

      // 4. Resumes: the one each application was submitted with + Priya's profile resume.
      await tx.resume.createMany({
        data: [
          ...mockApplications.flatMap((a) =>
            a.resume
              ? [
                  {
                    id: applicationResumeId(a.id),
                    candidateId: a.candidateId,
                    key: a.resume.key,
                    fileName: a.resume.fileName,
                    sizeBytes: a.resume.sizeBytes,
                    uploadedAt: date(a.resume.uploadedAt),
                  },
                ]
              : []
          ),
          ...mockProfiles.flatMap((p) =>
            p.resume
              ? [
                  {
                    id: profileResumeId(p.userId),
                    candidateId: p.userId,
                    key: p.resume.key,
                    fileName: p.resume.fileName,
                    sizeBytes: p.resume.sizeBytes,
                    uploadedAt: date(p.resume.uploadedAt),
                    generalScore: p.resume.generalScore ?? null,
                    generalFeedback: p.resume.generalFeedback ?? [],
                    scoredAt: dateOrNull(p.resume.scoredAt),
                  },
                ]
              : []
          ),
        ],
        skipDuplicates: true,
      });

      // 5. Candidate profiles.
      await tx.candidateProfile.createMany({
        data: mockProfiles.map((p) => ({
          userId: p.userId,
          headline: p.headline,
          location: p.location,
          skills: p.skills,
          linkedIn: p.linkedIn ?? null,
          portfolio: p.portfolio ?? null,
          resumeId: p.resume ? profileResumeId(p.userId) : null,
        })),
        skipDuplicates: true,
      });

      // 6. Jobs and their own pipelines.
      await tx.job.createMany({
        data: mockJobs.map((j) => ({
          id: j.id,
          companyId: j.companyId,
          title: j.title,
          description: j.description,
          responsibilities: j.responsibilities,
          requirements: j.requirements,
          location: j.location,
          type: enums.jobType.toDb(j.type),
          salaryMin: j.salaryMin,
          salaryMax: j.salaryMax,
          vacancies: j.vacancies,
          status: enums.jobStatus.toDb(j.status),
          postedByRecruiterId: j.postedByRecruiterId,
          closeRequestedAt: dateOrNull(j.closeRequestedAt),
          closedAt: dateOrNull(j.closedAt),
          capacityNotifiedAt: dateOrNull(j.capacityNotifiedAt),
          createdAt: date(j.createdAt),
        })),
        skipDuplicates: true,
      });
      await tx.pipelineStage.createMany({
        data: mockJobs.flatMap((j) =>
          j.pipeline.map((s) => ({
            jobId: j.id,
            id: s.id,
            name: s.name,
            order: s.order,
            type: enums.stageType.toDb(s.type ?? "normal"),
            ...(s.type === "exam" && s.exam ? { exam: json(s.exam) } : {}),
          }))
        ),
        skipDuplicates: true,
      });

      // 7. Applications: a stage of their job OR a system outcome.
      await tx.application.createMany({
        data: mockApplications.map((a) => {
          const outcome = OUTCOMES.has(a.stageId) ? (a.stageId as OutcomeStageId) : null;
          return {
            id: a.id,
            jobId: a.jobId,
            candidateId: a.candidateId,
            stageId: outcome ? null : a.stageId,
            outcome: outcome ? enums.applicationOutcome.toDb(outcome) : null,
            resumeId: applicationResumeId(a.id),
            coverNote: a.coverNote ?? null,
            rejectionReason: a.rejectionReason ?? null,
            declineReason: a.declineReason ?? null,
            matchScore: a.matchScore ?? null,
            matchFeedback: a.matchFeedback ?? [],
            createdAt: date(a.createdAt),
            updatedAt: date(a.updatedAt),
          };
        }),
        skipDuplicates: true,
      });
      await tx.stageEvent.createMany({
        data: mockApplications.flatMap((a) =>
          a.timeline.map((e, i) => ({
            id: `evt-${a.id}-${i}`,
            applicationId: a.id,
            stageId: e.stageId,
            stageName: e.stageName,
            kind: enums.stageKind.toDb(e.kind),
            label: e.label,
            at: date(e.at),
          }))
        ),
        skipDuplicates: true,
      });
      await tx.evaluation.createMany({
        data: mockEvaluations.map((e) => ({
          id: e.id,
          applicationId: e.applicationId,
          recruiterId: e.recruiterId,
          score: e.score,
          note: e.note,
          stageId: e.stageId,
          stageName: e.stageName,
          createdAt: date(e.createdAt),
        })),
        skipDuplicates: true,
      });

      // 8. Exam imports/results (none are seeded today — the sample files fill them).
      await tx.examImport.createMany({
        data: mockExamImports.map((x) => ({
          id: x.id,
          jobId: x.jobId,
          stageId: x.stageId,
          stageName: x.stageName,
          fileName: x.fileName,
          source: enums.examSource.toDb(x.source),
          rowCount: x.rowCount,
          imported: x.imported,
          unmatched: x.unmatched,
          needsReview: x.needsReview,
          excluded: x.excluded,
          invalid: x.invalid,
          importedById: x.importedBy,
          createdAt: date(x.createdAt),
        })),
        skipDuplicates: true,
      });
      await tx.examResult.createMany({
        data: mockExamResults.map((r) => ({
          id: r.id,
          jobId: r.jobId,
          stageId: r.stageId,
          applicationId: r.applicationId, // the candidate is the application's — not stored
          importId: r.importId,
          attempt: r.attempt,
          absent: r.absent,
          obtained: r.obtained,
          total: r.total,
          percentage: r.percentage,
          fileResult: r.fileResult ? enums.passFail.toDb(r.fileResult) : null,
          fileCategory: r.fileCategory ?? null,
          correct: r.correct ?? null,
          incorrect: r.incorrect ?? null,
          rank: r.rank ?? null,
          externalId: r.externalId ?? null,
          attemptLabel: r.attemptLabel ?? null,
          source: enums.examSource.toDb(r.source),
          sourceRow: r.sourceRow,
          createdAt: date(r.createdAt),
        })),
        skipDuplicates: true,
      });

      // 9. The company's own pipeline template (global ones come from the base seed).
      await tx.pipelineTemplate.createMany({
        data: mockTemplates
          .filter((t) => t.scope === "company")
          .map((t) => ({
            id: t.id,
            name: t.name,
            nameKey: t.name.toLowerCase(),
            description: t.description,
            stages: t.stages,
            examStages: t.examStages ?? [],
            scope: enums.templateScope.toDb(t.scope),
            companyId: t.companyId,
            createdById: t.createdById,
            isDefault: t.isDefault === true,
            createdAt: date(t.createdAt),
          })),
        skipDuplicates: true,
      });

      // 10. Access requests waiting for review.
      await tx.accessRequest.createMany({
        data: mockAccessRequests.map((r) => ({
          id: r.id,
          kind: enums.accessRequestKind.toDb(r.kind),
          status: enums.accessRequestStatus.toDb(r.status),
          userId: r.userId,
          companyId: r.companyId,
          matchedBy: r.matchedBy ? enums.matchedBy.toDb(r.matchedBy) : null,
          ...(r.submitted ? { submitted: json(r.submitted) } : {}),
          ...(r.changes ? { changes: json(r.changes) } : {}),
          flags: json(r.flags),
          verifiedAt: dateOrNull(r.verifiedAt),
          reviewerId: r.reviewerId,
          reviewedAt: dateOrNull(r.reviewedAt),
          rejectionReason: r.rejectionReason,
          expiresAt: date(r.expiresAt),
          createdAt: date(r.createdAt),
        })),
        skipDuplicates: true,
      });

      // 11. Notifications and the audit log.
      await tx.notification.createMany({
        data: [...mockPlatformNotifications, ...mockNotifications].map((n) => ({
          id: n.id,
          userId: n.userId,
          kind: enums.notificationKind.toDb(n.kind),
          message: n.message,
          read: n.read,
          href: n.href ?? null,
          jobId: n.jobId ?? null,
          createdAt: date(n.createdAt),
        })),
        skipDuplicates: true,
      });
      await tx.auditLog.createMany({
        data: mockAuditLog.map((e) => ({
          id: e.id,
          actorId: e.actorId,
          actorName: e.actorName,
          actorRole: enums.actorRole.toDb(e.actorRole),
          companyId: e.companyId,
          action: e.action,
          targetType: enums.auditTargetType.toDb(e.targetType),
          targetId: e.targetId,
          summary: e.summary,
          createdAt: date(e.createdAt),
        })),
        skipDuplicates: true,
      });
    },
    { timeout: 120_000, maxWait: 20_000 }
  );
}
