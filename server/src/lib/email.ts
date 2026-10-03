// Outgoing email (B7). Every email is a row in EmailLog; in EMAIL_MODE=send it
// is also delivered — AFTER the response, so a slow or failing mail server
// never slows or fails the request, and an email whose transaction rolled
// back is never sent (its row doesn't exist).
//
//   sendEmail(tx, mail)   inside the caller's transaction: writes the row
//   emailOutbox           middleware: collects a request's emails and delivers
//                         them once the response has gone out (waitUntil on Vercel)
//
// A code is never stored in plain text once emails really go out: the row
// keeps "••••••" and only the delivered message holds the code.
import { AsyncLocalStorage } from "node:async_hooks";
import type { RequestHandler } from "express";
import nodemailer, { type Transporter } from "nodemailer";
import { waitUntil } from "@vercel/functions";
import { config } from "../config.js";
import type { Db } from "./accounts.js";
import { prisma } from "./db.js";
import { oneLine, renderEmailHtml, type EmailContent } from "./emailTemplate.js";
import { HttpError } from "./errors.js";
import { newId } from "./ids.js";

export interface OutgoingEmail extends EmailContent {
  to: string;
}

interface Queued {
  id: string;
  mail: OutgoingEmail;
}

/** Gmail delivers to about 500 recipients a day. Notices stop first, so the
 *  room that is left goes to codes (owner decision 2026-10-03). */
export const DAILY_NOTICE_BUDGET = 400;
export const DAILY_CODE_BUDGET = 480;
const DAY_MS = 24 * 60 * 60 * 1000;

const isCode = (mail: Pick<OutgoingEmail, "kind">) =>
  mail.kind === "verification-code" || mail.kind === "account-setup-code";

type Transport = (mail: OutgoingEmail, html: string) => Promise<void>;

let smtp: Transporter | undefined;

const realTransport: Transport = async (mail, html) => {
  const message = { from: config.email.from, to: mail.to, subject: mail.subject, text: mail.text, html };
  if (config.email.provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.email.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(message),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}`);
    return;
  }
  smtp ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user: config.email.smtpUser, pass: config.email.smtpPass },
  });
  await smtp.sendMail(message);
};

/** Tests swap these in to exercise the sending path without a mail server. */
let sending = config.email.send;
let transport: Transport = realTransport;
export function setEmailTransport(fake: Transport | null): void {
  sending = fake ? true : config.email.send;
  transport = fake ?? realTransport;
}

const sentSince = (since: Date) => prisma.emailLog.count({ where: { status: "sent", sentAt: { gte: since } } });

/** Refuses to issue a code that could not be delivered anyway. */
export async function assertCodeBudget(): Promise<void> {
  if (!sending) return;
  if ((await sentSince(new Date(Date.now() - DAY_MS))) >= DAILY_CODE_BUDGET) {
    throw new HttpError(503, "We can't send emails right now.", "Please try again in a few hours.");
  }
}

async function deliver({ id, mail }: Queued): Promise<void> {
  try {
    const sent = await sentSince(new Date(Date.now() - DAY_MS));
    if (sent >= (isCode(mail) ? DAILY_CODE_BUDGET : DAILY_NOTICE_BUDGET)) {
      await prisma.emailLog.updateMany({
        where: { id, status: "queued" },
        data: { status: "failed", error: "Skipped: the daily email budget is used up." },
      });
      return;
    }
    await transport(mail, renderEmailHtml(mail));
    await prisma.emailLog.updateMany({ where: { id, status: "queued" }, data: { status: "sent", sentAt: new Date() } });
  } catch (err) {
    // The reason only — never the message, the address book or a code.
    const reason = err instanceof Error ? err.message : "unknown error";
    console.error(`[email] ${mail.kind} ${id} was not delivered: ${reason}`);
    await prisma.emailLog
      .updateMany({ where: { id, status: "queued" }, data: { status: "failed", error: reason.slice(0, 300) } })
      .catch(() => undefined);
  }
}

const outbox = new AsyncLocalStorage<Queued[]>();
const inFlight = new Set<Promise<void>>();

/** Deliver what a finished piece of work queued. A row that isn't there (its
 *  transaction rolled back) is simply skipped by `deliver`'s conditional update. */
function flush(queue: Queued[]): void {
  for (const item of queue.splice(0)) {
    const work = prisma.emailLog
      .findUnique({ where: { id: item.id }, select: { id: true } })
      .then((row) => (row ? deliver(item) : undefined))
      .catch(() => undefined);
    inFlight.add(work);
    void work.finally(() => inFlight.delete(work));
    waitUntil(work);
  }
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

/** Record an email (and queue it for delivery when emails are really sent). */
export async function sendEmail(db: Db, mail: OutgoingEmail): Promise<void> {
  const clean: OutgoingEmail = { ...mail, to: oneLine(mail.to), subject: oneLine(mail.subject) };
  const id = newId("emailLog");
  // Once emails leave the server, the log must not double as a list of live codes.
  const hide = (value: string) => (sending && clean.code ? value.split(clean.code).join("••••••") : value);
  await db.emailLog.create({
    data: {
      id,
      to: clean.to,
      kind: clean.kind,
      subject: hide(clean.subject),
      text: hide(clean.text),
      status: sending ? "queued" : "logged",
    },
  });
  if (sending) outbox.getStore()?.push({ id, mail: clean });
}
