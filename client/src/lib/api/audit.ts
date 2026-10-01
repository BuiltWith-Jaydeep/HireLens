// Audit log reads (S16). Writes happen inside the other adapters through
// internal.audit(). A company admin reads only their company's rows; the
// super-admin reads every row. Rows never contain candidate data.

import type { AuditEntry } from "@shared/types";
import { ApiError, clone, latency, maybeFail } from "./client";
import { db } from "./store";

export const AUDIT_PAGE = 200;

/** GET /api/audit?q= — newest first, at most AUDIT_PAGE rows. */
export async function getAuditLog(userId: string, q = ""): Promise<AuditEntry[]> {
  await latency();
  maybeFail("load the audit log", "Retry in a moment.");
  const u = db.users.find((x) => x.id === userId && !x.deletedAt && x.status === "active");
  if (!u || (u.role !== "admin" && u.role !== "superadmin")) {
    throw new ApiError("You don't have access to the audit log.", 403, "Go back to your dashboard.");
  }
  const needle = q.trim().toLowerCase();
  return clone(
    db.auditLog
      .filter((e) => u.role === "superadmin" || e.companyId === u.companyId)
      .filter((e) => (needle ? `${e.summary} ${e.actorName} ${e.action}`.toLowerCase().includes(needle) : true))
      .slice(0, AUDIT_PAGE)
  );
}
