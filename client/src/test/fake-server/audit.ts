// The fake server's audit log read: the in-app mock body of lib/api/audit.ts,
// which moved to HTTP in phases.md B8 (real rules:
// server/src/services/audit.ts). Rows are written by internal.audit(). A
// company admin reads only their company's rows; the super-admin reads every
// row. Rows never contain candidate data.

import type { AuditEntry } from "@shared/types";
import { AUDIT_KINDS, AUDIT_PAGE, AUDIT_PERIODS, type AuditQuery } from "@shared/validation/platform";
import { ApiError } from "../../lib/api/client";
import { clone, db } from "./store";

/** GET /api/audit?q=&role=&kind=&period=&companyId= — newest first, at most AUDIT_PAGE rows. */
export function fakeGetAuditLog(userId: string, query: AuditQuery | string = {}): AuditEntry[] {
  const f: AuditQuery = typeof query === "string" ? { q: query } : query;
  const u = db.users.find((x) => x.id === userId && !x.deletedAt && x.status === "active");
  if (!u || (u.role !== "admin" && u.role !== "superadmin")) {
    throw new ApiError("You don't have access to the audit log.", 403, "Go back to your dashboard.");
  }
  const needle = (f.q ?? "").trim().toLowerCase();
  const kind = AUDIT_KINDS.find((k) => k.id === f.kind);
  const period = AUDIT_PERIODS.find((p) => p.id === f.period);
  const since = period ? Date.now() - period.hours * 3_600_000 : null;
  return clone(
    db.auditLog
      .filter((e) => (u.role === "superadmin" ? (f.companyId ? e.companyId === f.companyId : true) : e.companyId === u.companyId))
      .filter((e) => (needle ? `${e.summary} ${e.actorName} ${e.action}`.toLowerCase().includes(needle) : true))
      .filter((e) => (f.role ? e.actorRole === f.role : true))
      .filter((e) => (kind ? kind.prefixes.some((p) => e.action.startsWith(p)) : true))
      .filter((e) => (since != null ? new Date(e.createdAt).getTime() >= since : true))
      .slice(0, AUDIT_PAGE)
  );
}
