// Super-admin companies — 👑 (/super/companies). Every approved (or
// pending / disabled) company with counts — never its candidates. Disable a
// company (reason required, emailed to its admin): its jobs leave the board
// and its team is logged out. Enable brings it back.

import { useMemo, useState } from "react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  NoResultsState,
  PageHeader,
  SkeletonGrid,
  StateWrapper,
  humanizeError,
} from "../../components/ui";
import { BuildingIcon, SearchIcon } from "../../components/ui/icons";
import { RejectRequestModal } from "../../features/access/RejectRequestModal";
import { useCompanies, useSetCompanyStatus } from "../../hooks/usePlatform";
import type { CompanyListItem } from "../../lib/api";
import { toast } from "../../stores/uiStore";
import { COMPANY_SIZE_LABEL, COMPANY_STATUS_COLOR, COMPANY_STATUS_LABEL, type CompanyStatus } from "@shared/types";

export default function SuperCompanies() {
  const companies = useCompanies();
  const setStatus = useSetCompanyStatus();
  const [q, setQ] = useState("");
  const [status, setStatusFilter] = useState<CompanyStatus | "all">("all");
  const [disabling, setDisabling] = useState<CompanyListItem | null>(null);
  const [enabling, setEnabling] = useState<CompanyListItem | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (companies.data ?? [])
      .filter((c) => (status === "all" ? true : c.status === status))
      .filter((c) => (needle ? `${c.name} ${c.website} ${c.industryName} ${c.adminName}`.toLowerCase().includes(needle) : true));
  }, [companies.data, q, status]);

  const enable = async () => {
    if (!enabling) return;
    try {
      await setStatus.mutateAsync({ companyId: enabling.id, status: "active" });
      toast.success("Company enabled", `${enabling.name} is active again.`);
      setEnabling(null);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Companies" description="Every company on HireLens. You manage companies — each company manages its own people and hiring." />
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, website, industry or admin"
            aria-label="Search companies"
            className="hl-input pl-10"
          />
        </div>
        <select value={status} onChange={(e) => setStatusFilter(e.target.value as CompanyStatus | "all")} aria-label="Filter by status" className="hl-select sm:w-44">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending review</option>
          <option value="disabled">Disabled</option>
        </select>
      </Card>

      <StateWrapper
        isLoading={companies.isLoading}
        isError={companies.isError}
        error={companies.error}
        data={rows}
        onRetry={() => companies.refetch()}
        loading={<SkeletonGrid count={3} />}
        empty={
          q || status !== "all" ? (
            <NoResultsState
              query={q || COMPANY_STATUS_LABEL[status as CompanyStatus]}
              onClear={() => {
                setQ("");
                setStatusFilter("all");
              }}
            />
          ) : (
            <EmptyState icon={<BuildingIcon size={24} />} title="No companies yet" description="Companies appear here once their admin registers them." />
          )
        }
      >
        {(list) => (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((c) => (
              <Card key={c.id} className="flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  {c.logoUrl ? (
                    <img src={c.logoUrl} alt="" className="h-10 w-10 rounded-xl object-cover" />
                  ) : (
                    <Avatar name={c.name} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[var(--ink)]">{c.name}</p>
                    <a href={c.website} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-[var(--role)] hover:underline">
                      {c.website.replace(/^https?:\/\//, "")}
                    </a>
                  </div>
                  <Badge size="sm" color={COMPANY_STATUS_COLOR[c.status]}>
                    {COMPANY_STATUS_LABEL[c.status]}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--ink-2)]">
                  {c.industryName} · {COMPANY_SIZE_LABEL[c.size]} · {c.hqCity}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  Admin: {c.adminName} · {c.recruiters} recruiter{c.recruiters === 1 ? "" : "s"} · {c.jobs.published} open of {c.jobs.total} job{c.jobs.total === 1 ? "" : "s"}
                </p>
                <div className="flex justify-end">
                  {c.status === "active" && (
                    <Button size="sm" variant="ghost" onClick={() => setDisabling(c)}>
                      Disable company
                    </Button>
                  )}
                  {c.status === "disabled" && (
                    <Button size="sm" variant="secondary" onClick={() => setEnabling(c)}>
                      Enable company
                    </Button>
                  )}
                  {c.status === "pending" && <span className="text-xs text-[var(--ink-muted)]">Review it under Requests</span>}
                </div>
              </Card>
            ))}
          </div>
        )}
      </StateWrapper>

      {disabling && (
        <RejectRequestModal
          name={disabling.name}
          title={`Disable ${disabling.name}?`}
          description="Its jobs leave the job board, nobody can apply, and its admin and recruiters are logged out and can't log in. Candidates keep their application records. The admin is emailed your reason."
          confirmLabel="Disable company"
          onClose={() => setDisabling(null)}
          onReject={async (reason) => {
            await setStatus.mutateAsync({ companyId: disabling.id, status: "disabled", reason });
            toast.success("Company disabled", `${disabling.name}'s admin was emailed your reason.`);
            setDisabling(null);
          }}
        />
      )}
      <ConfirmModal
        open={Boolean(enabling)}
        onClose={() => setEnabling(null)}
        onConfirm={enable}
        loading={setStatus.isPending}
        title={`Enable ${enabling?.name ?? ""}?`}
        description="Its team can log in again and its published jobs return to the job board."
        confirmLabel="Enable company"
      />
    </div>
  );
}
