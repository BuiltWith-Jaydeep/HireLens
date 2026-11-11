// Every table, normal + edge scenarios — part 3: platform data, logs, and
// checks on the database as a whole.
//   Industry · PipelineTemplate · PlatformSetting · SharedHost · SecondLevelSuffix ·
//   CompanyNameStopword · FreeEmailDomain · Notification · AuditLog · EmailLog · Embedding
import { beforeAll, describe, expect, test } from "bun:test";
import { enums } from "../src/lib/enums.js";
import { DB_TIMEOUT, resetAndSeed } from "./helpers/db.js";
import { mkActiveCompany, mkUser, newId, prisma, refused } from "./helpers/factory.js";

beforeAll(resetAndSeed, DB_TIMEOUT);

const T = 30_000;

// ================================================================= Industry ===
describe("Industry", () => {
  const industry = (name: string, over = {}) => ({ id: newId("industry"), name, nameKey: name.toLowerCase(), order: 50, ...over });

  test("normal: the 20 seeded industries; add, rename, hide, offer again", async () => {
    expect(await prisma.industry.count()).toBe(20);
    const row = await prisma.industry.create({ data: industry("Pottery & Ceramics") });
    expect(row.active).toBe(true);
    await prisma.industry.update({ where: { id: row.id }, data: { name: "Ceramics", nameKey: "ceramics" } });
    await prisma.industry.update({ where: { id: row.id }, data: { active: false } });
    const offered = await prisma.industry.findMany({ where: { active: true }, orderBy: { order: "asc" } });
    expect(offered.some((i) => i.id === row.id)).toBe(false);
    expect(offered[0]?.id).toBe("it-software"); // display order kept
    await prisma.industry.update({ where: { id: row.id }, data: { active: true } });
  }, T);

  test("edge: names are unique ignoring case; blank names and negative order are refused", async () => {
    expect(await refused(prisma.industry.create({ data: industry("it & software") }))).toContain("P2002"); // "IT & Software" exists
    const name = `Unique ${newId("industry")}`;
    await prisma.industry.create({ data: industry(name) });
    expect(await refused(prisma.industry.create({ data: industry(name.toUpperCase(), { nameKey: name.toLowerCase() }) }))).toContain("P2002");
    expect(await refused(prisma.industry.create({ data: industry("  ") }))).toContain("Industry_name_check");
    expect(await refused(prisma.industry.create({ data: industry(`Neg ${newId("industry")}`, { order: -1 }) }))).toContain("Industry_name_check");
  }, T);

  test("edge: an industry that companies use can't be deleted (hide it instead); unicode names are kept", async () => {
    expect(await refused(prisma.industry.delete({ where: { id: "it-software" } }))).toContain("P2003");
    const name = "कला & Handicrafts — “Zari”";
    const row = await prisma.industry.create({ data: industry(name) });
    expect((await prisma.industry.findUniqueOrThrow({ where: { id: row.id } })).name).toBe(name);
  }, T);
});

