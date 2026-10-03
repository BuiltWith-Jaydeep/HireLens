// `bun run db:seed:files` — gives every demo resume row a real PDF in the
// bucket, so a recruiter can open a demo applicant's resume (owner decision
// 2026-10-03; the demo seed itself only writes rows). Dev only.
//
// Add-only like the other seeds: an object that already exists is left alone,
// so a resume uploaded by hand is never overwritten. Unlike the other seed
// scripts this one needs the storage settings, so it reads src/config.ts (the
// whole server/.env must be valid).
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { mockApplications, mockProfiles, mockUsers } from "@shared/demo/mockData.js";
import { config } from "../../src/config.js";
import { createS3Storage } from "../../src/lib/storage.js";
import { nodeEnvOf, seedPrisma } from "./env.js";
import { assertNotProduction } from "./guard.js";

interface Person {
  name: string;
  email: string;
  headline: string;
  skills: string[];
}

/** A one-page resume that passes the app's own checks (contact, sections, text). */
async function resumePdf(p: Person): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${p.name} — resume`);
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  let y = 780;
  const line = (text: string, size = 10, font = regular, gap = 6) => {
    page.drawText(text, { x: 56, y, size, font, color: rgb(0.12, 0.13, 0.2) });
    y -= size + gap;
  };
  const section = (title: string) => {
    y -= 10;
    line(title.toUpperCase(), 11, bold, 8);
  };
  line(p.name, 22, bold, 10);
  line(`${p.headline} | ${p.email} | +91 98765 43210`);
  section("Summary");
  line(`${p.headline} looking for the next role. Demo resume generated for the HireLens demo data.`);
  section("Skills");
  line(p.skills.join(", "));
  section("Experience");
  line("Software Associate - Demo Company Pvt Ltd (2024 - Present)", 10, bold);
  line("- Delivered features end to end with a small team.");
  line("- Wrote tests and fixed production issues quickly.");
  section("Education");
  line("Bachelor of Computer Applications - Gujarat University, 2021 - 2024");
  section("Projects");
  line("Portfolio site, task tracker and an expense manager.");
  return doc.save();
}

const prisma = seedPrisma();
try {
  await assertNotProduction(prisma, nodeEnvOf(), "upload demo resume files");
  const storage = createS3Storage(config.storage);
  const users = new Map(mockUsers.map((u) => [u.id, u]));
  const profiles = new Map(mockProfiles.map((p) => [p.userId, p]));
  const keys = new Map<string, string>(); // object key → candidate id
  for (const a of mockApplications) if (a.resume) keys.set(a.resume.key, a.candidateId);
  for (const p of mockProfiles) if (p.resume) keys.set(p.resume.key, p.userId);

  let written = 0;
  let kept = 0;
  let skipped = 0;
  for (const [key, candidateId] of keys) {
    // Only for rows the demo seed really wrote.
    if (!(await prisma.resume.findUnique({ where: { key }, select: { id: true } }))) {
      skipped++;
      continue;
    }
    if (await storage.head(key)) {
      kept++;
      continue;
    }
    const user = users.get(candidateId);
    const profile = profiles.get(candidateId);
    await storage.put(
      key,
      await resumePdf({
        name: user?.name ?? "Demo Candidate",
        email: user?.email ?? "candidate@example.com",
        headline: profile?.headline || "Software Developer",
        skills: profile?.skills.length ? profile.skills : ["JavaScript", "SQL", "Communication", "Teamwork"],
      }),
      "application/pdf"
    );
    written++;
  }
  console.log(
    `✔ demo resume files (${config.storage.prefix}/): ${written} uploaded, ${kept} already there` +
      (skipped ? `, ${skipped} without a row (run \`bun run db:seed\` first)` : "")
  );
} catch (err) {
  console.error(`✖ ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
