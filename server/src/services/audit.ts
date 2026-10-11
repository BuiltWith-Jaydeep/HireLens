// Audit log reads (S16), ported from the mock's audit.ts. Rows are written by
// lib/audit.ts inside the change they record. A company admin reads only their
// company's rows; the super-admin reads every row. Rows never hold candidate
// data.
import type { AuditAction, AuditEntry, AuditExport, AuditExportRow } from "@shared/types/index.js";
import { AUDIT_EXPORT_MAX, AUDIT_KINDS, AUDIT_PAGE, AUDIT_PERIODS, type AuditQuery } from "@shared/validation/platform.js";
import type { Prisma } from "../generated/prisma/client.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import type { Actor } from "../middleware/requireAuth.js";
import { companyIdOf } from "./views.js";

/** `%`, `_` and `\` are wildcards in a LIKE pattern: search for them as typed. */
const literal = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** The rows an actor may see, narrowed by the typed filters. A company admin's
 *  company always applies (the `companyId` filter is the super-admin's). */
function whereOf(actor: Actor, query: AuditQuery): Prisma.AuditLogWhereInput {
  const needle = literal((query.q ?? "").trim());
  const contains = { contains: needle, mode: "insensitive" as const };
  const kind = AUDIT_KINDS.find((k) => k.id === query.kind);
  const period = AUDIT_PERIODS.find((p) => p.id === query.period);
  const and: Prisma.AuditLogWhereInput[] = [];
  if (needle) and.push({ OR: [{ summary: contains }, { actorName: contains }, { action: contains }] });
  if (kind) and.push({ OR: kind.prefixes.map((p) => ({ action: { startsWith: p } })) });
  return {
    ...(actor.role === "superadmin" ? (query.companyId ? { companyId: query.companyId } : {}) : { companyId: companyIdOf(actor) }),
    ...(query.role ? { actorRole: enums.actorRole.toDb(query.role) } : {}),
    ...(period ? { createdAt: { gte: new Date(Date.now() - period.hours * 3_600_000) } } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

const ORDER = [{ createdAt: "desc" as const }, { id: "desc" as const }];

type Row = Prisma.AuditLogGetPayload<Record<string, never>>;
const entryOf = (e: Row): AuditEntry => ({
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
});

/** GET /api/audit — newest first, at most AUDIT_PAGE rows. */
export async function listAudit(actor: Actor, query: AuditQuery = {}): Promise<AuditEntry[]> {
  const rows = await prisma.auditLog.findMany({ where: whereOf(actor, query), orderBy: ORDER, take: AUDIT_PAGE });
  return rows.map(entryOf);
}

/** GET /api/super/audit/export — every matching row (up to AUDIT_EXPORT_MAX),
 *  with its company's name, and one audit row saying who took the log out. */
export async function exportAudit(actor: Actor, query: AuditQuery = {}): Promise<AuditExport> {
  return prisma.$transaction(async (tx) => {
    const found = await tx.auditLog.findMany({
      where: whereOf(actor, query),
      orderBy: ORDER,
      take: AUDIT_EXPORT_MAX + 1,
      include: { company: { select: { name: true } } },
    });
    const truncated = found.length > AUDIT_EXPORT_MAX;
    const rows: AuditExportRow[] = found.slice(0, AUDIT_EXPORT_MAX).map((e) => ({ ...entryOf(e), companyName: e.company?.name ?? null }));
    // The export row is written after the read, so it is not in its own file.
    await audit(tx, actor.user, {
      companyId: null,
      action: "audit.exported",
      targetType: "setting",
      targetId: "audit-log",
      summary: `Exported the audit log to Excel (${rows.length} row${rows.length === 1 ? "" : "s"}${truncated ? ", the newest of more" : ""}).`,
    });
    return { rows, truncated };
  });
}
