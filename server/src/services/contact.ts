// The public contact form (Phase 9). A message is saved to the database first, so
// it can never be lost, then copied to the owner's Google Sheet in the background.
// A copy that fails stays waiting and the daily sweep tries again.
// Nothing is emailed (owner decision): no alert to the owner, none to the sender.
import type { ContactBody } from "@shared/validation/contact.js";
import { CONTACT_TOPIC_LABELS } from "@shared/validation/contact.js";
import { prisma } from "../lib/db.js";
import { runInBackground } from "../lib/background.js";
import { reportError } from "../lib/monitoring.js";
import { appendRow, sheetConfigured } from "../lib/sheets.js";

/** Sent rows are removed this long after they reached the Sheet (the Sheet is the record). */
export const CONTACT_KEEP_DAYS = 30;
/** After this many failed copies a row waits for the owner to look at it. */
const MAX_TRIES = 20;
const SAME_MESSAGE_WINDOW_MS = 10 * 60_000;

const when = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: false });

/** Save a message; returns false when the very same one came a moment ago (a double click). */
export async function saveContact(body: ContactBody): Promise<boolean> {
  const since = new Date(Date.now() - SAME_MESSAGE_WINDOW_MS);
  const twin = await prisma.contactMessage.findFirst({
    where: { email: body.email, message: body.message, createdAt: { gt: since } },
    select: { id: true },
  });
  if (twin) return false;
  const row = await prisma.contactMessage.create({
    data: { name: body.name, email: body.email, topic: body.topic, message: body.message },
    select: { id: true },
  });
  runInBackground("contact sheet", () => copyToSheet(row.id));
  return true;
}

/** Copy one saved message to the Sheet. Never throws: a failure leaves the row waiting. */
export async function copyToSheet(id: string): Promise<boolean> {
  if (!sheetConfigured()) return false;
  const row = await prisma.contactMessage.findUnique({ where: { id } });
  if (!row || row.sheetSentAt) return false;
  const topic = CONTACT_TOPIC_LABELS[row.topic as keyof typeof CONTACT_TOPIC_LABELS] ?? row.topic;
  try {
    await appendRow([when(row.createdAt), row.name, row.email, topic, row.message, row.id]);
    await prisma.contactMessage.updateMany({
      where: { id, sheetSentAt: null },
      data: { sheetSentAt: new Date(), sheetTries: { increment: 1 } },
    });
    return true;
  } catch (err) {
    await prisma.contactMessage.updateMany({ where: { id, sheetSentAt: null }, data: { sheetTries: { increment: 1 } } });
    console.error(`[contact] the Sheet copy failed: ${err instanceof Error ? err.message : "unknown error"}`);
    reportError(err, { contact: "sheet" });
    return false;
  }
}

/** The daily sweep: copy what is still waiting, and forget old sent rows. */
export async function sweepContact(now: Date, deadline: number): Promise<{ copied: number; removed: number }> {
  let copied = 0;
  if (sheetConfigured()) {
    const waiting = await prisma.contactMessage.findMany({
      where: { sheetSentAt: null, sheetTries: { lt: MAX_TRIES } },
      orderBy: { createdAt: "asc" },
      take: 50,
      select: { id: true },
    });
    for (const { id } of waiting) {
      if (Date.now() >= deadline) break;
      if (await copyToSheet(id)) copied += 1;
    }
  }
  const removed = await prisma.contactMessage.deleteMany({
    where: { sheetSentAt: { lt: new Date(now.getTime() - CONTACT_KEEP_DAYS * 86_400_000) } },
  });
  return { copied, removed: removed.count };
}