// ========================================================= PipelineTemplate ===
describe("PipelineTemplate", () => {
  const tpl = (companyId: string | null, name: string, over = {}) => ({
    id: newId("template"),
    name,
    nameKey: name.toLowerCase(),
    stages: ["Applied", "Interview", "Selected"],
    scope: companyId ? ("company" as const) : ("global" as const),
    companyId,
    ...over,
  });

  test("normal: 8 global templates (one default) + a company's own — create, edit, delete", async () => {
    const globals = await prisma.pipelineTemplate.findMany({ where: { scope: "global" } });
    expect(globals.length).toBe(8);
    expect(globals.filter((t) => t.isDefault).map((t) => t.id)).toEqual(["standard"]);
    expect(globals.find((t) => t.id === "two-exams")?.examStages).toEqual(["Exam 1", "Exam 2"]);

    const mine = await prisma.pipelineTemplate.create({
      data: tpl("co-1", "Campus hiring", { stages: ["Applied", "Test", "Interview", "Selected"], examStages: ["Test"], createdById: "u-rec-1" }),
    });
    const edited = await prisma.pipelineTemplate.update({ where: { id: mine.id }, data: { stages: ["Applied", "Interview", "Selected"], examStages: [] } });
    expect(edited.stages.length).toBe(3);
    await prisma.pipelineTemplate.delete({ where: { id: mine.id } }); // templates ARE really deleted; jobs keep their own stages
    expect(await prisma.pipelineTemplate.findUnique({ where: { id: mine.id } })).toBeNull();
  }, T);

  test("edge: a name is unique inside its scope, ignoring case — other companies may reuse it", async () => {
    const other = await mkActiveCompany();
    await prisma.pipelineTemplate.create({ data: tpl("co-1", "Walk-in drive") });
    expect(await refused(prisma.pipelineTemplate.create({ data: tpl("co-1", "WALK-IN DRIVE") }))).toContain("P2002");
    const same = await prisma.pipelineTemplate.create({ data: tpl(other.company.id, "Walk-in drive") });
    expect(same.companyId).toBe(other.company.id);
    expect(await refused(prisma.pipelineTemplate.create({ data: tpl(null, "standard") }))).toContain("P2002"); // global "Standard" exists
    // The database lets a company reuse a GLOBAL template's name; the API (B8) refuses it like the mock does.
    const shadow = await prisma.pipelineTemplate.create({ data: tpl("co-1", "Standard") });
    expect(shadow.scope).toBe("company");
  }, T);

  test("edge: two people saving the same template name together → exactly one wins", async () => {
    const name = `Race ${newId("template")}`;
    const race = await Promise.allSettled([1, 2, 3].map(() => prisma.pipelineTemplate.create({ data: tpl("co-1", name) })));
    expect(race.filter((r) => r.status === "fulfilled").length).toBe(1);
  }, T);

  test("edge: 2–10 stages; exam stages must be MIDDLE stages of the list", async () => {
    const n = (count: number) => Array.from({ length: count }, (_, i) => `S${i}`);
    const make = (over: object) => prisma.pipelineTemplate.create({ data: tpl("co-1", `T ${newId("template")}`, over) });
    expect(await refused(make({ stages: ["Only"] }))).toContain("PipelineTemplate_stages_check");
    expect(await refused(make({ stages: [] }))).toContain("PipelineTemplate_stages_check");
    expect(await refused(make({ stages: n(11) }))).toContain("PipelineTemplate_stages_check");
    expect((await make({ stages: n(2) })).stages.length).toBe(2);
    expect((await make({ stages: n(10) })).stages.length).toBe(10);
    expect(await refused(make({ examStages: ["Not a stage"] }))).toContain("PipelineTemplate_stages_check");
    expect(await refused(make({ examStages: ["Applied"] }))).toContain("PipelineTemplate_stages_check"); // the first stage
    expect(await refused(make({ examStages: ["Selected"] }))).toContain("PipelineTemplate_stages_check"); // the final stage
    expect((await make({ examStages: ["Interview"] })).examStages).toEqual(["Interview"]);
  }, T);

  test("edge: scope and company must agree; only a global template can be the default — and only one", async () => {
    expect(await refused(prisma.pipelineTemplate.create({ data: tpl("co-1", `X ${newId("template")}`, { scope: "global" }) }))).toContain("PipelineTemplate_scope_check");
    expect(await refused(prisma.pipelineTemplate.create({ data: tpl(null, `Y ${newId("template")}`, { scope: "company" }) }))).toContain("PipelineTemplate_scope_check");
    expect(await refused(prisma.pipelineTemplate.create({ data: tpl("co-1", `Z ${newId("template")}`, { isDefault: true }) }))).toContain("PipelineTemplate_default_check");
    expect(await refused(prisma.pipelineTemplate.update({ where: { id: "technical" }, data: { isDefault: true } }))).toContain("P2002");
    // Changing the default = two updates in one transaction, old one first.
    await prisma.$transaction([
      prisma.pipelineTemplate.update({ where: { id: "standard" }, data: { isDefault: false } }),
      prisma.pipelineTemplate.update({ where: { id: "technical" }, data: { isDefault: true } }),
    ]);
    expect(await prisma.pipelineTemplate.count({ where: { isDefault: true } })).toBe(1);
    await prisma.$transaction([
      prisma.pipelineTemplate.update({ where: { id: "technical" }, data: { isDefault: false } }),
      prisma.pipelineTemplate.update({ where: { id: "standard" }, data: { isDefault: true } }),
    ]);
  }, T);

  test("edge: blank name, unknown company or creator → refused", async () => {
    expect(await refused(prisma.pipelineTemplate.create({ data: tpl("co-1", " ") }))).toContain("PipelineTemplate_name_check");
    expect(await refused(prisma.pipelineTemplate.create({ data: tpl("co-nothing", `A ${newId("template")}`) }))).toContain("P2003");
    expect(await refused(prisma.pipelineTemplate.create({ data: tpl("co-1", `B ${newId("template")}`, { createdById: "u-nobody" }) }))).toContain("P2003");
  }, T);
});

