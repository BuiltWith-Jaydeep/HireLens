// The database enforces the rules itself (phases.md B3): partial unique
// indexes, the stage-or-outcome rule, composite foreign keys and CHECKs.
// Runs against the Neon test branch, reset + demo-seeded first.
import { beforeAll, describe, expect, test } from "bun:test";
import { resolveSuperadmin, seedBase } from "../prisma/seed/base.js";
import { tableCounts } from "../prisma/seed/counts.js";
import { hashDemoPassword, seedDemo } from "../prisma/seed/demo.js";
import { nodeEnvOf } from "../prisma/seed/env.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";

beforeAll(resetAndSeed, DB_TIMEOUT);

/** Prisma's error for a database refusal, with the constraint name inside. */
async function refused(write: Promise<unknown>): Promise<string> {
  try {
    await write;
  } catch (err) {
    const e = err as { code?: string; message?: string; meta?: unknown };
    return `${e.code ?? ""} ${e.message ?? ""} ${JSON.stringify(e.meta ?? {})}`;
  }
  throw new Error("expected the database to refuse this write");
}

const admin = (id: string, email: string) => ({
  id,
  name: "Test Admin",
  email,
  role: "admin" as const,
  status: "pending" as const,
});

const company = (id: string, adminUserId: string, domainKey: string, status: "pending" | "active" | "rejected" = "pending") => ({
  id,
  name: `Test ${id}`,
  nameKey: `test ${id}`,
  website: `https://${domainKey}`,
  domainKey,
  linkedInUrl: "https://www.linkedin.com/company/test",
  industryId: "it-software",
  size: "size_1_10" as const,
  hqCity: "Surat",
  about: "A test company used by the schema tests.",
  status,
  adminUserId,
});

