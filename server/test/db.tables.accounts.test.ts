// Every table, normal + edge scenarios — part 1: people, tenants, signup and
// security tables. Each test changes ONE thing on a valid row and checks the
// database accepts or refuses it (by constraint name).
//   User · Company · CandidateProfile · Resume · AccessRequest ·
//   VerificationCode · SetupTicket · SuperadminGate · RateLimit · Upload
import { beforeAll, describe, expect, test } from "bun:test";
import { DB_TIMEOUT, resetAndSeed } from "./helpers/db.js";
import { companyData, future, mkCompany, mkResume, mkUser, newId, past, prisma, refused } from "./helpers/factory.js";

beforeAll(resetAndSeed, DB_TIMEOUT);

const T = 30_000;

// ===================================================================== User ===
describe("User", () => {
  test("normal: create → read → update → soft delete", async () => {
    const u = await mkUser({ name: "Asha Rao", phone: "9876543210" });
    expect(u.tokenVersion).toBe(0);
    expect(u.companyId).toBeNull();
    expect(u.deletedAt).toBeNull();

    await new Promise((r) => setTimeout(r, 20));
    const renamed = await prisma.user.update({ where: { id: u.id }, data: { name: "Asha R. Rao", tokenVersion: { increment: 1 } } });
    expect(renamed.tokenVersion).toBe(1);
    expect(renamed.updatedAt.getTime()).toBeGreaterThan(u.updatedAt.getTime());

    const gone = await prisma.user.update({ where: { id: u.id }, data: { deletedAt: new Date(), status: "disabled" } });
    expect(gone.deletedAt).not.toBeNull();
    expect(await prisma.user.count({ where: { id: u.id } })).toBe(1); // the row stays (soft delete)
  }, T);

  test("normal: a recruiter belongs to a company; a recruiter may briefly have none (signup order)", async () => {
    const r = await mkUser({ role: "recruiter", companyId: "co-1" });
    expect(r.companyId).toBe("co-1");
    const pending = await mkUser({ role: "admin", status: "pending" });
    expect(pending.companyId).toBeNull();
  }, T);

  test("edge: names in any script, with apostrophes, accents and emoji, come back unchanged", async () => {
    for (const name of ["Joseph D'Souza", "Anne-Marie O’Neil", "José Álvarez", "प्रिया शर्मा", "李小龙", "Zoë 🚀", "x".repeat(5000)]) {
      const u = await mkUser({ name });
      expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).name).toBe(name);
    }
  }, T);

  test("edge: empty or blank name → refused", async () => {
    expect(await refused(mkUser({ name: "" }))).toContain("User_name_check");
    expect(await refused(mkUser({ name: "   " }))).toContain("User_name_check");
  }, T);

  test("edge: email must be lower-case, have one @ and no spaces", async () => {
    expect(await refused(mkUser({ email: "Mixed@Example.com" }))).toContain("User_email_lower_check");
    expect(await refused(mkUser({ email: "no-at-sign.example.com" }))).toContain("User_email_format_check");
    expect(await refused(mkUser({ email: "two@@example.com" }))).toContain("User_email_format_check");
    expect(await refused(mkUser({ email: "has space@example.com" }))).toContain("User_email_format_check");
    expect(await refused(mkUser({ email: "" }))).toContain("User_email_format_check");
    const plus = await mkUser({ email: `you+tag.${newId("user")}@gmail.com` }); // Gmail aliases are fine
    expect(plus.email).toContain("+tag");
  }, T);

  test("edge: one LIVE account per email; soft-deleted rows don't count", async () => {
    const email = `${newId("user")}@dup.example`;
    const first = await mkUser({ email });
    expect(await refused(mkUser({ email }))).toContain("P2002");
    await prisma.user.update({ where: { id: first.id }, data: { deletedAt: new Date() } });
    const second = await mkUser({ email });
    await prisma.user.update({ where: { id: second.id }, data: { deletedAt: new Date() } });
    const third = await mkUser({ email }); // two deleted + one live with the same email
    expect(await prisma.user.count({ where: { email } })).toBe(3);
    expect(await refused(prisma.user.update({ where: { id: first.id }, data: { deletedAt: null } }))).toContain("P2002"); // can't "undelete" into a clash
    expect(third.email).toBe(email);
  }, T);

  test("edge: two signups with the same email at the same moment → exactly one wins", async () => {
    const email = `${newId("user")}@race.example`;
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => mkUser({ email })));
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(await prisma.user.count({ where: { email, deletedAt: null } })).toBe(1);
  }, T);

  test("edge: candidates and the super-admin can't have a company; tokenVersion can't go negative", async () => {
    expect(await refused(mkUser({ role: "candidate", companyId: "co-1" }))).toContain("User_company_role_check");
    expect(await refused(mkUser({ role: "superadmin", companyId: "co-1" }))).toContain("User_company_role_check");
    expect(await refused(mkUser({ tokenVersion: -1 }))).toContain("User_tokenVersion_check");
  }, T);

  test("edge: unknown company, unknown role, and a NUL character are refused", async () => {
    expect(await refused(mkUser({ role: "recruiter", companyId: "co-does-not-exist" }))).toContain("P2003");
    expect(await refused(prisma.$executeRawUnsafe(`UPDATE "User" SET "role" = 'owner' WHERE "id" = 'u-cand-1'`))).toMatch(/enum|22P02/i);
    // Postgres text can't hold \u0000 — routes must strip it or answer 400 (B5+), never 500.
    expect(await refused(mkUser({ name: "bad\u0000name" }))).toMatch(/0x00|null|22021|invalid byte/i);
  }, T);

  test("edge: a user with history can't be hard-deleted", async () => {
    expect(await refused(prisma.user.delete({ where: { id: "u-cand-1" } }))).toContain("P2003"); // Priya has applications
    expect(await refused(prisma.user.delete({ where: { id: "u-admin-1" } }))).toContain("P2003"); // Neha is a company's admin
  }, T);
});