// ========================================================== PlatformSetting ===
describe("PlatformSetting", () => {
  test("normal: the 10 seeded settings are numbers and can be changed", async () => {
    const rows = await prisma.platformSetting.findMany();
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    expect(map).toMatchObject({
      otpTtlMinutes: 10,
      otpResendSeconds: 60,
      otpMaxAttempts: 5,
      unverifiedTtlHours: 24,
      pendingTtlDays: 5,
      rejectCooldownHours: 24,
      superadminMaxAttempts: 3,
      superadminLockMinutes: 5,
      aiDailyCalls: 1000,
      aiResumeFilesPerDay: 5,
      aiDailyEmbeds: 1500,
      aiSearchesPerHour: 30,
    });
    expect(rows.length).toBe(12); // no production marker in dev
    const changed = await prisma.platformSetting.update({ where: { key: "otpTtlMinutes" }, data: { value: 15 } });
    expect(changed.value).toBe(15);
    await prisma.platformSetting.update({ where: { key: "otpTtlMinutes" }, data: { value: 10 } });
  }, T);

  test("edge: values keep their JSON type; keys are unique and never blank", async () => {
    type Sample = string | number | boolean | { a: (number | string | null)[] };
    const samples: [string, Sample][] = [["t-string", "production"], ["t-bool", true], ["t-zero", 0], ["t-object", { a: [1, "two", null] }]];
    for (const [key, value] of samples) {
      const k = `${key}-${newId("user")}`;
      await prisma.platformSetting.create({ data: { key: k, value } });
      expect((await prisma.platformSetting.findUniqueOrThrow({ where: { key: k } })).value).toEqual(value);
      await prisma.platformSetting.delete({ where: { key: k } });
    }
    expect(await refused(prisma.platformSetting.create({ data: { key: "otpTtlMinutes", value: 1 } }))).toContain("P2002");
    expect(await refused(prisma.platformSetting.create({ data: { key: "  ", value: 1 } }))).toContain("PlatformSetting_key_check");
  }, T);
});

// ============================================================ lookup tables ===
describe("SharedHost · SecondLevelSuffix · CompanyNameStopword · FreeEmailDomain", () => {
  const tables = [
    { name: "SharedHost", seeded: 20, has: "sites.google.com", model: prisma.sharedHost },
    { name: "SecondLevelSuffix", seeded: 22, has: "co.in", model: prisma.secondLevelSuffix },
    { name: "CompanyNameStopword", seeded: 25, has: "pvt", model: prisma.companyNameStopword },
    { name: "FreeEmailDomain", seeded: 16, has: "gmail.com", model: prisma.freeEmailDomain },
  ] as const;

  for (const t of tables) {
    // The four delegates have the same shape; one loose alias keeps the loop readable.
    const model = t.model as unknown as {
      count(): Promise<number>;
      create(a: { data: { value: string } }): Promise<{ value: string }>;
      delete(a: { where: { value: string } }): Promise<unknown>;
      findUnique(a: { where: { value: string } }): Promise<{ value: string } | null>;
    };

    test(`${t.name} — normal: seeded list; add and remove a value`, async () => {
      expect(await model.count()).toBe(t.seeded);
      expect((await model.findUnique({ where: { value: t.has } }))?.value).toBe(t.has);
      const value = `added-${newId("user")}.example`;
      await model.create({ data: { value } });
      expect(await model.count()).toBe(t.seeded + 1);
      await model.delete({ where: { value } });
    }, T);

    test(`${t.name} — edge: duplicates, empty and space-padded values are refused`, async () => {
      expect(await refused(model.create({ data: { value: t.has } }))).toContain("P2002");
      expect(await refused(model.create({ data: { value: "" } }))).toContain(`${t.name}_value_check`);
      expect(await refused(model.create({ data: { value: " padded.com " } }))).toContain(`${t.name}_value_check`);
    }, T);
  }
});

