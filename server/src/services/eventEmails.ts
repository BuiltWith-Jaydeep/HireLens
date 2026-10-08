// The emails that go with a hiring event (phases.md B15): one event writes its
// in-app notice AND its email in the same transaction — one event, two side
// effects (architecture.md §2).
//
// Who is written to is decided here and nowhere else:
//   • the address is read from the database by user id, inside the caller's
//     transaction — never from a request;
//   • a disabled or deleted account, and anyone who switched "email me about
//     updates" off, gets the in-app notice only;
//   • no email ever carries a score, the AI's words or an evaluation; the
//     closing report holds counts only.
import { FINAL_STAGE_ID, stageInfo } from "@shared/pipeline.js";
import type { PipelineStage as ApiStage } from "@shared/types/index.js";
import type { Actor } from "../middleware/requireAuth.js";
import type { Db } from "../lib/accounts.js";
import { prisma } from "../lib/db.js";
import { sendEmail, updatesOff, type OutgoingEmail } from "../lib/email.js";
import type { Audience } from "../lib/email/layout.js";
import { webViewUrl } from "../lib/emailView.js";

const first = (name: string) => name.trim().split(/\s+/)[0] || name;
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const AUDIENCE: Record<string, Audience> = { candidate: "candidate", recruiter: "recruiter", admin: "admin" };

type EventMail = Omit<OutgoingEmail, "to" | "audience" | "name">;

/** Email one person about an event — or don't, when they can't or won't be written to. */
async function emailEvent(tx: Db, userId: string, build: (reader: { audience: Audience }) => EventMail): Promise<void> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, role: true, status: true, deletedAt: true, eventEmails: true },
  });
  const audience = user ? AUDIENCE[user.role] : undefined;
  if (!user || !audience || user.status !== "active" || user.deletedAt || !user.eventEmails) return;
  await sendEmail(tx, { ...build({ audience }), to: user.email, audience, name: first(user.name) });
}

/** The job's own stages by name, first to final (the system outcomes are not stages). */
const stageNames = (pipeline: ApiStage[]) => pipeline.map((s) => s.name);

interface JobLike {
  id: string;
  title: string;
  vacancies: number;
}

// ------------------------------------------------------------- candidate ---

export function emailApplicationReceived(
  tx: Db,
  candidateId: string,
  app: { id: string },
  job: JobLike & { company: { name: string } },
  pipeline: ApiStage[]
): Promise<void> {
  return emailEvent(tx, candidateId, () => ({
    kind: "application-received",
    subject: `We received your application for ${job.title}`,
    text: `Your application reached ${job.company.name}. This is the path this job follows — you are at the first step:`,
    steps: { names: stageNames(pipeline), current: 0 },
    facts: [
      { label: "Role", value: job.title },
      { label: "Company", value: job.company.name },
      { label: "Applied on", value: day(new Date()) },
    ],
    cta: { label: "Track your application", path: `/app/applications/${app.id}` },
    link: { label: "See all your applications", path: "/app/applications" },
  }));
}

export function emailSelected(
  tx: Db,
  candidateId: string,
  app: { id: string },
  job: JobLike & { company: { name: string } },
  pipeline: ApiStage[]
): Promise<void> {
  const final = stageInfo(pipeline, FINAL_STAGE_ID);
  return emailEvent(tx, candidateId, () => ({
    kind: "application-selected",
    subject: `Good news about your application for ${job.title}`,
    text: `${job.company.name} selected you for ${job.title}. Congratulations!\n\nThe recruiter will contact you about the next steps. If you can't take the offer, you can decline it from your application page so the seat goes to someone else.`,
    steps: { names: stageNames(pipeline), current: pipeline.length - 1 },
    facts: [
      { label: "Role", value: job.title },
      { label: "Company", value: job.company.name },
      { label: "Stage", value: final.name },
    ],
    cta: { label: "Open your application", path: `/app/applications/${app.id}` },
  }));
}

// ----------------------------------------------------------- company admin ---

export async function emailCloseRequested(tx: Db, adminIds: string[], job: JobLike, askedBy: string, confirmed: number): Promise<void> {
  const open = await tx.application.count({ where: { jobId: job.id, stageId: { not: null, notIn: [FINAL_STAGE_ID] } } });
  for (const adminId of adminIds) {
    await emailEvent(tx, adminId, () => ({
      kind: "close-requested",
      subject: `${askedBy} asked to close "${job.title}"`,
      text: "The job's owner asked to close it. Nothing changes until you finalize the close: candidates still in an open stage are then told the position is closed.",
      facts: [
        { label: "Job", value: job.title },
        { label: "Asked by", value: askedBy },
        { label: "Still in the pipeline", value: plural(open, "candidate") },
      ],
      meter: { label: "Seats filled", value: confirmed, of: job.vacancies },
      cta: { label: "Review and close", path: `/admin/jobs/${job.id}` },
    }));
  }
}

export async function emailCapacityReached(tx: Db, adminIds: string[], job: JobLike, ownerName: string, confirmed: number): Promise<void> {
  for (const adminId of adminIds) {
    await emailEvent(tx, adminId, () => ({
      kind: "capacity-reached",
      subject: `"${job.title}" has a candidate for every seat`,
      text: "The number of selected candidates reached the job's vacancies. The job stays open — HireLens never closes a job by itself. You or the owner decide what happens next.",
      facts: [
        { label: "Job", value: job.title },
        { label: "Owner", value: ownerName },
      ],
      meter: { label: "Seats filled", value: confirmed, of: job.vacancies },
      cta: { label: "Open the job", path: `/admin/jobs/${job.id}` },
      // No person's name on the web copy (it is readable by anyone holding the link).
      webViewUrl: webViewUrl({
        kind: "capacity-reached",
        title: job.title,
        meter: { label: "Seats filled", value: confirmed, of: job.vacancies },
      }),
    }));
  }
}

