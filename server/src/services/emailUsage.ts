// The super-admin's email screen (B15b): what each sending account sent, what
// failed and why, and what is waiting for another try. Counts, account
// addresses and error reasons only — never a recipient, a subject or a text:
// most emails go to candidates, and the super-admin never sees candidate data.
import { trendDays, trendStart } from "@shared/analytics.js";
import type { EmailUsage } from "@shared/types/index.js";
import type { MailAccountBody } from "@shared/validation/platform.js";
import { config } from "../config.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import {
  DAILY_CODE_BUDGET,
  DAILY_EVENT_BUDGET,
  DAILY_NOTICE_BUDGET,
  EMAIL_MAX_TRIES,
  EMAIL_RETRY_HOURS,
  MAIL_PAUSED_KEY,
  emailIsSending,
  emailSenders,
  pausedSenders,
  retryEmails,
} from "../lib/email.js";
import { HttpError } from "../lib/errors.js";
import type { Actor } from "../middleware/requireAuth.js";

const HISTORY_DAYS = 7;
const FAILURES_SHOWN = 50;
const DAY_MS = 86_400_000;

/** GET /api/super/email */
export async function getEmailUsage(): Promise<EmailUsage> {
  const now = Date.now();
  const day = new Date(now - DAY_MS);
  const retryFrom = new Date(now - EMAIL_RETRY_HOURS * 3_600_000);
  const days = trendDays(HISTORY_DAYS);
  const [bySender, weekBySender, byKind, perDay, failed, paused] = await Promise.all([
    prisma.emailLog.groupBy({ by: ["sender", "status"], where: { createdAt: { gte: day } }, _count: { _all: true } }),
    prisma.emailLog.groupBy({ by: ["sender"], where: { status: "sent", sentAt: { gte: new Date(now - HISTORY_DAYS * DAY_MS) } }, _count: { _all: true } }),
    prisma.emailLog.groupBy({ by: ["kind", "status"], where: { createdAt: { gte: day }, status: { in: ["sent", "failed"] } }, _count: { _all: true } }),
    prisma.$queryRaw<{ day: string; status: string; n: number }[]>`
      SELECT to_char("createdAt" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, "status"::text AS status, count(*)::int AS n
      FROM "EmailLog" WHERE "createdAt" >= ${trendStart(HISTORY_DAYS)} AND "status" IN ('sent', 'failed')
      GROUP BY 1, 2`,
    prisma.emailLog.findMany({
      where: { status: "failed", createdAt: { gte: new Date(now - HISTORY_DAYS * DAY_MS) } },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: { id: true, kind: true, createdAt: true, sender: true, tries: true, error: true, payload: true },
    }),
    pausedSenders(),
  ]);

  const total = (status: string) => bySender.filter((r) => r.status === status).reduce((sum, r) => sum + r._count._all, 0);
  const of = (address: string, status: string) => bySender.find((r) => r.sender === address && r.status === status)?._count._all ?? 0;
  const waits = (f: (typeof failed)[number]) => f.payload !== null && f.tries < EMAIL_MAX_TRIES && f.createdAt >= retryFrom;
  const failedToday = failed.filter((f) => f.createdAt >= day);
  const waiting = failedToday.filter(waits).length;

  const kinds = new Map<string, { sent: number; failed: number }>();
  for (const row of byKind) {
    const entry = kinds.get(row.kind) ?? { sent: 0, failed: 0 };
    entry[row.status === "sent" ? "sent" : "failed"] += row._count._all;
    kinds.set(row.kind, entry);
  }
  const dayCount = (key: string, status: string) => perDay.find((r) => r.day === key && r.status === status)?.n ?? 0;

  return {
    mode: emailIsSending() ? "send" : "log",
    provider: config.email.provider,
    budgets: { event: DAILY_EVENT_BUDGET, notice: DAILY_NOTICE_BUDGET, code: DAILY_CODE_BUDGET },
    accounts: emailSenders().map((address) => ({
      address,
      paused: paused.has(address),
      sent: of(address, "sent"),
      failed: of(address, "failed"),
      sentWeek: weekBySender.find((r) => r.sender === address)?._count._all ?? 0,
    })),
    day: { sent: total("sent"), failed: total("failed"), waiting: waiting + total("queued"), lost: Math.max(0, total("failed") - waiting), logged: total("logged") },
    byKind: [...kinds].map(([kind, n]) => ({ kind, ...n })).sort((a, b) => b.sent + b.failed - (a.sent + a.failed)),
    history: days.map((d) => ({ day: d.key, label: d.label, sent: dayCount(d.key, "sent"), failed: dayCount(d.key, "failed") })),
    failures: failed.slice(0, FAILURES_SHOWN).map((f) => ({
      id: f.id,
      kind: f.kind,
      createdAt: f.createdAt.toISOString(),
      sender: f.sender,
      tries: f.tries,
      error: f.error ?? "No reason was recorded.",
      state: waits(f) ? "waiting" : "lost",
    })),
    maxTries: EMAIL_MAX_TRIES,
  };
}

/** PATCH /api/super/email/accounts — a paused account sends nothing until it is resumed. */
export async function setMailAccountPaused(actor: Actor, input: MailAccountBody): Promise<EmailUsage> {
  if (!emailSenders().includes(input.address)) throw new HttpError(404, "We couldn't find that sending account.", "Refresh the page.");
  const paused = await pausedSenders();
  if (paused.has(input.address) !== input.paused) {
    if (input.paused) paused.add(input.address);
    else paused.delete(input.address);
    const value = [...paused];
    await prisma.$transaction(async (tx) => {
      await tx.platformSetting.upsert({ where: { key: MAIL_PAUSED_KEY }, create: { key: MAIL_PAUSED_KEY, value }, update: { value } });
      await audit(tx, actor.user, {
        companyId: null,
        action: "email.account-switched",
        targetType: "setting",
        targetId: "email",
        summary: `${input.paused ? "Paused" : "Resumed"} the sending account ${input.address}.`,
      });
    });
  }
  return getEmailUsage();
}

/** POST /api/super/email/retry — try what is waiting now, without the rests between tries. */
export async function retryEmailsNow(): Promise<{ tried: number; sent: number }> {
  return retryEmails(50, true);
}