// ============================================================= Notification ===
describe("Notification", () => {
  const note = (userId: string, over = {}) => ({ id: newId("notification"), userId, kind: "stage_change" as const, message: "Your application moved to Screening.", ...over });

  test("normal: create → unread count → mark one read → mark all read → undo", async () => {
    const u = await mkUser();
    await prisma.notification.createMany({ data: [note(u.id), note(u.id, { href: "/app/applications/app-1", jobId: "job-1" }), note(u.id, { kind: "account" })] });
    const unread = () => prisma.notification.count({ where: { userId: u.id, read: false } });
    expect(await unread()).toBe(3);
    const first = await prisma.notification.findFirstOrThrow({ where: { userId: u.id }, orderBy: { createdAt: "desc" } });
    await prisma.notification.update({ where: { id: first.id }, data: { read: true } });
    expect(await unread()).toBe(2);
    expect((await prisma.notification.updateMany({ where: { userId: u.id, read: false }, data: { read: true } })).count).toBe(2);
    expect(await unread()).toBe(0);
    await prisma.notification.updateMany({ where: { userId: u.id }, data: { read: false } }); // "Mark all read" undo
    expect(await unread()).toBe(3);
  }, T);

  test("edge: marking read only ever touches the owner's rows", async () => {
    const mine = await mkUser();
    const theirs = await mkUser();
    const n = await prisma.notification.create({ data: note(theirs.id) });
    const changed = await prisma.notification.updateMany({ where: { id: n.id, userId: mine.id }, data: { read: true } });
    expect(changed.count).toBe(0);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: n.id } })).read).toBe(false);
  }, T);

  test("edge: links are paths inside the app; messages are never blank; long unicode messages are kept", async () => {
    const u = await mkUser();
    expect(await refused(prisma.notification.create({ data: note(u.id, { href: "https://evil.example/phish" }) }))).toContain("Notification_message_check");
    expect(await refused(prisma.notification.create({ data: note(u.id, { href: "javascript:alert(1)" }) }))).toContain("Notification_message_check");
    expect(await refused(prisma.notification.create({ data: note(u.id, { message: "  " }) }))).toContain("Notification_message_check");
    const message = `“${"Kavya Menon ✓ — कव्या ".repeat(40)}” was selected for "QA Engineer".`;
    const n = await prisma.notification.create({ data: note(u.id, { message, href: "/admin/recruiters?tab=requests" }) });
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: n.id } })).message).toBe(message);
  }, T);

  test("edge: unknown user, job or kind → refused", async () => {
    const u = await mkUser();
    expect(await refused(prisma.notification.create({ data: note("u-nobody") }))).toContain("P2003");
    expect(await refused(prisma.notification.create({ data: note(u.id, { jobId: "job-nothing" }) }))).toContain("P2003");
    const n = await prisma.notification.create({ data: note(u.id) });
    expect(await refused(prisma.$executeRawUnsafe(`UPDATE "Notification" SET "kind" = 'spam' WHERE "id" = '${n.id}'`))).toMatch(/enum|22P02/i);
  }, T);
});

