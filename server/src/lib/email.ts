// Outgoing email (B7, rebuilt in B15). Every email is a row in EmailLog; in
// EMAIL_MODE=send it is also delivered — AFTER the response, so a slow or
// failing mail server never slows or fails the request, and an email whose
// transaction rolled back is never sent (its row doesn't exist).
//
//   sendEmail(tx, mail)   inside the caller's transaction: writes the row
//   emailOutbox           middleware: collects a request's emails and delivers
//                         them once the response has gone out (waitUntil on Vercel)
//
// Delivery is one email at a time, on one connection, so a job close that
// tells hundreds of people can't trip Gmail's limits and the daily budget is
// counted before each one. The sending accounts take turns (the least-used one
// goes next), and an email that failed or was skipped is tried again: with the
// next delivery run, by the daily sweep, or from the super-admin's email page.
//
// A code is never stored in plain text once emails really go out: the row
// keeps "••••••" and only the delivered message holds the code.
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import type { RequestHandler } from "express";
import nodemailer, { type Transporter } from "nodemailer";
import { waitUntil } from "@vercel/functions";
import { EVENT_EMAIL_KINDS, emailGroupOf, type EmailGroup, type EmailKind } from "@shared/types/index.js";
import { config } from "../config.js";
import type { Db } from "./accounts.js";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "./db.js";
import { heroFileOf, oneLine, picturesAreHosted, renderEmailHtml, renderEmailText, type EmailContent } from "./email/layout.js";
import { HttpError } from "./errors.js";
import { newId } from "./ids.js";
import { notifyMany } from "./notify.js";

export interface OutgoingEmail extends EmailContent {
  to: string;
}

interface Queued {
  id: string;
  mail: OutgoingEmail;
}

/** One Gmail account delivers to about 500 recipients a day. What matters most
 *  is cut last: event emails stop first, then account notices, then codes
 *  (owner decisions 2026-10-03 and 2026-10-04). Each number is per sending
 *  account — with four accounts the day's totals are four times these. */
export const DAILY_EVENT_BUDGET = 300;
export const DAILY_NOTICE_BUDGET = 400;
export const DAILY_CODE_BUDGET = 480;
const DAY_MS = 24 * 60 * 60 * 1000;

const isCode = (kind: EmailKind) => kind === "verification-code" || kind === "account-setup-code" || kind === "password-reset-code";
const isEvent = (kind: EmailKind) => (EVENT_EMAIL_KINDS as readonly EmailKind[]).includes(kind);
const budgetOf = (kind: EmailKind) => (isCode(kind) ? DAILY_CODE_BUDGET : isEvent(kind) ? DAILY_EVENT_BUDGET : DAILY_NOTICE_BUDGET);

/** `sender` is the index of the account to send from (Gmail only). */
type Transport = (mail: OutgoingEmail, html: string, sender: number) => Promise<void>;

// The pictures every email carries inside itself (no remote images until B19 hosts them).
const pictures = new Map<string, Promise<Buffer>>();
const picture = (file: string) => {
  let bytes = pictures.get(file);
  if (!bytes) {
    bytes = readFile(new URL(`./email/heroes/${file}`, import.meta.url));
    pictures.set(file, bytes);
  }
  return bytes;
};
async function attachments(mail: OutgoingEmail) {
  // Loaded from the public folder: nothing travels with the email.
  if (picturesAreHosted()) return [];
  const files = [
    ["hl-owl", "owl.png", "image/png"],
    ["hl-wordmark", "wordmark.png", "image/png"],
    ["hl-hero", heroFileOf(mail), "image/gif"],
  ] as const;
  return Promise.all(files.map(async ([cid, file, contentType]) => ({ cid, file, contentType, content: await picture(file) })));
}

const smtp = new Map<number, Transporter>();
/** A mail server that doesn't answer is a failed send (retried later), never a request left hanging (B18). */
const SEND_TIMEOUT_MS = 20_000;

