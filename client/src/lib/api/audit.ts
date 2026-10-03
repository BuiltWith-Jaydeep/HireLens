// Audit log reads (S16). Rows are written on the server inside the change
// they record. A company admin reads only their company's rows; the
// super-admin reads every row. Rows never contain candidate data.
//
// On the server since phases.md B8 (server/src/services/audit.ts): the actor
// is the session cookie's user.

import type { AuditEntry } from "@shared/types";
import { http } from "./http";

export { AUDIT_PAGE } from "@shared/validation/platform";

/** GET /api/audit?q= — newest first, at most AUDIT_PAGE rows. */
export async function getAuditLog(q = ""): Promise<AuditEntry[]> {
  return http.get<AuditEntry[]>("/audit", { query: { q: q.trim() || undefined } });
}