// ================================================================== Company ===
describe("Company", () => {
  test("normal: pending → approved → disabled → enabled", async () => {
    const { company, admin } = await mkCompany();
    expect(company.status).toBe("pending");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).companyId).toBe(company.id);

    const active = await prisma.company.update({ where: { id: company.id }, data: { status: "active", approvedAt: new Date() } });
    expect(active.approvedAt).not.toBeNull();
    const disabled = await prisma.company.update({ where: { id: company.id }, data: { status: "disabled", disabledAt: new Date() } });
    expect(disabled.status).toBe("disabled");
    const enabled = await prisma.company.update({ where: { id: company.id }, data: { status: "active", disabledAt: null } });
    expect(enabled.disabledAt).toBeNull();
    expect(enabled.approvedAt).not.toBeNull(); // the approval date survives a disable/enable
  }, T);

  test("normal: rejected with a reason; profile fields can change freely", async () => {
    const { company } = await mkCompany();
    const rejected = await prisma.company.update({ where: { id: company.id }, data: { status: "rejected", rejectionReason: "Website does not exist." } });
    expect(rejected.rejectionReason).toBe("Website does not exist.");
    const edited = await prisma.company.update({ where: { id: company.id }, data: { size: "size_1000_plus", hqCity: "Pune", foundedYear: 2020, logoKey: "logos/x/y.png" } });
    expect(edited.size).toBe("size_1000_plus");
  }, T);

  test("edge: status and its dates must agree", async () => {
    const { company } = await mkCompany();
    const id = company.id;
    expect(await refused(prisma.company.update({ where: { id }, data: { status: "active" } }))).toContain("Company_approved_check");
    expect(await refused(prisma.company.update({ where: { id }, data: { disabledAt: new Date() } }))).toContain("Company_disabled_check");
    await prisma.company.update({ where: { id }, data: { status: "active", approvedAt: new Date() } });
    expect(await refused(prisma.company.update({ where: { id }, data: { status: "disabled" } }))).toContain("Company_disabled_check");
  }, T);

  test("edge: a listed industry OR an 'other' text — exactly one", async () => {
    const admin = await mkUser({ role: "admin", status: "pending" });
    expect(await refused(prisma.company.create({ data: companyData(admin.id, { industryOther: "Pottery" }) }))).toContain("Company_industry_check");
    expect(await refused(prisma.company.create({ data: companyData(admin.id, { industryId: null }) }))).toContain("Company_industry_check");
    expect(await refused(prisma.company.create({ data: companyData(admin.id, { industryId: "no-such-industry" }) }))).toContain("P2003");
    const other = await prisma.company.create({ data: companyData(admin.id, { industryId: null, industryOther: "Pottery studio" }) });
    expect(other.industryOther).toBe("Pottery studio");
  }, T);

  test("edge: founded year 1800–2100; names can't be blank", async () => {
    const mk = async (over: Parameters<typeof companyData>[1]) => {
      const admin = await mkUser({ role: "admin", status: "pending" });
      return prisma.company.create({ data: companyData(admin.id, over) });
    };
    expect(await refused(mk({ foundedYear: 1799 }))).toContain("Company_foundedYear_check");
    expect(await refused(mk({ foundedYear: 2101 }))).toContain("Company_foundedYear_check");
    expect((await mk({ foundedYear: 1800 })).foundedYear).toBe(1800);
    expect((await mk({ foundedYear: null })).foundedYear).toBeNull();
    expect(await refused(mk({ name: "  " }))).toContain("Company_name_check");
    expect(await refused(mk({ domainKey: "" }))).toContain("Company_name_check");
  }, T);

  test("edge: one live company per website; rejected ones never block it", async () => {
    const domainKey = `${newId("company")}.in`;
    const first = await mkCompany({ domainKey });
    expect(await refused(mkCompany({ domainKey }))).toContain("P2002"); // pending blocks
    await prisma.company.update({ where: { id: first.company.id }, data: { status: "active", approvedAt: new Date() } });
    expect(await refused(mkCompany({ domainKey }))).toContain("P2002"); // active blocks
    await prisma.company.update({ where: { id: first.company.id }, data: { status: "disabled", disabledAt: new Date() } });
    expect(await refused(mkCompany({ domainKey }))).toContain("P2002"); // disabled blocks

    const other = `${newId("company")}.in`;
    await mkCompany({ domainKey: other, status: "rejected" });
    await mkCompany({ domainKey: other, status: "rejected" }); // two rejected: fine
    const live = await mkCompany({ domainKey: other });
    expect(live.company.domainKey).toBe(other);
    // …and a rejected one can't come back to life over the live one.
    const stale = await prisma.company.findFirstOrThrow({ where: { domainKey: other, status: "rejected" } });
    expect(await refused(prisma.company.update({ where: { id: stale.id }, data: { status: "pending" } }))).toContain("P2002");
  }, T);

  test("edge: two registrations of one website at the same moment → exactly one wins", async () => {
    const domainKey = `${newId("company")}.race`;
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => mkCompany({ domainKey })));
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
  }, T);

  test("edge: one company per admin; the admin must exist", async () => {
    const { admin } = await mkCompany();
    expect(await refused(prisma.company.create({ data: companyData(admin.id) }))).toContain("P2002");
    expect(await refused(prisma.company.create({ data: companyData("u-nobody") }))).toContain("P2003");
  }, T);

  test("edge: a failed signup transaction leaves nothing behind", async () => {
    const email = `${newId("user")}@atomic.example`;
    const attempt = prisma.$transaction(async (tx) => {
      const admin = await tx.user.create({ data: { id: newId("user"), name: "Half Done", email, role: "admin", status: "pending" } });
      await tx.company.create({ data: companyData(admin.id, { domainKey: "hirelens.com" }) }); // taken → fails
    });
    expect(await refused(attempt)).toContain("P2002");
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  }, T);

  test("edge: a company with jobs or members can't be deleted", async () => {
    expect(await refused(prisma.company.delete({ where: { id: "co-1" } }))).toContain("P2003");
  }, T);
});