// ================================================================= AuditLog ===
describe("AuditLog", () => {
  const entry = (over = {}) => ({
    id: newId("auditLog"),
    actorId: "u-admin-1",
    actorName: "Neha Kapoor",
    actorRole: "admin" as const,
    companyId: "co-1",
    action: "recruiter.created",
    targetType: "user" as const,
    targetId: "u-rec-3",
    summary: "Created the recruiter account Rajesh Nair (rajesh@hirelens.com).",
    ...over,
  });

  test("normal: an admin's action, a super-admin's platform action, and a system row", async () => {
    await prisma.auditLog.create({ data: entry() });
    await prisma.auditLog.create({ data: entry({ actorId: "u-super-1", actorName: "Rhea Menon", actorRole: "superadmin", companyId: null, action: "industry.added", targetType: "industry", targetId: "media" }) });
    const sys = await prisma.auditLog.create({ data: entry({ actorId: null, actorName: "HireLens", actorRole: "system", action: "request.expired", targetType: "request", targetId: "req-1" }) });
    expect([sys.actorId, sys.actorRole]).toEqual([null, "system"]);
    // An admin reads only their company's rows; the super-admin reads all.
    const co1 = await prisma.auditLog.count({ where: { companyId: "co-1" } });
    const all = await prisma.auditLog.count();
    expect(all).toBeGreaterThan(co1);
    expect(await prisma.auditLog.count({ where: { companyId: "co-2", actorId: "u-admin-1" } })).toBe(0);
  }, T);

  test("edge: every action name the app uses fits the format; malformed ones are refused", async () => {
    const actions = ["company.change-approved", "user.email-verified", "jobs.reassigned", "superadmin.login", "recruiter.password-reset", "template.deleted"];
    for (const action of actions) await prisma.auditLog.create({ data: entry({ action }) });
    for (const action of ["Company Approved", "approved", "company.", ".approved", "company.approved!", ""]) {
      expect(await refused(prisma.auditLog.create({ data: entry({ action }) }))).toContain("AuditLog_action_check");
    }
    expect(await refused(prisma.auditLog.create({ data: entry({ summary: " " }) }))).toContain("AuditLog_action_check");
  }, T);

  test("edge: unknown actor or company → refused; the target id is free text (it may name a deleted thing)", async () => {
    expect(await refused(prisma.auditLog.create({ data: entry({ actorId: "u-nobody" }) }))).toContain("P2003");
    expect(await refused(prisma.auditLog.create({ data: entry({ companyId: "co-nothing" }) }))).toContain("P2003");
    const gone = await prisma.auditLog.create({ data: entry({ action: "template.deleted", targetType: "template", targetId: "tpl-that-was-deleted" }) });
    expect(gone.targetId).toBe("tpl-that-was-deleted");
  }, T);
});

// ================================================================= EmailLog ===
describe("EmailLog", () => {
  const mail = (over = {}) => ({
    id: newId("emailLog"),
    to: "priya@example.com",
    kind: "verification-code",
    subject: "Your HireLens code: 123456",
    text: "Hi Priya,\n\nYour HireLens code is 123456. It expires in 10 minutes.",
    status: "logged" as const,
    ...over,
  });

  test("normal: logged (tests) · queued → sent · queued → failed with the error", async () => {
    const logged = await prisma.emailLog.create({ data: mail() });
    expect([logged.status, logged.sentAt, logged.error]).toEqual(["logged", null, null]);
    const queued = await prisma.emailLog.create({ data: mail({ status: "queued" }) });
    const sent = await prisma.emailLog.update({ where: { id: queued.id }, data: { status: "sent", sentAt: new Date() } });
    expect(sent.sentAt).not.toBeNull();
    const failing = await prisma.emailLog.create({ data: mail({ status: "queued" }) });
    const failed = await prisma.emailLog.update({ where: { id: failing.id }, data: { status: "failed", error: "SMTP 550: mailbox unavailable" } });
    expect(failed.error).toContain("550");
    // What a test reads to find the code that was "sent".
    const latest = await prisma.emailLog.findFirstOrThrow({ where: { to: "priya@example.com", kind: "verification-code" }, orderBy: { createdAt: "desc" } });
    expect(latest.text).toMatch(/\d{6}/);
  }, T);

  test("edge: 'sent' and its time come together; the address needs an @; the kind is never blank", async () => {
    expect(await refused(prisma.emailLog.create({ data: mail({ status: "sent" }) }))).toContain("EmailLog_sent_check");
    expect(await refused(prisma.emailLog.create({ data: mail({ status: "queued", sentAt: new Date() }) }))).toContain("EmailLog_sent_check");
    expect(await refused(prisma.emailLog.create({ data: mail({ to: "not-an-address" }) }))).toContain("EmailLog_to_check");
    expect(await refused(prisma.emailLog.create({ data: mail({ kind: " " }) }))).toContain("EmailLog_to_check");
  }, T);

  test("edge: a very long body with every kind of character is stored whole; a new kind needs no migration", async () => {
    const text = `नमस्ते ${"line with “quotes”, <tags>, emoji 📬 and a tab\t\n".repeat(400)}`;
    const m = await prisma.emailLog.create({ data: mail({ text, kind: "stage-change" }) }); // an EmailKind that arrives in B15
    const back = await prisma.emailLog.findUniqueOrThrow({ where: { id: m.id } });
    expect(back.text.length).toBe(text.length);
    expect(back.text).toBe(text);
  }, T);
});