const realTransport: Transport = async (mail, html, sender) => {
  const text = renderEmailText(mail);
  const files = await attachments(mail);
  if (config.email.provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.email.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: config.email.from,
        to: mail.to,
        subject: mail.subject,
        text,
        html,
        attachments: files.map((f) => ({ filename: f.file, content: f.content.toString("base64"), content_id: f.cid })),
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}`);
    return;
  }
  const account = config.email.senders[sender]!;
  let line = smtp.get(sender);
  if (!line) {
    line = nodemailer.createTransport({
      service: "gmail",
      pool: true,
      maxConnections: 1,
      auth: { user: account.user, pass: account.pass },
      connectionTimeout: SEND_TIMEOUT_MS,
      greetingTimeout: SEND_TIMEOUT_MS,
      socketTimeout: SEND_TIMEOUT_MS,
    });
    smtp.set(sender, line);
  }
  // The first account keeps EMAIL_FROM; a backup sends under the same name from its own address.
  const from = sender === 0 ? config.email.from : `HireLens <${account.user}>`;
  await line.sendMail({
    from,
    to: mail.to,
    subject: mail.subject,
    text,
    html,
    attachments: files.map((f) => ({ cid: f.cid, filename: f.file, contentType: f.contentType, contentDisposition: "inline" as const, content: f.content })),
  });
};

/** Tests swap these in to exercise the sending path without a mail server. */
let sending = config.email.send;
let transport: Transport = realTransport;
const realSenders = () => (config.email.provider === "gmail" ? config.email.senders.map((s) => s.user.toLowerCase()) : ["resend"]);
/** The name of each sending account, by its index: its address. */
let senders: string[] = realSenders();
export function setEmailTransport(fake: Transport | null, fakeSenders = 1): void {
  sending = fake ? true : config.email.send;
  transport = fake ?? realTransport;
  senders = fake ? Array.from({ length: fakeSenders }, (_, i) => `sender-${i + 1}@test.example`) : realSenders();
}
export const emailSenders = (): string[] => [...senders];
export const emailIsSending = (): boolean => sending;

/** A failed email is tried this many times in all, and never once it is this old. */
export const EMAIL_MAX_TRIES = 3;
export const EMAIL_RETRY_HOURS = 24;
/** How long a failed email rests before its 2nd and its 3rd try. */
const RETRY_WAITS_MS = [5 * 60_000, 60 * 60_000] as const;
/** A queued email nobody picked up for this long lost its server: it is picked up again. */
const STUCK_MS = 10 * 60_000;
const SKIPPED = "Skipped: the daily email budget is used up.";
const ALL_PAUSED = "Skipped: every sending account is paused.";
/** What the log says about an update email dropped because its reader no longer wants it. */
export const NO_LONGER_WANTED = "Not sent: the reader switched updates off or the account is no longer active.";
/** A notice is written for every this many emails that wait for the day's budget. */
const WAITING_NOTICE_EVERY = 20;

/** Accounts the super-admin paused (a PlatformSetting row holding their addresses). */
export const MAIL_PAUSED_KEY = "mailPaused";
export async function pausedSenders(): Promise<Set<string>> {
  const row = await prisma.platformSetting.findUnique({ where: { key: MAIL_PAUSED_KEY } });
  return new Set(Array.isArray(row?.value) ? row.value.filter((v): v is string => typeof v === "string") : []);
}

/** The groups of update emails the super-admin switched off for everyone (a
 *  PlatformSetting row holding their names). No row, or a damaged one = all on. */
export const MAIL_UPDATES_OFF_KEY = "mailUpdatesOff";
/** What the log says about an email that was never sent because of the switch. */
export const SWITCHED_OFF = "Not sent: these update emails are switched off for everyone.";
export async function updatesOff(db: Db = prisma): Promise<Set<EmailGroup>> {
  const row = await db.platformSetting.findUnique({ where: { key: MAIL_UPDATES_OFF_KEY } });
  return new Set(Array.isArray(row?.value) ? row.value.filter((v): v is EmailGroup => v === "candidate" || v === "company") : []);
}
/** Only an update email can be switched off — a code or an account email never asks. */
async function isSwitchedOff(db: Db, kind: string): Promise<boolean> {
  const group = emailGroupOf(kind);
  return group !== null && (await updatesOff(db)).has(group);
}

/**
 * Today's sending accounts that may still send, each with what it sent in the
 * last 24 hours. A PAUSED account is left out of both sides of the budget
 * (audit GD-001/GD-002): what it sent earlier must not use up the open ones'
 * capacity, or pausing an account could stop every email for a day.
 */
async function openAccounts(): Promise<{ open: { index: number; sent: number }[]; sent: number }> {
  const since = new Date(Date.now() - DAY_MS);
  const [rows, paused] = await Promise.all([
    prisma.emailLog.groupBy({ by: ["sender"], where: { status: "sent", sentAt: { gte: since } }, _count: { _all: true } }),
    pausedSenders(),
  ]);
  const sentBy = new Map(rows.map((r) => [r.sender, r._count._all]));
  const open = senders
    .map((name, index) => ({ index, name, sent: sentBy.get(name) ?? 0 }))
    .filter((a) => !paused.has(a.name))
    .map(({ index, sent }) => ({ index, sent }));
  return { open, sent: open.reduce((sum, a) => sum + a.sent, 0) };
}

/** Refuses to issue a code that could not be delivered anyway. */
export async function assertCodeBudget(): Promise<void> {
  if (!sending) return;
  const { open, sent } = await openAccounts();
  if (open.length === 0 || sent >= DAILY_CODE_BUDGET * open.length) {
    throw new HttpError(503, "We can't send emails right now.", "Please try again in a few hours.");
  }
}

/**
 * The accounts to try for this email, in order: the one that sent the fewest
 * in the last 24 hours first, so the load is spread evenly and no account
 * carries the day alone (owner decision 2026-10-04). Empty = the day's budget
 * for this kind of email is used up, or every account is paused.
 */
async function sendOrder(kind: EmailKind): Promise<{ order: number[]; why: string }> {
  const { open, sent } = await openAccounts();
  if (open.length === 0) return { order: [], why: ALL_PAUSED };
  if (sent >= budgetOf(kind) * open.length) return { order: [], why: SKIPPED };
  const order = open.filter((a) => a.sent < DAILY_CODE_BUDGET).sort((a, b) => a.sent - b.sent || a.index - b.index);
  return { order: order.map((a) => a.index), why: SKIPPED };
}

/** The reason only — never the message or a code; an address in it is hidden
 *  (a mail server's error often names the recipient). */
const reasonOf = (err: unknown) =>
  (err instanceof Error ? err.message : "unknown error").replace(/<?[^\s<>()"',;:]+@[^\s<>()"',;:]+>?/g, "<address>").slice(0, 300);

/** One notice per email that failed: when it first fails, and when it is given
 *  up (owner decision 2026-10-04). The kind and the reason — never the reader. */
async function tellSuperAdmins(kind: string, tries: number, again: boolean, reason: string): Promise<void> {
  if (tries !== 1 && again) return;
  const admins = await prisma.user.findMany({ where: { role: "superadmin", status: "active", deletedAt: null }, select: { id: true } });
  if (admins.length === 0) return;
  const what = `${kind.replace(/-/g, " ")} email`;
  const message = again
    ? `A ${what} was not sent: ${reason} It will be tried again.`
    : tries >= EMAIL_MAX_TRIES
      ? `A ${what} was given up after ${tries} tries: ${reason}`
      : `A ${what} was not sent and is not tried again (a code expires): ${reason}`;
  await notifyMany(prisma, admins.map((a) => ({ userId: a.id, kind: "platform" as const, message: message.slice(0, 400), href: "/super/email" })));
}

/** An update email still wanted by its reader: an active account that has not switched updates off. */
async function readerStillWants(to: string): Promise<boolean> {
  const user = await prisma.user.findFirst({ where: { email: to, deletedAt: null }, select: { status: true, eventEmails: true } });
  return user !== null && user.status === "active" && user.eventEmails;
}

/**
 * An email held back by the day's budget (or by every account being paused) is
 * waiting, not failed (audit GD-003): its tries are kept for real send
 * failures, and the super-admin hears of it once per WAITING_NOTICE_EVERY
 * emails, not once per email. False for an email that can't wait (a code).
 */
async function recordWaiting(id: string, reason: string): Promise<boolean> {
  const row = await prisma.emailLog.findUnique({ where: { id }, select: { error: true, payload: true } });
  if (!row || row.payload === null) return false;
  await prisma.emailLog.update({ where: { id }, data: { status: "failed", error: reason, triedAt: new Date() } });
  if (row.error === reason) return true; // already counted as waiting
  const waiting = await prisma.emailLog.count({
    where: { status: "failed", error: reason, tries: { lt: EMAIL_MAX_TRIES }, payload: { not: Prisma.DbNull } },
  });
  if (waiting % WAITING_NOTICE_EVERY !== 0) return true;
  const admins = await prisma.user.findMany({ where: { role: "superadmin", status: "active", deletedAt: null }, select: { id: true } });
  if (admins.length === 0) return true;
  const message = `${waiting} emails are waiting to be sent: ${reason.replace(/^Skipped: /, "")} They go out as soon as they can.`;
  await notifyMany(prisma, admins.map((a) => ({ userId: a.id, kind: "platform" as const, message: message.slice(0, 400), href: "/super/email" })));
  return true;
}

/** Send one claimed email. True = it was delivered. `retry` = it was queued before and is being tried again. */
async function deliver({ id, mail }: Queued, retry = false): Promise<boolean> {
  let sender: string | null = null;
  // Both are set on every path that reaches the code after the try.
  let reason: string;
  let held: boolean;
  try {
    // Switched off after it was queued (or while it waited for another try): dropped for good.
    if (await isSwitchedOff(prisma, mail.kind)) {
      await prisma.emailLog.updateMany({ where: { id }, data: { status: "logged", error: SWITCHED_OFF, payload: Prisma.DbNull } });
      return false;
    }
    // The person's own switch and their account were checked when the event
    // happened; an email that waited for a retry is checked again (audit GD-004).
    if (retry && isEvent(mail.kind) && !(await readerStillWants(mail.to))) {
      await prisma.emailLog.updateMany({ where: { id }, data: { status: "logged", error: NO_LONGER_WANTED, payload: Prisma.DbNull } });
      return false;
    }
    const { order, why } = await sendOrder(mail.kind);
    reason = why;
    held = order.length === 0;
    const html = order.length > 0 ? renderEmailHtml(mail) : "";
    for (const index of order) {
      sender = senders[index] ?? null;
      try {
        await transport(mail, html, index);
      } catch (err) {
        reason = reasonOf(err);
        console.error(`[email] sender ${index + 1} of ${senders.length} could not send a ${mail.kind}: ${reason}`);
        continue;
      }
      // It has left: whatever happens to the row now, it must not be sent again.
      await prisma.emailLog
        .updateMany({ where: { id }, data: { status: "sent", sentAt: new Date(), sender, error: null, tries: { increment: 1 }, triedAt: new Date(), payload: Prisma.DbNull } })
        .catch(() => console.error(`[email] ${mail.kind} ${id} was sent but could not be marked as sent`));
      return true;
    }
  } catch (err) {
    reason = reasonOf(err);
    held = false;
  }
  console.error(`[email] ${mail.kind} ${id} was not delivered: ${reason}`);
  try {
    if (held && (await recordWaiting(id, reason))) return false;
    const row = await prisma.emailLog.update({
      where: { id },
      data: { status: "failed", error: reason, sender, tries: { increment: 1 }, triedAt: new Date() },
      select: { tries: true, payload: true },
    });
    await tellSuperAdmins(mail.kind, row.tries, row.payload !== null && row.tries < EMAIL_MAX_TRIES, reason.endsWith(".") ? reason : `${reason}.`);
  } catch {
    // The email's own outcome is recorded above or not at all; a notice is an extra.
  }
  return false;
}

/**
 * Try again what failed, was skipped or was left behind by a server that
 * stopped — never a code (it has no payload), never an email older than
 * EMAIL_RETRY_HOURS, never more than EMAIL_MAX_TRIES. A row is claimed in the
 * database first, so two servers can't send the same email twice.
 */
async function retryBatch(limit: number, force: boolean): Promise<{ tried: number; sent: number }> {
  const result = { tried: 0, sent: 0 };
  if (!sending) return result;
  const now = Date.now();
  const before = (ms: number) => ({ lt: new Date(now - ms) });
  const rows = await prisma.emailLog.findMany({
    where: {
      createdAt: { gte: new Date(now - EMAIL_RETRY_HOURS * 3_600_000) },
      tries: { lt: EMAIL_MAX_TRIES },
      payload: { not: Prisma.DbNull },
      OR: [
        {
          status: "failed",
          ...(force ? {} : { OR: [{ tries: { lte: 1 }, triedAt: before(RETRY_WAITS_MS[0]) }, { tries: 2, triedAt: before(RETRY_WAITS_MS[1]) }] }),
        },
        { status: "queued", triedAt: null, createdAt: before(STUCK_MS) },
        { status: "queued", triedAt: before(STUCK_MS) },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true, status: true, tries: true, triedAt: true, payload: true },
  });
  for (const row of rows) {
    const claimed = await prisma.emailLog.updateMany({
      where: { id: row.id, status: row.status, tries: row.tries, triedAt: row.triedAt },
      data: { status: "queued", triedAt: new Date() },
    });
    if (claimed.count !== 1) continue;
    result.tried += 1;
    if (await deliver({ id: row.id, mail: row.payload as unknown as OutgoingEmail }, true)) result.sent += 1;
  }
  return result;
}

const outbox = new AsyncLocalStorage<Queued[]>();
const inFlight = new Set<Promise<unknown>>();
/** Everything this server process sends goes through one line, in order. */
let line: Promise<unknown> = Promise.resolve();

function inLine<T>(work: () => Promise<T>): Promise<T> {
  const done = line.then(work);
  line = done.catch(() => undefined);
  const settled = done.then(
    () => undefined,
    () => undefined
  );
  inFlight.add(settled);
  void settled.finally(() => inFlight.delete(settled));
  return done;
}

/** The daily sweep and the super-admin's "Retry now" (`force` skips the rests between tries). */
export function retryEmails(limit: number, force = false): Promise<{ tried: number; sent: number }> {
  return inLine(() => retryBatch(limit, force));
}

/** Emails each delivery run also picks up from the ones waiting for another try. */
const RETRIES_PER_RUN = 5;

/** Deliver what a finished piece of work queued. A row that isn't there (its
 *  transaction rolled back) or that another server took is simply skipped. */
function flush(queue: Queued[]): void {
  const items = queue.splice(0);
  if (items.length === 0) return;
  const work = inLine(async () => {
    for (const item of items) {
      const claimed = await prisma.emailLog
        .updateMany({ where: { id: item.id, status: "queued", triedAt: null }, data: { triedAt: new Date() } })
        .catch(() => ({ count: 0 }));
      if (claimed.count === 1) await deliver(item);
    }
    await retryBatch(RETRIES_PER_RUN, false).catch(() => undefined);
  });
  waitUntil(work);
}

/** Collects the emails of one request and sends them once it has answered. */
export const emailOutbox: RequestHandler = (_req, res, next) => {
  const queue: Queued[] = [];
  res.on("finish", () => flush(queue));
  outbox.run(queue, next);
};

/** For work outside a request (the sweep script): run it, then deliver. */
export async function withEmailOutbox<T>(work: () => Promise<T>): Promise<T> {
  const queue: Queued[] = [];
  try {
    return await outbox.run(queue, work);
  } finally {
    flush(queue);
  }
}

/** Resolves when every email handed over so far has been sent or has failed. */
export async function emailsSettled(): Promise<void> {
  while (inFlight.size > 0) await Promise.all([...inFlight]);
}

/** On a developer's machine an event email leaves only for the project's own
 *  inbox (and its plus-aliases): demo accounts sit on real-looking addresses
 *  (owner decision 2026-10-04). Signup and account emails are not held back. */
function heldBackInDev(mail: OutgoingEmail): boolean {
  if (config.nodeEnv !== "development" || !isEvent(mail.kind)) return false;
  const own = config.email.smtpUser.toLowerCase();
  const [local = "", domain = ""] = mail.to.toLowerCase().split("@");
  return `${local.split("+")[0]}@${domain}` !== own;
}

/** Record an email (and queue it for delivery when emails are really sent). */
export async function sendEmail(db: Db, mail: OutgoingEmail): Promise<void> {
  const clean: OutgoingEmail = { ...mail, to: oneLine(mail.to), subject: oneLine(mail.subject) };
  const id = newId("emailLog");
  // Read inside the caller's transaction; the in-app notice of the same event is not affected.
  const off = await isSwitchedOff(db, clean.kind);
  const deliverIt = sending && !off && !heldBackInDev(clean);
  // Once emails leave the server, the log must not double as a list of live codes.
  const hide = (value: string) => (sending && clean.code ? value.split(clean.code).join("••••••") : value);
  await db.emailLog.create({
    data: {
      id,
      to: clean.to,
      kind: clean.kind,
      subject: hide(clean.subject),
      text: hide(renderEmailText(clean)),
      status: deliverIt ? "queued" : "logged",
      ...(off ? { error: SWITCHED_OFF } : {}),
      // A code is never sent again, so nothing of it is kept.
      ...(deliverIt && !clean.code ? { payload: clean as unknown as Prisma.InputJsonValue } : {}),
    },
  });
  if (deliverIt) outbox.getStore()?.push({ id, mail: clean });
}
