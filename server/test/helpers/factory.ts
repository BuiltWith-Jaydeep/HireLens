// Row factories for the database tests: each makes ONE valid row (plus what it
// needs) with fresh ids, so a test can then change a single thing and see the
// database accept or refuse it.
import { newId } from "../../src/lib/ids.js";
import { prisma } from "../../src/lib/db.js";
import type { Prisma } from "../../src/generated/prisma/client.js";

/**
 * What the database said when it refused a write: Prisma's code (P2002 unique,
 * P2003 foreign key…), the message and the constraint name. Throws when the
 * write was ACCEPTED. (bun's `expect().rejects` hangs on promises that wait for
 * the database, so refusals are caught by hand.)
 */
export async function refused(write: PromiseLike<unknown>): Promise<string> {
  try {
    await write;
  } catch (err) {
    const e = err as { code?: string; message?: string; meta?: unknown };
    return `${e.code ?? ""} ${e.message ?? ""} ${JSON.stringify(e.meta ?? {})}`;
  }
  throw new Error("expected the database to refuse this write, but it was accepted");
}

export const future = (ms = 86_400_000) => new Date(Date.now() + ms);
export const past = (ms = 86_400_000) => new Date(Date.now() - ms);

export async function mkUser(over: Partial<Prisma.UserUncheckedCreateInput> = {}) {
  const id = newId("user");
  return prisma.user.create({
    data: { id, name: "Test Person", email: `${id}@test.example`, role: "candidate", status: "active", ...over },
  });
}

/** A valid company row (not yet saved) for the given admin. */
export function companyData(adminUserId: string, over: Partial<Prisma.CompanyUncheckedCreateInput> = {}) {
  const id = newId("company");
  return {
    id,
    name: `Company ${id}`,
    nameKey: `company ${id}`,
    website: `https://${id}.example`,
    domainKey: `${id}.example`,
    linkedInUrl: `https://www.linkedin.com/company/${id}`,
    industryId: "it-software",
    size: "size_1_10" as const,
    hqCity: "Surat",
    about: "A company created by the database tests to exercise one rule at a time.",
    status: "pending" as const,
    adminUserId,
    ...over,
  };
}

/** A company with its admin, linked both ways (the signup order: user → company → link). */
export async function mkCompany(over: Partial<Prisma.CompanyUncheckedCreateInput> = {}) {
  const admin = await mkUser({ role: "admin", status: "pending" });
  const company = await prisma.company.create({ data: companyData(admin.id, over) });
  await prisma.user.update({ where: { id: admin.id }, data: { companyId: company.id } });
  return { company, admin };
}

export async function mkActiveCompany() {
  const made = await mkCompany({ status: "active", approvedAt: new Date() });
  const recruiter = await mkUser({ role: "recruiter", status: "active", companyId: made.company.id });
  return { ...made, recruiter };
}

/** A published job of the seeded company co-1 (owner u-rec-1) with its own pipeline. */
export async function mkJob(over: Partial<Prisma.JobUncheckedCreateInput> = {}, stageIds = ["applied", "mid", "final"]) {
  const id = newId("job");
  const job = await prisma.job.create({
    data: {
      id,
      companyId: "co-1",
      title: "Test Role",
      type: "full_time",
      vacancies: 2,
      status: "published",
      postedByRecruiterId: "u-rec-1",
      ...over,
    },
  });
  await prisma.pipelineStage.createMany({
    data: stageIds.map((sid, order) => ({ jobId: id, id: sid, name: `Stage ${sid}`, order })),
  });
  return job;
}

export async function mkResume(candidateId: string, over: Partial<Prisma.ResumeUncheckedCreateInput> = {}) {
  const id = newId("resume");
  return prisma.resume.create({
    data: { id, candidateId, key: `resumes/${candidateId}/${id}.pdf`, fileName: "resume.pdf", sizeBytes: 123_456, ...over },
  });
}

/** A fresh candidate applying to `jobId` with their own resume, in the Applied stage. */
export async function mkApplication(jobId: string, over: Partial<Prisma.ApplicationUncheckedCreateInput> = {}) {
  const candidate = await mkUser();
  const resume = await mkResume(candidate.id);
  const application = await prisma.application.create({
    data: { id: newId("application"), jobId, candidateId: candidate.id, stageId: "applied", resumeId: resume.id, ...over },
  });
  return { application, candidate, resume };
}

/** A job with an exam stage ("exam") and one import batch for it. */
export async function mkExamJob() {
  const id = newId("job");
  const job = await prisma.job.create({
    data: { id, companyId: "co-1", title: "Exam Role", type: "full_time", vacancies: 5, status: "published", postedByRecruiterId: "u-rec-1" },
  });
  const exam = { maxMarks: 50, passPercent: 40, eligibility: "in-stage", categories: [] };
  await prisma.pipelineStage.createMany({
    data: [
      { jobId: id, id: "applied", name: "Applied", order: 0 },
      { jobId: id, id: "exam", name: "Exam", order: 1, type: "exam", exam },
      { jobId: id, id: "interview", name: "Interview", order: 2 },
      { jobId: id, id: "final", name: "Selected", order: 3 },
    ],
  });
  const batch = await mkExamImport(id, "exam");
  return { job, batch };
}

export async function mkExamImport(jobId: string, stageId: string, over: Partial<Prisma.ExamImportUncheckedCreateInput> = {}) {
  return prisma.examImport.create({
    data: {
      id: newId("examImport"),
      jobId,
      stageId,
      stageName: "Exam",
      fileName: "results.xlsx",
      source: "excel",
      rowCount: 10,
      imported: 8,
      unmatched: 1,
      needsReview: 1,
      excluded: 0,
      invalid: 0,
      importedById: "u-rec-1",
      ...over,
    },
  });
}

export { newId, prisma };