describe("seeds", () => {
  test(
    "the demo world has the mock's rows and ids",
    async () => {
      const counts = await tableCounts(prisma);
      expect(counts).toMatchObject({
        User: 30,
        Company: 5,
        Job: 11,
        PipelineStage: 50,
        Application: 47,
        AccessRequest: 4,
        PipelineTemplate: 9,
        Industry: 20,
        Notification: 17,
        AuditLog: 9,
        Evaluation: 6,
      });
      const ids = (await prisma.company.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((c) => c.id);
      expect(ids).toEqual(["co-1", "co-2", "co-3", "co-4", "co-5"]);
      const neha = await prisma.user.findUniqueOrThrow({ where: { id: "u-admin-1" } });
      expect(neha.companyId).toBe("co-1");
      expect(neha.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    },
    DB_TIMEOUT
  );

  test(
    "seeding twice gives identical row counts",
    async () => {
      const before = await tableCounts(prisma);
      const nodeEnv = nodeEnvOf();
      await seedBase(prisma, { nodeEnv, superadmin: resolveSuperadmin(process.env, nodeEnv) });
      await seedDemo(prisma, { passwordHash: await hashDemoPassword(process.env.DEMO_PASSWORD) });
      expect(await tableCounts(prisma)).toEqual(before);
    },
    DB_TIMEOUT
  );

  test("the base seed never overwrites a super-admin's edit", async () => {
    await prisma.industry.update({ where: { id: "media" }, data: { name: "Media & Film", nameKey: "media & film" } });
    const nodeEnv = nodeEnvOf();
    await seedBase(prisma, { nodeEnv, superadmin: resolveSuperadmin(process.env, nodeEnv) });
    expect((await prisma.industry.findUniqueOrThrow({ where: { id: "media" } })).name).toBe("Media & Film");
  }, DB_TIMEOUT);
});

describe("one live account per email", () => {
  test("a second live account with the same email is refused", async () => {
    const msg = await refused(
      prisma.user.create({ data: { id: "u-dup-1", name: "Copy", email: "neha@hirelens.com", role: "candidate", status: "active" } })
    );
    expect(msg).toContain("P2002");
  });

  test("the same email is allowed again after a soft delete", async () => {
    await prisma.user.create({ data: { id: "u-soft-1", name: "Old", email: "reuse@example.com", role: "candidate", status: "active" } });
    await prisma.user.update({ where: { id: "u-soft-1" }, data: { deletedAt: new Date() } });
    const again = await prisma.user.create({
      data: { id: "u-soft-2", name: "New", email: "reuse@example.com", role: "candidate", status: "active" },
    });
    expect(again.email).toBe("reuse@example.com");
  });

  test("emails must be stored lower-case", async () => {
    const msg = await refused(
      prisma.user.create({ data: { id: "u-upper", name: "Upper", email: "Upper@Example.com", role: "candidate", status: "active" } })
    );
    expect(msg).toContain("User_email_lower_check");
  });

  test("a candidate can't belong to a company", async () => {
    const msg = await refused(
      prisma.user.create({
        data: { id: "u-cand-co", name: "Cand", email: "cand-co@example.com", role: "candidate", status: "active", companyId: "co-1" },
      })
    );
    expect(msg).toContain("User_company_role_check");
  });
});

describe("one live company per website", () => {
  test("a second pending/active company for hirelens.com is refused", async () => {
    await prisma.user.create({ data: admin("u-adm-dup", "ceo@copy.com") });
    const msg = await refused(prisma.company.create({ data: company("co-dup", "u-adm-dup", "hirelens.com") }));
    expect(msg).toContain("P2002");
  });

  test("a REJECTED company never blocks its website", async () => {
    await prisma.user.create({ data: admin("u-adm-r1", "ceo1@fresh.in") });
    await prisma.user.create({ data: admin("u-adm-r2", "ceo2@fresh.in") });
    await prisma.company.create({ data: company("co-r1", "u-adm-r1", "fresh.in", "rejected") });
    const live = await prisma.company.create({ data: company("co-r2", "u-adm-r2", "fresh.in", "pending") });
    expect(live.domainKey).toBe("fresh.in");
  });

  test("a company has a listed industry or an 'other' text — exactly one", async () => {
    await prisma.user.create({ data: admin("u-adm-ind", "ceo@industry.in") });
    const msg = await refused(
      prisma.company.create({ data: { ...company("co-ind", "u-adm-ind", "industry.in"), industryOther: "Pottery" } })
    );
    expect(msg).toContain("Company_industry_check");
  });

  test("only one open name/website/LinkedIn change per company", async () => {
    const req = {
      kind: "company_change" as const,
      status: "pending" as const,
      userId: "u-admin-1",
      companyId: "co-1",
      verifiedAt: new Date(),
      changes: { name: { from: "HireLens Labs", to: "HireLens" } },
      expiresAt: new Date(Date.now() + 86_400_000),
    };
    await prisma.accessRequest.create({ data: { id: "req-chg-1", ...req } });
    const msg = await refused(prisma.accessRequest.create({ data: { id: "req-chg-2", ...req } }));
    expect(msg).toContain("P2002");
  });
});

describe("applications sit in a stage of their own job OR an outcome", () => {
  // u-cand-16 with their OWN resume (app-44's), so only the rule under test can refuse the row.
  const base = { candidateId: "u-cand-16", resumeId: "res-app-44" };

  test("both a stage and an outcome → refused", async () => {
    const msg = await refused(
      prisma.application.create({ data: { id: "app-x1", jobId: "job-3", stageId: "applied", outcome: "rejected", ...base } })
    );
    expect(msg).toContain("Application_stage_xor_outcome_check");
  });

  test("neither → refused", async () => {
    const msg = await refused(prisma.application.create({ data: { id: "app-x2", jobId: "job-3", ...base } }));
    expect(msg).toContain("Application_stage_xor_outcome_check");
  });

  test("a stage that only another job has → refused (composite foreign key)", async () => {
    // "tech" exists in job-2's pipeline, not in job-3's.
    const msg = await refused(prisma.application.create({ data: { id: "app-x3", jobId: "job-3", stageId: "tech", ...base } }));
    expect(msg).toContain("Application_jobId_stageId_fkey");
  });

  test("one application per job and candidate", async () => {
    // Priya (u-cand-1) already applied to job-1 (app-1).
    const msg = await refused(
      prisma.application.create({ data: { id: "app-x4", jobId: "job-1", candidateId: "u-cand-1", stageId: "applied", resumeId: "res-app-1" } })
    );
    expect(msg).toContain("P2002");
  });

  test("a stage that still holds applications can't be deleted", async () => {
    const msg = await refused(prisma.pipelineStage.delete({ where: { jobId_id: { jobId: "job-1", id: "screening" } } }));
    expect(msg).toContain("P2003");
  });
});

describe("exam results stay inside their job", () => {
  test("a result can't attach an application of another job", async () => {
    await prisma.examImport.create({
      data: {
        id: "exi-t1",
        jobId: "job-8",
        stageId: "exam-1",
        stageName: "Exam 1",
        fileName: "r.xlsx",
        source: "excel",
        rowCount: 1,
        imported: 1,
        unmatched: 0,
        needsReview: 0,
        excluded: 0,
        invalid: 0,
        importedById: "u-rec-1",
      },
    });
    // app-1 belongs to job-1, not job-8.
    const msg = await refused(
      prisma.examResult.create({
        data: {
          id: "exr-t1",
          jobId: "job-8",
          stageId: "exam-1",
          applicationId: "app-1",
          importId: "exi-t1",
          attempt: 1,
          percentage: 80,
          source: "excel",
          sourceRow: 2,
        },
      })
    );
    expect(msg).toContain("ExamResult_applicationId_jobId_fkey");
  });
});

describe("CHECK constraints", () => {
  test("evaluation scores are 1–10", async () => {
    const msg = await refused(
      prisma.evaluation.create({
        data: { id: "ev-x", applicationId: "app-1", recruiterId: "u-rec-1", score: 11, note: "too high", stageId: "screening", stageName: "Screening" },
      })
    );
    expect(msg).toContain("Evaluation_score_check");
  });

  test("vacancies ≥ 1 and salary max ≥ min", async () => {
    expect(await refused(prisma.job.update({ where: { id: "job-1" }, data: { vacancies: 0 } }))).toContain("Job_vacancies_check");
    expect(await refused(prisma.job.update({ where: { id: "job-1" }, data: { salaryMin: 900000, salaryMax: 100 } }))).toContain(
      "Job_salary_check"
    );
  });

  test("an exam stage needs its config; a normal stage has none", async () => {
    const msg = await refused(
      prisma.pipelineStage.update({ where: { jobId_id: { jobId: "job-1", id: "interview" } }, data: { type: "exam" } })
    );
    expect(msg).toContain("PipelineStage_exam_check");
  });

  test("exactly one default template", async () => {
    const msg = await refused(prisma.pipelineTemplate.update({ where: { id: "technical" }, data: { isDefault: true } }));
    expect(msg).toContain("P2002");
  });

  test("the hidden gate counter is a single row", async () => {
    expect(await refused(prisma.superadminGate.create({ data: { id: 2 } }))).toContain("SuperadminGate_single_row_check");
  });
});
