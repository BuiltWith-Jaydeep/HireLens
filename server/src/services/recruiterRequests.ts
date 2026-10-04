// Recruiter access requests — the company admin's review queue
// (signup-and-approval-flow.md §4.4), ported from the mock's access.ts.
//
// A recruiter's signup lands here only after it matched the company and the
// recruiter proved their email. The company's admin — nobody else — approves
// or rejects it. Another company's request answers the same 404 as a missing
// one. The flags on a request are evidence, never a decision.
import type { AccessRequestView } from "@shared/types/index.js";
import { REASON_MAX, REASON_MIN } from "@shared/validation/platform.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { sendEmail } from "../lib/email.js";
import { HttpError } from "../lib/errors.js";
import { notify } from "../lib/notify.js";
import { getSettings } from "../lib/settings.js";
import type { Actor } from "../middleware/requireAuth.js";
import { sweepExpired } from "./sweep.js";
import { companyIdOf, firstName, loadRequestView, requestInclude, requestView, type RequestRow } from "./views.js";

export const requestNotFound = () => new HttpError(404, "We couldn't find that request.", "Refresh the list.");

/** A request somebody (or the expiry sweep) already closed. */
export const alreadyDecided = (status: string) =>
  new HttpError(409, status === "expired" ? "This request has expired." : "This request was already decided.", "Refresh the list.");

/** The reason an applicant is emailed: long enough to mean something. */
export function cleanReason(reason: string, action: string): string {
  const text = reason.trim();
  if (text.length < REASON_MIN || text.length > REASON_MAX) {
    throw new HttpError(400, `Give a reason of ${REASON_MIN}–${REASON_MAX} characters.`, action);
  }
  return text;
}

/** GET /api/admin/recruiter-requests — pending requests to join the admin's
 *  company, newest first. */
export async function listRecruiterRequests(actor: Actor): Promise<AccessRequestView[]> {
  await sweepExpired();
  const rows = await prisma.accessRequest.findMany({
    where: { kind: "recruiter_join", companyId: companyIdOf(actor), status: "pending" },
    orderBy: { createdAt: "desc" },
    include: requestInclude,
  });
  return rows.map(requestView);
}

async function openRequest(actor: Actor, requestId: string): Promise<RequestRow> {
  await sweepExpired();
  const req = await prisma.accessRequest.findUnique({ where: { id: requestId }, include: requestInclude });
  if (!req || req.kind !== "recruiter_join" || req.companyId !== companyIdOf(actor)) throw requestNotFound();
  if (req.status !== "pending") throw alreadyDecided(req.status);
  if (req.user.deletedAt) {
    throw new HttpError(404, "The person behind this request no longer exists.", "Refresh the list.");
  }
  return req;
}

/** POST /api/admin/recruiter-requests/:id/approve */
export async function approveRecruiterRequest(actor: Actor, requestId: string): Promise<AccessRequestView> {
  const req = await openRequest(actor, requestId);
  const { user, company } = req;

  await prisma.$transaction(async (tx) => {
    // Only if it is still waiting: two clicks (or a click and the sweep) decide it once.
    const claimed = await tx.accessRequest.updateMany({
      where: { id: req.id, status: "pending" },
      data: { status: "approved", reviewerId: actor.id, reviewedAt: new Date() },
    });
    if (claimed.count !== 1) throw alreadyDecided("approved");
    await tx.user.update({ where: { id: user.id }, data: { status: "active" } });
    await notify(tx, user.id, "account", `Welcome to ${company.name} on HireLens! Your recruiter account is ready.`, "/recruiter");
    await sendEmail(tx, {
      to: user.email,
      kind: "request-approved",
      audience: "recruiter",
      name: firstName(user.name),
      subject: `You're approved — welcome to ${company.name} on HireLens`,
      text: `${company.name}'s admin approved your request. Your recruiter account is ready: sign in with the email and password you chose at signup.`,
      cta: { label: "Sign in", path: "/login" },
    });
    await audit(tx, actor.user, {
      companyId: company.id,
      action: "recruiter.approved",
      targetType: "user",
      targetId: user.id,
      summary: `Approved ${user.name} (${user.email}) as a recruiter.`,
    });
  });
  return loadRequestView(req.id);
}

/** POST /api/admin/recruiter-requests/:id/reject — a reason is required and
 *  is sent to the applicant. */
export async function rejectRecruiterRequest(actor: Actor, requestId: string, reason: string): Promise<AccessRequestView> {
  const text = cleanReason(reason, "The applicant sees this reason, so keep it clear and polite.");
  const req = await openRequest(actor, requestId);
  const { user, company } = req;
  const { rejectCooldownHours } = await getSettings();

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.accessRequest.updateMany({
      where: { id: req.id, status: "pending" },
      data: { status: "rejected", reviewerId: actor.id, reviewedAt: new Date(), rejectionReason: text },
    });
    if (claimed.count !== 1) throw alreadyDecided("rejected");
    await tx.user.update({ where: { id: user.id }, data: { status: "rejected" } });
    await sendEmail(tx, {
      to: user.email,
      kind: "request-rejected",
      audience: "recruiter",
      name: firstName(user.name),
      subject: "An update on your HireLens request",
      text: `${company.name}'s admin did not approve your request to join as a recruiter. You can apply again after ${rejectCooldownHours} hours.\n\nThe reason they gave:`,
      quote: text,
      link: { label: "Read how joining a company works", path: "/help" },
    });
    await audit(tx, actor.user, {
      companyId: company.id,
      action: "recruiter.rejected",
      targetType: "user",
      targetId: user.id,
      summary: `Rejected ${user.name} (${user.email}): ${text}`,
    });
  });
  return loadRequestView(req.id);
}