// ================================================================ Embedding ===
// Search by meaning (B13b): written and read with raw SQL — Prisma has no vector type.
describe("Embedding", () => {
  const unit = (at: number) => `[${Array.from({ length: 768 }, (_, i) => (i === at ? 1 : 0)).join(",")}]`;
  const put = (kind: string, refId: string, vector: string | null, textHash = "hash") =>
    vector === null
      ? prisma.$executeRaw`INSERT INTO "Embedding" ("kind", "refId", "model", "textHash") VALUES (${kind}, ${refId}, 'test-model', ${textHash})`
      : prisma.$executeRaw`INSERT INTO "Embedding" ("kind", "refId", "model", "textHash", "embedding") VALUES (${kind}, ${refId}, 'test-model', ${textHash}, ${vector}::vector)`;

  test("normal: numbers are stored per (kind, id), compared by closeness, and replaced in place", async () => {
    const id = newId("job");
    await put("job", id, unit(0));
    await put("resume", id, unit(0)); // the same id under another kind is another row
    await put("job", `${id}-far`, unit(1));
    const rows = await prisma.$queryRaw<{ refId: string; closeness: number }[]>`
      SELECT "refId", 1 - ("embedding" <=> ${unit(0)}::vector) AS closeness FROM "Embedding"
      WHERE "kind" = 'job' AND "refId" LIKE ${`${id}%`} ORDER BY closeness DESC`;
    expect(rows.map((r) => [r.refId, Math.round(r.closeness)])).toEqual([[id, 1], [`${id}-far`, 0]]);
    await prisma.$executeRaw`
      INSERT INTO "Embedding" ("kind", "refId", "model", "textHash", "embedding") VALUES ('job', ${id}, 'test-model', 'new', ${unit(1)}::vector)
      ON CONFLICT ("kind", "refId") DO UPDATE SET "textHash" = EXCLUDED."textHash", "embedding" = EXCLUDED."embedding"`;
    const row = await prisma.embedding.findUniqueOrThrow({ where: { kind_refId: { kind: "job", refId: id } } });
    expect([row.textHash, row.model]).toEqual(["new", "test-model"]);
    expect(row.usedAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
  }, T);

  test("edge: an unknown kind, a blank id, the same row twice and numbers of the wrong length are refused", async () => {
    expect(await refused(put("company", newId("job"), unit(0)))).toContain("Embedding_kind_check");
    expect(await refused(put("job", "   ", unit(0)))).toContain("Embedding_kind_check");
    const id = newId("job");
    await put("query", id, unit(2));
    expect(await refused(put("query", id, unit(3)))).toMatch(/Embedding_pkey|23505|P2010|unique/i);
    expect(await refused(put("job", newId("job"), "[1,0,0]"))).toMatch(/768|dimensions/);
  }, T);

  test("edge: only a resume may be remembered as having nothing to read; nothing references a row, so its owner can go", async () => {
    await put("resume", newId("resume"), null, "no-text");
    for (const kind of ["job", "application", "query"]) {
      expect(await refused(put(kind, newId("job"), null))).toContain("Embedding_kind_check");
    }
    const keys = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pg_constraint WHERE contype = 'f' AND (conrelid = '"Embedding"'::regclass OR confrelid = '"Embedding"'::regclass)`;
    expect(keys[0]?.n).toBe(0);
  }, T);
});

// ======================================================= the whole database ===
describe("the database as a whole", () => {
  const EXPECTED_TABLES = [
    "AccessRequest", "AiKey", "Application", "AuditLog", "CandidateProfile", "Company", "CompanyNameStopword", "ContactMessage", "EmailLog",
    "Embedding", "Evaluation", "ExamImport", "ExamResult", "FreeEmailDomain", "Industry", "Job", "Notification", "PipelineStage",
    "PipelineTemplate", "PlatformSetting", "RateLimit", "Resume", "SecondLevelSuffix", "SetupTicket", "SharedHost",
    "StageEvent", "SuperadminGate", "Upload", "User", "VerificationCode",
  ];

  test("exactly the 30 tables these test files cover (AiKey: emailHealthKeys.test.ts, ContactMessage: contact.test.ts) (a new table must get tests)", async () => {
    const rows = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename`;
    expect(rows.map((r) => r.tablename)).toEqual(EXPECTED_TABLES);
  }, T);

  test("every foreign key is RESTRICT — no row can disappear by cascade", async () => {
    const rows = await prisma.$queryRaw<{ conname: string; confdeltype: string }[]>`
      SELECT conname, confdeltype::text FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`;
    expect(rows.length).toBeGreaterThan(30);
    expect(rows.filter((r) => r.confdeltype !== "r").map((r) => r.conname)).toEqual([]);
  }, T);

  test("the database's enum labels are exactly the shared values (the mapper is complete)", async () => {
    const rows = await prisma.$queryRaw<{ typname: string; labels: string[] }[]>`
      SELECT t.typname, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS labels
      FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
      WHERE t.typnamespace = 'public'::regnamespace GROUP BY t.typname`;
    const db = Object.fromEntries(rows.map((r) => [r.typname, r.labels]));
    const pairs: [string, readonly string[]][] = [
      ["Role", enums.role.values],
      ["UserStatus", enums.userStatus.values],
      ["CompanyStatus", enums.companyStatus.values],
      ["CompanySize", enums.companySize.values],
      ["AccessRequestKind", enums.accessRequestKind.values],
      ["AccessRequestStatus", enums.accessRequestStatus.values],
      ["MatchedBy", enums.matchedBy.values],
      ["CodePurpose", enums.codePurpose.values],
      ["ActorRole", enums.actorRole.values],
      ["AuditTargetType", enums.auditTargetType.values],
      ["EmailStatus", enums.emailStatus.values],
      ["TemplateScope", enums.templateScope.values],
      ["UploadKind", enums.uploadKind.values],
      ["ResumeWarning", enums.resumeWarning.values],
      ["JobType", enums.jobType.values],
      ["JobStatus", enums.jobStatus.values],
      ["StageType", enums.stageType.values],
      ["ApplicationOutcome", enums.applicationOutcome.values],
      ["StageKind", enums.stageKind.values],
      ["ExamSource", enums.examSource.values],
      ["PassFail", enums.passFail.values],
      ["NotificationKind", enums.notificationKind.values],
      ["ExperienceLevel", enums.experienceLevel.values],
      ["WorkPreference", enums.workPreference.values],
    ];
    expect(Object.keys(db).sort()).toEqual(pairs.map(([n]) => n).sort());
    for (const [name, values] of pairs) expect(db[name], name).toEqual([...values]);
  }, T);

  test("75 CHECK constraints and 7 partial unique indexes are in place", async () => {
    const [checks] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace`;
    const [partial] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM pg_indexes WHERE schemaname = 'public' AND indexdef LIKE '%WHERE%'`;
    expect([checks?.n, partial?.n]).toEqual([75, 7]);
  }, T);

  test("dates keep their exact instant across time zones", async () => {
    const u = await mkUser({ emailVerifiedAt: new Date("2026-01-01T00:00:00.001+05:30") });
    const back = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(back.emailVerifiedAt?.toISOString()).toBe("2025-12-31T18:30:00.001Z");
  }, T);
});