// ========================================================= CandidateProfile ===
describe("CandidateProfile", () => {
  test("normal: create with a resume, then edit", async () => {
    const u = await mkUser();
    const resume = await mkResume(u.id);
    const p = await prisma.candidateProfile.create({
      data: { userId: u.id, headline: "Frontend Developer", location: "Pune", skills: ["React", "TypeScript"], resumeId: resume.id },
    });
    expect(p.skills).toEqual(["React", "TypeScript"]);
    const edited = await prisma.candidateProfile.update({ where: { userId: u.id }, data: { skills: [], portfolio: "https://x.dev" } });
    expect(edited.skills).toEqual([]);
  }, T);

  test("normal: a profile needs nothing but its user (all defaults)", async () => {
    const u = await mkUser();
    const p = await prisma.candidateProfile.create({ data: { userId: u.id } });
    expect([p.headline, p.location, p.skills, p.resumeId, p.linkedIn]).toEqual(["", "", [], null, null]);
  }, T);

  test("edge: skills keep their order and odd characters; at most 20", async () => {
    const u = await mkUser();
    const skills = ["C++", "C#", 'He said "hi"', "a,b", "{curly}", "Node.js", "日本語", "  spaced  ", ""];
    const p = await prisma.candidateProfile.create({ data: { userId: u.id, skills } });
    expect(p.skills).toEqual(skills);
    const twenty = Array.from({ length: 20 }, (_, i) => `s${i}`);
    await prisma.candidateProfile.update({ where: { userId: u.id }, data: { skills: twenty } });
    expect(await refused(prisma.candidateProfile.update({ where: { userId: u.id }, data: { skills: [...twenty, "one-too-many"] } }))).toContain(
      "CandidateProfile_skills_check"
    );
  }, T);

  test("edge: one profile per user; the user must exist", async () => {
    const u = await mkUser();
    await prisma.candidateProfile.create({ data: { userId: u.id } });
    expect(await refused(prisma.candidateProfile.create({ data: { userId: u.id } }))).toContain("P2002");
    expect(await refused(prisma.candidateProfile.create({ data: { userId: "u-nobody" } }))).toContain("P2003");
  }, T);

  test("edge: the profile's resume must be the candidate's OWN resume", async () => {
    const mine = await mkUser();
    const someoneElse = await mkUser();
    const theirResume = await mkResume(someoneElse.id);
    expect(await refused(prisma.candidateProfile.create({ data: { userId: mine.id, resumeId: theirResume.id } }))).toContain("P2003");
    expect(await refused(prisma.candidateProfile.create({ data: { userId: mine.id, resumeId: "res-nothing" } }))).toContain("P2003");
  }, T);
});

