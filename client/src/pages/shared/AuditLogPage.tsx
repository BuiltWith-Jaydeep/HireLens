// Audit log — 🛡️ Company admin (/admin/audit) and 👑 super-admin
// (/super/audit). Who did what, to what, and when (S16). The adapter scopes
// it: an admin sees only their company's rows; the super-admin sees all.
// Rows never contain candidate data.

import { useState } from "react";
import { Badge, Card, EmptyState, PageHeader, SkeletonRows, StateWrapper } from "../../components/ui";
import { AuditIcon, SearchIcon } from "../../components/ui/icons";
import { useAuditLog } from "../../hooks/usePlatform";
import { formatDateTime, timeAgo } from "../../lib/utils/format";
import { useSessionStore } from "../../stores/sessionStore";
import { ROLE_LABEL, type AuditEntry } from "@shared/types";

const ROLE_TONE: Record<AuditEntry["actorRole"], string> = {
  candidate: "var(--role-candidate)",
  recruiter: "var(--role-recruiter)",
  admin: "var(--role-admin)",
  superadmin: "var(--role-superadmin)",
  system: "var(--ink-muted)",
};

export default function AuditLogPage() {
  const role = useSessionStore((s) => s.user?.role);
  const [q, setQ] = useState("");
  const log = useAuditLog(q);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Audit log"
        description={
          role === "superadmin"
            ? "Every important action on HireLens — company reviews, approvals, account changes."
            : "Every important action in your company — approvals, new recruiters, disabled accounts, profile changes."
        }
      />
      <Card>
        <div className="relative">
          <SearchIcon size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by person, action or detail"
            aria-label="Search the audit log"
            className="hl-input pl-10"
          />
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
            title={q ? `Nothing matches "${q}"` : "No actions recorded yet"}
            description={q ? "Try a name, an email or a word like approved." : "Approvals, new accounts and changes will be listed here."}
            action={q ? { label: "Clear search", onClick: () => setQ("") } : undefined}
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
