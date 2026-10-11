// The audit log as an Excel file (super-admin). Built in the browser from the
// rows the server sent; the library is loaded only when someone presses
// Export, like the exam import's.

import type { AuditExport } from "@shared/types";
import { ROLE_LABEL } from "@shared/types";
import { AUDIT_KINDS, AUDIT_PERIODS, type AuditQuery } from "@shared/validation/platform";
import { formatDateTime } from "../utils/format";

const actorLabel = (role: string) => (role === "system" ? "System" : ((ROLE_LABEL as Record<string, string>)[role] ?? role));

/** A line per applied filter, for the file's second sheet. */
function filterLines(f: AuditQuery, companyName: string | null): string[][] {
  return [
    ["Search", f.q?.trim() || "—"],
    ["Who did it", f.role ? actorLabel(f.role) : "Anyone"],
    ["Kind of action", AUDIT_KINDS.find((k) => k.id === f.kind)?.label ?? "All kinds"],
    ["Period", AUDIT_PERIODS.find((p) => p.id === f.period)?.label ?? "All time"],
    ["Company", f.companyId ? (companyName ?? f.companyId) : "All companies"],
  ];
}

/** Writes and downloads the file; returns its name. */
export async function downloadAuditXlsx(data: AuditExport, filters: AuditQuery, companyName: string | null): Promise<string> {
  const XLSX = await import("xlsx");
  const header = ["When", "Who", "Role", "Company", "Action", "What happened"];
  const body = data.rows.map((r) => [formatDateTime(r.createdAt), r.actorName, actorLabel(r.actorRole), r.companyName ?? "—", r.action, r.summary]);
  const log = XLSX.utils.aoa_to_sheet([header, ...body]);
  log["!cols"] = [{ wch: 20 }, { wch: 24 }, { wch: 14 }, { wch: 26 }, { wch: 26 }, { wch: 90 }];
  log["!autofilter"] = { ref: `A1:F${Math.max(1, body.length + 1)}` };

  const about = XLSX.utils.aoa_to_sheet([
    ["HireLens audit log"],
    ["Exported", formatDateTime(new Date().toISOString())],
    ["Rows", String(data.rows.length)],
    ...(data.truncated ? [["Note", "More rows matched than an export holds. These are the newest; narrow the filters to see the rest."]] : []),
    [],
    ["Filters applied"],
    ...filterLines(filters, companyName),
  ]);
  about["!cols"] = [{ wch: 18 }, { wch: 70 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, log, "Audit log");
  XLSX.utils.book_append_sheet(wb, about, "Filters");
  const name = `hirelens-audit-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, name);
  return name;
}