// =================================================================== Resume ===
describe("Resume", () => {
  test("normal: upload → score → replace", async () => {
    const u = await mkUser();
    const r = await mkResume(u.id);
    expect([r.generalScore, r.scoredAt, r.generalFeedback]).toEqual([null, null, []]);
    const scored = await prisma.resume.update({
      where: { id: r.id },
      data: { generalScore: 82, generalFeedback: ["Add numbers to your impact.", "Shorten the summary."], scoredAt: new Date() },
    });
    expect(scored.generalFeedback.length).toBe(2);
    const newer = await mkResume(u.id); // a replacement is a NEW row; the old one stays for old applications
    expect(await prisma.resume.count({ where: { candidateId: u.id } })).toBe(2);
    expect(newer.id).not.toBe(r.id);
  }, T);

  test("edge: score 0 and 100 are fine; -1 and 101 are not; score and its time come together", async () => {
    const u = await mkUser();
    for (const s of [0, 100]) expect((await mkResume(u.id, { generalScore: s, scoredAt: new Date() })).generalScore).toBe(s);
    expect(await refused(mkResume(u.id, { generalScore: -1, scoredAt: new Date() }))).toContain("Resume_generalScore_check");
    expect(await refused(mkResume(u.id, { generalScore: 101, scoredAt: new Date() }))).toContain("Resume_generalScore_check");
    expect(await refused(mkResume(u.id, { generalScore: 70 }))).toContain("Resume_scored_check");
    expect(await refused(mkResume(u.id, { scoredAt: new Date() }))).toContain("Resume_scored_check");
  }, T);

  test("edge: size > 0, a real key and file name, unique key, existing owner", async () => {
    const u = await mkUser();
    expect(await refused(mkResume(u.id, { sizeBytes: 0 }))).toContain("Resume_sizeBytes_check");
    expect(await refused(mkResume(u.id, { sizeBytes: -5 }))).toContain("Resume_sizeBytes_check");
    expect((await mkResume(u.id, { sizeBytes: 5 * 1024 * 1024 })).sizeBytes).toBe(5_242_880); // the 5 MB limit fits
    expect(await refused(mkResume(u.id, { fileName: " " }))).toContain("Resume_key_check");
    expect(await refused(mkResume(u.id, { key: "" }))).toContain("Resume_key_check");
    const r = await mkResume(u.id);
    expect(await refused(mkResume(u.id, { key: r.key }))).toContain("P2002");
    expect(await refused(mkResume("u-nobody"))).toContain("P2003");
    // B6: the content hash (64 lower-case hex) and the warning badge.
    const hash = "0123456789abcdef".repeat(4);
    const flagged = await mkResume(u.id, { sha256: hash, warning: "not_resume" });
    expect([flagged.sha256, flagged.warning]).toEqual([hash, "not_resume"]);
    expect((await mkResume(u.id, { sha256: hash })).sha256).toBe(hash); // the same bytes twice is the route's job to avoid, not the table's
    expect(await refused(mkResume(u.id, { sha256: "xyz" }))).toContain("Resume_sha256_check");
    expect(await refused(mkResume(u.id, { sha256: hash.toUpperCase() }))).toContain("Resume_sha256_check");
  }, T);

  test("edge: odd file names survive; a resume in use can't be deleted", async () => {
    const u = await mkUser();
    const name = "résumé (final) v2 – कॉपी.PDF";
    expect((await mkResume(u.id, { fileName: name })).fileName).toBe(name);
    expect(await refused(prisma.resume.delete({ where: { id: "res-app-1" } }))).toContain("P2003"); // app-1 was submitted with it
  }, T);
});

