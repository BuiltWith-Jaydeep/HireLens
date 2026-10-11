// Audit log — 🛡️ Company admin (/admin/audit) and 👑 super-admin
// (/super/audit). Who did what, to what, and when (S16). The adapter scopes
// it: an admin sees only their company's rows; the super-admin sees all.
// Rows never contain candidate data. The super-admin can also take the rows
// that match the filters out as an Excel file.

import { useState } from "react";
import { Badge, Button, Card, EmptyState, PageHeader, Select, SkeletonRows, StateWrapper, humanizeError } from "../../components/ui";
import { AuditIcon, DownloadIcon, SearchIcon } from "../../components/ui/icons";
import { useAuditLog, useCompanies } from "../../hooks/usePlatform";
import { exportAuditLog } from "../../lib/api";
import { downloadAuditXlsx } from "../../lib/export/auditXlsx";
import { formatDateTime, timeAgo } from "../../lib/utils/format";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import { ROLE_LABEL, type AuditEntry } from "@shared/types";
import { AUDIT_EXPORT_MAX, AUDIT_KINDS, AUDIT_PAGE, AUDIT_PERIODS, type AuditQuery } from "@shared/validation/platform";

const ROLE_TONE: Record<AuditEntry["actorRole"], string> = {
  candidate: "var(--role-candidate)",
  recruiter: "var(--role-recruiter)",
  admin: "var(--role-admin)",
  superadmin: "var(--role-superadmin)",
  system: "var(--ink-muted)",
};

/** Kinds that only exist on the platform side — not offered to a company admin. */
const PLATFORM_ONLY = new Set(["platform", "signins"]);

const WHO_LABEL: Record<AuditEntry["actorRole"], string> = {
  candidate: "Candidates",
  recruiter: "Recruiters",
  admin: "Company admins",
  superadmin: "Super-admin",
  system: "System (automatic)",
};