// ------------------------------------------------------------ closing report ---

export interface CloseCounts {
  /** Kept in the final stage. */
  selected: number;
  /** Rejected by this close (still open, or confirmed but not kept). */
  toldAtClose: number;
  /** Where the candidates who were still in the pipeline stood, stage by stage. */
  atClose: { label: string; value: number }[];
}

/** To the admin who closed it and to the job's owner — the same numbers, no names of candidates. */
export async function emailJobClosed(
  tx: Db,
  job: JobLike & { companyId: string; postedByRecruiterId: string; createdAt: Date },
  closer: Actor["user"],
  adminIds: string[],
  counts: CloseCounts
): Promise<void> {
  const [byOutcome, total, owner] = await Promise.all([
    tx.application.groupBy({ by: ["outcome"], where: { jobId: job.id, outcome: { not: null } }, _count: { _all: true } }),
    tx.application.count({ where: { jobId: job.id } }),
    tx.user.findUnique({ where: { id: job.postedByRecruiterId }, select: { name: true } }),
  ]);
  const of = (outcome: string) => byOutcome.find((r) => r.outcome === outcome)?._count._all ?? 0;
  // The close has already turned its own rejections into the Rejected outcome.
  const rejectedEarlier = Math.max(0, of("rejected") - counts.toldAtClose);
  const withdrew = of("withdrawn");
  const declined = of("declined");
  const now = new Date();
  const days = Math.max(1, Math.round((now.getTime() - job.createdAt.getTime()) / 86_400_000));

  const numbers = {
    meter: { label: "Seats filled", value: counts.selected, of: job.vacancies },
    split: {
      title: `How ${plural(total, "application")} ended`,
      parts: [
        { label: "Selected", value: counts.selected },
        { label: "Rejected earlier", value: rejectedEarlier },
        { label: "Told at the close", value: counts.toldAtClose },
        { label: "Withdrew", value: withdrew },
        { label: "Declined", value: declined },
      ],
    },
    table: { title: "Where candidates were at the close", rows: counts.atClose.map((r) => ({ label: r.label, value: String(r.value) })) },
  };
  const view = webViewUrl({ kind: "job-closed", title: job.title, ...numbers });
  const stats = (rejectedBy: string) => [
    { label: "Applications", value: String(total), hint: "in total" },
    { label: "Selected", value: String(counts.selected), hint: "kept at the close" },
    { label: "Told at the close", value: String(counts.toldAtClose), hint: "still in the pipeline" },
    { label: "Rejected earlier", value: String(rejectedEarlier), hint: rejectedBy },
    { label: "Withdrew", value: String(withdrew), hint: "by the candidate" },
    { label: "Declined the offer", value: String(declined), hint: "seat given back" },
  ];
  const span = `${plural(days, "day")} (${day(job.createdAt)} – ${day(now)})`;

  for (const adminId of adminIds) {
    const self = adminId === closer.id;
    await emailEvent(tx, adminId, () => ({
      kind: "job-closed",
      subject: `Closing report: "${job.title}"`,
      text: `${self ? "You closed this job" : `${closer.name} closed this job`}. Here is how it ended — counts only, no candidate names.`,
      facts: [
        { label: "Job", value: job.title },
        { label: "Owner", value: owner?.name ?? "—" },
        { label: "On HireLens for", value: span },
      ],
      stats: stats("by the recruiter"),
      ...numbers,
      cta: { label: "Open the closed job", path: `/admin/jobs/${job.id}` },
      link: { label: "See company analytics", path: "/admin/analytics" },
      webViewUrl: view,
    }));
  }
  if (!adminIds.includes(job.postedByRecruiterId)) {
    await emailEvent(tx, job.postedByRecruiterId, () => ({
      kind: "job-closed",
      subject: `${closer.name} closed "${job.title}"`,
      text: "Your company's admin closed this job. The board is read-only now. Here is how it ended — counts only, no candidate names.",
      facts: [
        { label: "Job", value: job.title },
        { label: "Closed by", value: closer.name },
        { label: "On HireLens for", value: span },
      ],
      stats: stats("by you"),
      ...numbers,
      cta: { label: "Open the board", path: `/recruiter/jobs/${job.id}/board` },
      link: { label: "See your analytics", path: "/recruiter/analytics" },
      webViewUrl: view,
    }));
  }
}

// ------------------------------------------------------------- the switch ---

/** `paused` = the super-admin switched this reader's update emails off for
 *  everyone; the person's own choice is kept and applies again afterwards. */
export interface EmailUpdates {
  enabled: boolean;
  paused: boolean;
}

const pausedFor = async (actor: Actor) => (await updatesOff()).has(actor.role === "candidate" ? "candidate" : "company");

/** GET /api/me/email-updates */
export async function getEmailUpdates(actor: Actor): Promise<EmailUpdates> {
  const [row, paused] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: actor.id }, select: { eventEmails: true } }),
    pausedFor(actor),
  ]);
  return { enabled: row.eventEmails, paused };
}

/** PATCH /api/me/email-updates — only ever the caller's own switch. */
export async function setEmailUpdates(actor: Actor, enabled: boolean): Promise<EmailUpdates> {
  await prisma.user.update({ where: { id: actor.id }, data: { eventEmails: enabled } });
  return { enabled, paused: await pausedFor(actor) };
}
