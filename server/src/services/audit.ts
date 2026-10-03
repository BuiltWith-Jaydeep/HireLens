// Audit log reads (S16), ported from the mock's audit.ts. Rows are written by
// lib/audit.ts inside the change they record. A company admin reads only their
// company's rows; the super-admin reads every row. Rows never hold candidate
// data.
import type { AuditAction, AuditEntry } from "@shared/types/index.js";
import { AUDIT_PAGE } from "@shared/validation/platform.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import type { Actor } from "../middleware/requireAuth.js";
import { companyIdOf } from "./views.js";

/** `%`, `_` and `\` are wildcards in a LIKE pattern: search for them as typed. */
const literal = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** GET /api/audit?q= — newest first, at most AUDIT_PAGE rows. */
export async function listAudit(actor: Actor, q = ""): Promise<AuditEntry[]> {
  const needle = literal(q.trim());
  const contains = { contains: needle, mode: "insensitive" as const };
  const rows = await prisma.auditLog.findMany({
    where: {
      ...(actor.role === "superadmin" ? {} : { companyId: companyIdOf(actor) }),
      ...(needle ? { OR: [{ summary: contains }, { actorName: contains }, { action: contains }] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: AUDIT_PAGE,
  });
  return rows.map((e) => ({
    id: e.id,
    actorId: e.actorId,
    actorName: e.actorName,
    actorRole: enums.actorRole.fromDb(e.actorRole),
    companyId: e.companyId,
    action: e.action as AuditAction,
    targetType: enums.auditTargetType.fromDb(e.targetType),
    targetId: e.targetId,
    summary: e.summary,
    createdAt: e.createdAt.toISOString(),
  }));
}
