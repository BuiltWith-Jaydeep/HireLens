// Audit log reads (S16). Rows are written on the server inside the change
// they record. A company admin reads only their company's rows; the
// super-admin reads every row. Rows never contain candidate data.
//
// On the server since phases.md B8 (server/src/services/audit.ts): the actor
// is the session cookie's user.

import type { AuditEntry, AuditExport } from "@shared/types";
import type { AuditQuery } from "@shared/validation/platform";
import { http } from "./http";

export { AUDIT_PAGE } from "@shared/validation/platform";

/** The values an empty filter leaves out of the URL. */
const clean = (f: AuditQuery) =>
  Object.fromEntries(Object.entries({ ...f, q: f.q?.trim() }).filter(([, v]) => v !== undefined && v !== "")) as Record<string, string>;

/** GET /api/audit?q=&role=&kind=&period=&companyId= — newest first, at most AUDIT_PAGE rows. */
export async function getAuditLog(filters: AuditQuery | string = {}): Promise<AuditEntry[]> {
  const f = typeof filters === "string" ? { q: filters } : filters;
  return http.get<AuditEntry[]>("/audit", { query: clean(f) });
}

/** GET /api/super/audit/export — every matching row (super-admin only). */
export async function exportAuditLog(filters: AuditQuery = {}): Promise<AuditExport> {
  return http.get<AuditExport>("/super/audit/export", { query: clean(filters) });
}