// ============================================================ AccessRequest ===
describe("AccessRequest", () => {
  const base = (userId: string, companyId: string) => ({ id: newId("accessRequest"), userId, companyId, expiresAt: future() });

  test("normal: company registration — unverified → pending → approved", async () => {
    const { company, admin } = await mkCompany();
    const r = await prisma.accessRequest.create({
      data: { ...base(admin.id, company.id), kind: "company_registration", status: "unverified", submitted: { name: company.name, website: company.website, linkedInUrl: company.linkedInUrl } },
    });
    expect(r.flags).toEqual([]);
    const pending = await prisma.accessRequest.update({ where: { id: r.id }, data: { status: "pending", verifiedAt: new Date(), expiresAt: future(5 * 86_400_000) } });
    expect(pending.status).toBe("pending");
    const approved = await prisma.accessRequest.update({ where: { id: r.id }, data: { status: "approved", reviewerId: "u-super-1", reviewedAt: new Date() } });
    expect(approved.reviewerId).toBe("u-super-1");
  }, T);

  test("normal: recruiter join (matched by website, with flags) → rejected with a reason", async () => {
    const u = await mkUser({ role: "recruiter", status: "pending", companyId: "co-1" });
    const flags = [{ code: "free-email", message: "Gmail address — “not” a company one ✓", severity: "info" }];
    const r = await prisma.accessRequest.create({
      data: { ...base(u.id, "co-1"), kind: "recruiter_join", status: "pending", matchedBy: "website", verifiedAt: new Date(), flags },
    });
    expect(r.flags).toEqual(flags); // JSON round-trips, unicode included
    const rejected = await prisma.accessRequest.update({
      where: { id: r.id },
      data: { status: "rejected", reviewerId: "u-admin-1", reviewedAt: new Date(), rejectionReason: "We don't know this person." },
    });
    expect(rejected.rejectionReason).toContain("don't");
  }, T);

  test("normal: expiry — an unverified or pending request can expire without a reviewer", async () => {
    const u = await mkUser({ role: "recruiter", status: "pending", companyId: "co-1" });
    const r = await prisma.accessRequest.create({ data: { ...base(u.id, "co-1"), kind: "recruiter_join", status: "unverified" } });
    const expired = await prisma.accessRequest.update({ where: { id: r.id }, data: { status: "expired" } });
    expect([expired.status, expired.reviewerId, expired.verifiedAt]).toEqual(["expired", null, null]);
  }, T);

  test("edge: matchedBy only on a join; changes only (and always) on a change request", async () => {
    const { company, admin } = await mkCompany();
    const b = () => base(admin.id, company.id);
    expect(await refused(prisma.accessRequest.create({ data: { ...b(), kind: "company_registration", status: "unverified", matchedBy: "name" } }))).toContain(
      "AccessRequest_matchedBy_check"
    );
    expect(await refused(prisma.accessRequest.create({ data: { ...b(), kind: "company_change", status: "pending", verifiedAt: new Date() } }))).toContain(
      "AccessRequest_changes_check"
    );
    expect(
      await refused(prisma.accessRequest.create({ data: { ...b(), kind: "recruiter_join", status: "unverified", changes: { name: { from: "a", to: "b" } } } }))
    ).toContain("AccessRequest_changes_check");
  }, T);

  test("edge: a decision needs a reviewer and a date; an undecided request has neither", async () => {
    const { company, admin } = await mkCompany();
    const r = await prisma.accessRequest.create({
      data: { ...base(admin.id, company.id), kind: "company_registration", status: "pending", verifiedAt: new Date() },
    });
    const id = r.id;
    expect(await refused(prisma.accessRequest.update({ where: { id }, data: { status: "approved" } }))).toContain("AccessRequest_reviewed_check");
    expect(await refused(prisma.accessRequest.update({ where: { id }, data: { status: "approved", reviewerId: "u-super-1" } }))).toContain("AccessRequest_reviewed_check");
    expect(await refused(prisma.accessRequest.update({ where: { id }, data: { reviewerId: "u-super-1", reviewedAt: new Date() } }))).toContain("AccessRequest_reviewed_check");
    expect(await refused(prisma.accessRequest.update({ where: { id }, data: { status: "approved", reviewerId: "u-nobody", reviewedAt: new Date() } }))).toContain("P2003");
  }, T);

  test("edge: a rejection always carries a real reason", async () => {
    const { company, admin } = await mkCompany();
    const r = await prisma.accessRequest.create({
      data: { ...base(admin.id, company.id), kind: "company_registration", status: "pending", verifiedAt: new Date() },
    });
    const reject = (rejectionReason: string | null) =>
      prisma.accessRequest.update({ where: { id: r.id }, data: { status: "rejected", reviewerId: "u-super-1", reviewedAt: new Date(), rejectionReason } });
    expect(await refused(reject(null))).toContain("AccessRequest_rejection_check");
    expect(await refused(reject("   "))).toContain("AccessRequest_rejection_check");
  }, T);

  test("edge: unverified has no verifiedAt; pending/approved/rejected always have one", async () => {
    const { company, admin } = await mkCompany();
    const b = () => base(admin.id, company.id);
    expect(
      await refused(prisma.accessRequest.create({ data: { ...b(), kind: "company_registration", status: "unverified", verifiedAt: new Date() } }))
    ).toContain("AccessRequest_verified_check");
    expect(await refused(prisma.accessRequest.create({ data: { ...b(), kind: "company_registration", status: "pending" } }))).toContain(
      "AccessRequest_verified_check"
    );
  }, T);

  test("edge: expiry is after creation; flags is always a list", async () => {
    const { company, admin } = await mkCompany();
    const b = () => base(admin.id, company.id);
    expect(
      await refused(prisma.accessRequest.create({ data: { ...b(), kind: "company_registration", status: "unverified", expiresAt: past() } }))
    ).toContain("AccessRequest_expiresAt_check");
    expect(
      await refused(prisma.accessRequest.create({ data: { ...b(), kind: "company_registration", status: "unverified", flags: { not: "a list" } } }))
    ).toContain("AccessRequest_flags_check");
  }, T);

  test("edge: one OPEN change request per company — a second is allowed once the first is decided", async () => {
    const { company, admin } = await mkCompany({ status: "active", approvedAt: new Date() });
    const change = () => ({
      ...base(admin.id, company.id),
      kind: "company_change" as const,
      status: "pending" as const,
      verifiedAt: new Date(),
      changes: { name: { from: company.name, to: "New Name" } },
    });
    const first = await prisma.accessRequest.create({ data: change() });
    expect(await refused(prisma.accessRequest.create({ data: change() }))).toContain("P2002");
    // Two at the same moment → still only one.
    await prisma.accessRequest.update({ where: { id: first.id }, data: { status: "expired" } });
    const race = await Promise.allSettled([1, 2, 3].map(() => prisma.accessRequest.create({ data: change() })));
    expect(race.filter((r) => r.status === "fulfilled").length).toBe(1);
    // Join requests are not limited by this rule.
    const u1 = await mkUser({ role: "recruiter", status: "pending", companyId: company.id });
    const u2 = await mkUser({ role: "recruiter", status: "pending", companyId: company.id });
    for (const u of [u1, u2]) {
      await prisma.accessRequest.create({ data: { ...base(u.id, company.id), kind: "recruiter_join", status: "pending", verifiedAt: new Date(), matchedBy: "website" } });
    }
  }, T);

  test("edge: unknown applicant or company → refused", async () => {
    expect(await refused(prisma.accessRequest.create({ data: { ...base("u-nobody", "co-1"), kind: "recruiter_join", status: "unverified" } }))).toContain("P2003");
    expect(await refused(prisma.accessRequest.create({ data: { ...base("u-rec-1", "co-nothing"), kind: "recruiter_join", status: "unverified" } }))).toContain("P2003");
  }, T);
});

