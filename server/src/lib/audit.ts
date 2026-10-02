// The audit log (S16): append-only, written in the same transaction as the
// change it records. Rows never hold candidate data.
import type { AuditAction, AuditEntry } from "@shared/types/index.js";
import type { User } from "../generated/prisma/client.js";
import type { Db } from "./accounts.js";
import { enums } from "./enums.js";
import { newId } from "./ids.js";

export interface AuditInput {
  companyId: string | null;
  action: AuditAction;
  targetType: AuditEntry["targetType"];
  targetId: string;
  summary: string;
}

/** `actor` null = the system (nobody is signed in, or a scheduled job). */
export async function audit(db: Db, actor: Pick<User, "id" | "name" | "role"> | null, entry: AuditInput): Promise<void> {
  await db.auditLog.create({
    data: {
      id: newId("auditLog"),
      actorId: actor?.id ?? null,
      actorName: actor?.name ?? "HireLens",
      actorRole: enums.actorRole.toDb(actor ? enums.role.fromDb(actor.role) : "system"),
      companyId: entry.companyId,
      action: entry.action,
      targetType: enums.auditTargetType.toDb(entry.targetType),
      targetId: entry.targetId,
      summary: entry.summary,
    },
  });
}
