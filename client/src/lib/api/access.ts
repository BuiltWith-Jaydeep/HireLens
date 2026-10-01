// Recruiter access requests — the company admin's review queue.
//
// A recruiter's self-signup lands here only after (1) it matched an ACTIVE
// company and (2) the recruiter proved their email with a code. The company's
// admin — nobody else — approves or rejects it. The flags on each request
// (lib/company/matching.ts) are evidence, never a decision.
//
// Approve → the recruiter can log in. Reject (reason required) → they are
// emailed the reason and may apply again after the cooldown. Unreviewed
// requests expire after `pendingTtlDays`.

import type { AccessRequestView } from "@shared/types";
import { ApiError, latency, maybeFail } from "./client";
import { audit, notify, requireAdmin, sendEmail, sweepExpired } from "./internal";
import { db } from "./store";
import { REASON_MAX, REASON_MIN, requestView } from "./views";

/** GET /api/admin/recruiter-requests — pending requests to join the admin's
 *  company, newest first. */
export async function getRecruiterRequests(adminId: string): Promise<AccessRequestView[]> {
  await latency();
  maybeFail("load the access requests", "Retry in a moment.");
  sweepExpired();
  const { company } = requireAdmin(adminId);
  return db.accessRequests
    .filter((r) => r.kind === "recruiter-join" && r.companyId === company.id && r.status === "pending")
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map(requestView);
}

function openRequest(adminId: string, requestId: string) {
  sweepExpired();
  const { admin, company } = requireAdmin(adminId);
  const req = db.accessRequests.find(
    (r) => r.id === requestId && r.kind === "recruiter-join" && r.companyId === company.id
  );
  if (!req) {
    throw new ApiError("We couldn't find that request.", 404, "Refresh the list.");
  }
  if (req.status !== "pending") {
    throw new ApiError(
      req.status === "expired" ? "This request has expired." : "This request was already decided.",
      409,
      "Refresh the list."
    );
  }
  const user = db.users.find((u) => u.id === req.userId && !u.deletedAt);
  if (!user) throw new ApiError("The person behind this request no longer exists.", 404, "Refresh the list.");
  return { admin, company, req, user };
}

/** POST /api/admin/recruiter-requests/:id/approve */
export async function approveRecruiterRequest(adminId: string, requestId: string): Promise<AccessRequestView> {
  await latency(420, 760);
  maybeFail("approve this request", "Nothing was changed — try again.");
  const { admin, company, req, user } = openRequest(adminId, requestId);

  const now = new Date().toISOString();
  req.status = "approved";
  req.reviewerId = admin.id;
  req.reviewedAt = now;
  user.status = "active";

  notify(user.id, "account", `Welcome to ${company.name} on HireLens! Your recruiter account is ready.`, { href: "/recruiter" });
  sendEmail(
    user.email,
    "request-approved",
    `You're in — welcome to ${company.name} on HireLens`,
    `Hi ${user.name.split(" ")[0]},\n\n${admin.name} approved your request. Log in with the email and password you signed up with.`
  );
  audit(admin, {
    companyId: company.id,
    action: "recruiter.approved",
    targetType: "user",
    targetId: user.id,
    summary: `Approved ${user.name} (${user.email}) as a recruiter.`,
  });
  return requestView(req);
}

/** POST /api/admin/recruiter-requests/:id/reject — a reason is required and
 *  is sent to the applicant. */
export async function rejectRecruiterRequest(
  adminId: string,
  requestId: string,
  reason: string
): Promise<AccessRequestView> {
  await latency(420, 760);
  maybeFail("reject this request", "Nothing was changed — try again.");
  const text = reason.trim();
  if (text.length < REASON_MIN || text.length > REASON_MAX) {
    throw new ApiError(
      `Give a reason of ${REASON_MIN}–${REASON_MAX} characters.`,
      400,
      "The applicant sees this reason, so keep it clear and polite."
    );
  }
  const { admin, company, req, user } = openRequest(adminId, requestId);

  const now = new Date().toISOString();
  req.status = "rejected";
  req.reviewerId = admin.id;
  req.reviewedAt = now;
  req.rejectionReason = text;
  user.status = "rejected";

  sendEmail(
    user.email,
    "request-rejected",
    `Your request to join ${company.name} was not approved`,
    `Hi ${user.name.split(" ")[0]},\n\n${company.name}'s admin did not approve your request.\nReason: ${text}\n\nYou can apply again after ${db.settings.rejectCooldownHours} hours.`
  );
  audit(admin, {
    companyId: company.id,
    action: "recruiter.rejected",
    targetType: "user",
    targetId: user.id,
    summary: `Rejected ${user.name} (${user.email}): ${text}`,
  });
  return requestView(req);
}