// ========================================================= VerificationCode ===
describe("VerificationCode", () => {
  const code = (userId: string, purpose: "verify_email" | "account_setup" = "verify_email") => ({
    id: newId("verificationCode"),
    userId,
    email: "x@test.example",
    purpose,
    codeHash: "$2b$12$abcdefghijklmnopqrstuv",
    expiresAt: future(600_000),
  });

  test("normal: issue → wrong tries → used → a new one can be issued", async () => {
    const u = await mkUser();
    const c = await prisma.verificationCode.create({ data: code(u.id) });
    expect([c.attempts, c.usedAt]).toEqual([0, null]);
    const tried = await prisma.verificationCode.update({ where: { id: c.id }, data: { attempts: { increment: 1 } } });
    expect(tried.attempts).toBe(1);
    await prisma.verificationCode.update({ where: { id: c.id }, data: { usedAt: new Date() } });
    const next = await prisma.verificationCode.create({ data: code(u.id) });
    expect(next.id).not.toBe(c.id);
  }, T);

  test("edge: one ACTIVE code per user and purpose — different purposes don't clash", async () => {
    const u = await mkUser();
    await prisma.verificationCode.create({ data: code(u.id, "verify_email") });
    expect(await refused(prisma.verificationCode.create({ data: code(u.id, "verify_email") }))).toContain("P2002");
    const setup = await prisma.verificationCode.create({ data: code(u.id, "account_setup") });
    expect(setup.purpose).toBe("account_setup");
    const other = await mkUser();
    const race = await Promise.allSettled([1, 2, 3, 4].map(() => prisma.verificationCode.create({ data: code(other.id) })));
    expect(race.filter((r) => r.status === "fulfilled").length).toBe(1); // "send code" clicked twice
  }, T);

  test("edge: attempts ≥ 0, expiry after sending, a real hash, an existing user", async () => {
    const u = await mkUser();
    expect(await refused(prisma.verificationCode.create({ data: { ...code(u.id), attempts: -1 } }))).toContain("VerificationCode_attempts_check");
    expect(await refused(prisma.verificationCode.create({ data: { ...code(u.id), expiresAt: past() } }))).toContain("VerificationCode_expiresAt_check");
    expect(await refused(prisma.verificationCode.create({ data: { ...code(u.id), codeHash: " " } }))).toContain("VerificationCode_codeHash_check");
    expect(await refused(prisma.verificationCode.create({ data: code("u-nobody") }))).toContain("P2003");
  }, T);
});