export default function AuditLogPage() {
  const role = useSessionStore((s) => s.user?.role);
  const isSuper = role === "superadmin";
  const [filters, setFilters] = useState<AuditQuery>({});
  const [exporting, setExporting] = useState(false);
  const log = useAuditLog(filters);

  const set = (patch: Partial<AuditQuery>) => setFilters((f) => ({ ...f, ...patch }));
  const filtered = Object.values(filters).some((v) => v !== undefined && v !== "");
  const q = filters.q ?? "";

  const onExport = async (companyName: string | null) => {
    if (exporting) return;
    setExporting(true);
    try {
      const data = await exportAuditLog(filters);
      if (data.rows.length === 0) {
        toast.info("Nothing to export", "No row matches these filters. Widen them and try again.");
        return;
      }
      const name = await downloadAuditXlsx(data, filters, companyName);
      toast.success(
        "Excel file ready",
        `${name} — ${data.rows.length.toLocaleString("en-IN")} row${data.rows.length === 1 ? "" : "s"}${data.truncated ? ` (the newest ${AUDIT_EXPORT_MAX.toLocaleString("en-IN")}; narrow the filters for the rest)` : ""}.`
      );
      // The export is itself a row in the log.
      void log.refetch();
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Audit log"
        description={
          isSuper
            ? "Every important action on HireLens — company reviews, approvals, account changes."
            : "Every important action in your company — approvals, new recruiters, disabled accounts, profile changes."
        }
      />
      <Card className="flex flex-col gap-4">
        <div className="relative">
          <SearchIcon size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="search"
            value={q}
            onChange={(e) => set({ q: e.target.value })}
            maxLength={100}
            placeholder="Search by person, action or detail"
            aria-label="Search the audit log"
            className="hl-input pl-10"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <FilterSelect label="Who did it">
            <Select aria-label="Who did it" value={filters.role ?? ""} onChange={(e) => set({ role: (e.target.value || undefined) as AuditQuery["role"] })}>
              <option value="">Anyone</option>
              {(Object.keys(WHO_LABEL) as AuditEntry["actorRole"][]).map((r) => (
                <option key={r} value={r}>
                  {WHO_LABEL[r]}
                </option>
              ))}
            </Select>
          </FilterSelect>
          <FilterSelect label="Kind of action">
            <Select aria-label="Kind of action" value={filters.kind ?? ""} onChange={(e) => set({ kind: (e.target.value || undefined) as AuditQuery["kind"] })}>
              <option value="">All kinds</option>
              {AUDIT_KINDS.filter((k) => isSuper || !PLATFORM_ONLY.has(k.id)).map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </Select>
          </FilterSelect>
          <FilterSelect label="When">
            <Select aria-label="When" value={filters.period ?? ""} onChange={(e) => set({ period: (e.target.value || undefined) as AuditQuery["period"] })}>
              <option value="">All time</option>
              {AUDIT_PERIODS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </FilterSelect>
          {isSuper && <CompanyFilter value={filters.companyId ?? ""} onChange={(companyId) => set({ companyId: companyId || undefined })} />}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--ink-muted)]">
            {isSuper
              ? `The list shows the newest ${AUDIT_PAGE}. Export holds every matching row, up to ${AUDIT_EXPORT_MAX.toLocaleString("en-IN")}.`
              : `The list shows the newest ${AUDIT_PAGE} matching rows.`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {filtered && (
              <Button variant="ghost" size="sm" onClick={() => setFilters({})}>
                Clear filters
              </Button>
            )}
            {isSuper && <ExportButton filters={filters} exporting={exporting} onExport={onExport} />}
          </div>
        </div>
      </Card>
      <StateWrapper
        isLoading={log.isLoading}
        isError={log.isError}
        error={log.error}
        data={log.data}
        onRetry={() => log.refetch()}
        loading={<SkeletonRows count={6} />}
        empty={
          <EmptyState
            icon={<AuditIcon size={24} />}
            title={q ? `Nothing matches "${q}"` : filtered ? "Nothing matches these filters" : "No actions recorded yet"}
            description={filtered ? "Try a name, an email or a word like approved — or widen the filters." : "Approvals, new accounts and changes will be listed here."}
            action={filtered ? { label: "Clear filters", onClick: () => setFilters({}) } : undefined}
          />
        }
      >
        {(rows) => (
          <Card className="p-0">
            <ol className="divide-y divide-[var(--glass-border-soft)]">
              {rows.map((e) => (
                <li key={e.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
                  <time dateTime={e.createdAt} title={formatDateTime(e.createdAt)} className="w-28 shrink-0 text-xs text-[var(--ink-muted)]">
                    {timeAgo(e.createdAt)}
                  </time>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-[var(--ink)]">{e.summary}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                      <span>{e.actorName}</span>
                      <Badge size="sm" color={ROLE_TONE[e.actorRole]}>
                        {e.actorRole === "system" ? "System" : ROLE_LABEL[e.actorRole]}
                      </Badge>
                      <code className="text-[11px]">{e.action}</code>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </StateWrapper>
    </div>
  );
}

function FilterSelect({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-xs font-medium text-[var(--ink-2)]">{label}</span>
      {children}
    </div>
  );
}

/** Mounted only for the super-admin: the companies list is theirs to read. */
function CompanyFilter({ value, onChange }: { value: string; onChange: (companyId: string) => void }) {
  const companies = useCompanies();
  return (
    <FilterSelect label="Company">
      <Select aria-label="Company" value={value} onChange={(e) => onChange(e.target.value)} disabled={companies.isLoading}>
        <option value="">All companies</option>
        {(companies.data ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
    </FilterSelect>
  );
}

function ExportButton({ filters, exporting, onExport }: { filters: AuditQuery; exporting: boolean; onExport: (companyName: string | null) => void }) {
  const companies = useCompanies();
  const companyName = filters.companyId ? (companies.data?.find((c) => c.id === filters.companyId)?.name ?? null) : null;
  return (
    <Button size="sm" leftIcon={<DownloadIcon size={15} />} loading={exporting} onClick={() => onExport(companyName)}>
      Export to Excel
    </Button>
  );
}