// ============================================================== SetupTicket ===
describe("SetupTicket", () => {
  test("normal: issue → look up → use (deleted)", async () => {
    const u = await mkUser({ role: "recruiter", status: "invited", companyId: "co-1" });
    const id = `hash-${newId("user")}`;
    await prisma.setupTicket.create({ data: { id, userId: u.id, expiresAt: future(1_800_000) } });
    expect((await prisma.setupTicket.findUnique({ where: { id } }))?.userId).toBe(u.id);
    await prisma.setupTicket.delete({ where: { id } });
    expect(await prisma.setupTicket.findUnique({ where: { id } })).toBeNull();
  }, T);

  test("edge: several tickets per user are fine; duplicates, past expiry and unknown users are not", async () => {
    const u = await mkUser({ role: "recruiter", status: "invited", companyId: "co-1" });
    const id = `hash-${newId("user")}`;
    await prisma.setupTicket.create({ data: { id, userId: u.id, expiresAt: future() } });
    await prisma.setupTicket.create({ data: { id: `${id}-2`, userId: u.id, expiresAt: future() } });
    expect(await refused(prisma.setupTicket.create({ data: { id, userId: u.id, expiresAt: future() } }))).toContain("P2002");
    expect(await refused(prisma.setupTicket.create({ data: { id: `${id}-3`, userId: u.id, expiresAt: past() } }))).toContain("SetupTicket_expiresAt_check");
    expect(await refused(prisma.setupTicket.create({ data: { id: `${id}-4`, userId: "u-nobody", expiresAt: future() } }))).toContain("P2003");
  }, T);
});

// =========================================================== SuperadminGate ===
describe("SuperadminGate", () => {
  test("normal: the seeded row counts failures, locks and resets", async () => {
    const gate = await prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } });
    expect([gate.failures, gate.lockedUntil]).toEqual([0, null]);
    const locked = await prisma.superadminGate.update({ where: { id: 1 }, data: { failures: 3, lockedUntil: future(300_000) } });
    expect(locked.failures).toBe(3);
    const reset = await prisma.superadminGate.update({ where: { id: 1 }, data: { failures: 0, lockedUntil: null } });
    expect(reset.lockedUntil).toBeNull();
  }, T);

  test("edge: exactly one row; failures never negative", async () => {
    expect(await refused(prisma.superadminGate.create({ data: { id: 2 } }))).toContain("SuperadminGate_single_row_check");
    expect(await refused(prisma.superadminGate.create({ data: { id: 1 } }))).toContain("P2002");
    expect(await refused(prisma.superadminGate.update({ where: { id: 1 }, data: { failures: -1 } }))).toContain("SuperadminGate_failures_check");
  }, T);

  test("edge: wrong tries arriving together are all counted (atomic increment)", async () => {
    await prisma.superadminGate.update({ where: { id: 1 }, data: { failures: 0 } });
    await Promise.all(Array.from({ length: 8 }, () => prisma.superadminGate.update({ where: { id: 1 }, data: { failures: { increment: 1 } } })));
    expect((await prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } })).failures).toBe(8);
    await prisma.superadminGate.update({ where: { id: 1 }, data: { failures: 0 } });
  }, T);
});

// ================================================================ RateLimit ===
describe("RateLimit", () => {
  test("normal: a counter per key — create, count, lock, new window", async () => {
    const key = `login:ip:${newId("user")}`;
    const row = await prisma.rateLimit.create({ data: { key, count: 1, windowStart: new Date() } });
    expect(row.lockedUntil).toBeNull();
    const bumped = await prisma.rateLimit.update({ where: { key }, data: { count: { increment: 1 } } });
    expect(bumped.count).toBe(2);
    await prisma.rateLimit.update({ where: { key }, data: { lockedUntil: future(900_000) } });
    const fresh = await prisma.rateLimit.update({ where: { key }, data: { count: 0, windowStart: new Date(), lockedUntil: null } });
    expect(fresh.count).toBe(0);
  }, T);

  test("edge: count never negative; key never blank; one row per key", async () => {
    const key = `login:email:${newId("user")}`;
    await prisma.rateLimit.create({ data: { key, windowStart: new Date() } });
    expect(await refused(prisma.rateLimit.create({ data: { key, windowStart: new Date() } }))).toContain("P2002");
    expect(await refused(prisma.rateLimit.update({ where: { key }, data: { count: -1 } }))).toContain("RateLimit_count_check");
    expect(await refused(prisma.rateLimit.create({ data: { key: " ", windowStart: new Date() } }))).toContain("RateLimit_count_check");
  }, T);

  test("edge: many requests at once — every hit is counted, even the very first ones", async () => {
    const key = `login:burst:${newId("user")}`;
    const hit = () =>
      prisma.rateLimit.upsert({ where: { key }, create: { key, count: 1, windowStart: new Date() }, update: { count: { increment: 1 } } });
    const results = await Promise.allSettled(Array.from({ length: 10 }, hit));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    expect(ok).toBe(10); // no "already exists" error when two first hits race
    expect((await prisma.rateLimit.findUniqueOrThrow({ where: { key } })).count).toBe(10);
  }, T);
});

// =================================================================== Upload ===
describe("Upload", () => {
  const upload = (over = {}) => ({
    key: `tmp/${newId("resume")}.pdf`,
    kind: "resume" as const,
    contentType: "application/pdf",
    sizeBytes: 1_000_000,
    fileName: "resume.pdf",
    expiresAt: future(),
    ...over,
  });

  test("normal: a guest's tmp upload → confirmed → claimed; a signed-in user's logo", async () => {
    const guest = await prisma.upload.create({ data: upload() });
    expect(guest.ownerId).toBeNull();
    const done = await prisma.upload.update({ where: { key: guest.key }, data: { confirmedAt: new Date(), claimedAt: new Date() } });
    expect(done.claimedAt).not.toBeNull();
    const logo = await prisma.upload.create({ data: upload({ key: `logos/${newId("company")}.png`, kind: "logo", contentType: "image/png", ownerId: "u-admin-1" }) });
    expect(logo.kind).toBe("logo");
    await prisma.upload.delete({ where: { key: guest.key } }); // the sweep removes old rows
  }, T);

  test("edge: size > 0, expiry in the future of creation, unique key, existing owner", async () => {
    expect(await refused(prisma.upload.create({ data: upload({ sizeBytes: 0 }) }))).toContain("Upload_sizeBytes_check");
    expect(await refused(prisma.upload.create({ data: upload({ expiresAt: past() }) }))).toContain("Upload_expiresAt_check");
    const u = await prisma.upload.create({ data: upload() });
    expect(await refused(prisma.upload.create({ data: upload({ key: u.key }) }))).toContain("P2002");
    expect(await refused(prisma.upload.create({ data: upload({ ownerId: "u-nobody" }) }))).toContain("P2003");
    expect(await refused(prisma.$executeRawUnsafe(`UPDATE "Upload" SET "kind" = 'video' WHERE "key" = '${u.key}'`))).toMatch(/enum|22P02/i);
  }, T);

  test("B6: a checked upload keeps its name, hash and warning; a blank name or a malformed hash is refused", async () => {
    const hash = "a".repeat(64);
    const done = await prisma.upload.create({ data: upload({ sha256: hash, warning: "scanned", confirmedAt: new Date(), fileName: "Résumé – final (v2).pdf" }) });
    expect([done.sha256, done.warning, done.fileName]).toEqual([hash, "scanned", "Résumé – final (v2).pdf"]);
    expect(await refused(prisma.upload.create({ data: upload({ fileName: "  " }) }))).toContain("Upload_fileName_check");
    expect(await refused(prisma.upload.create({ data: upload({ sha256: "ABC" }) }))).toContain("Upload_sha256_check");
    expect(await refused(prisma.upload.create({ data: upload({ sha256: "A".repeat(64) }) }))).toContain("Upload_sha256_check");
    expect(await refused(prisma.$executeRawUnsafe(`UPDATE "Upload" SET "warning" = 'virus' WHERE "key" = '${done.key}'`))).toMatch(/enum|22P02/i);
  }, T);
});
