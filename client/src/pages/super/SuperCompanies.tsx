// Super-admin companies — 👑 (/super/companies). Every approved (or
// pending / disabled) company with counts — never its candidates. Disable a
// company (reason required, emailed to its admin): its jobs leave the board
// and its team is logged out. Enable brings it back.

import { Select } from "../../components/ui/Select";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
} from "../../components/ui";
import { BuildingIcon, SearchIcon } from "../../components/ui/icons";
import { RejectRequestModal } from "../../features/access/RejectRequestModal";
import { useCompanies, useSetCompanyStatus } from "../../hooks/usePlatform";
import type { CompanyListItem } from "../../lib/api";
import { useUndoable } from "../../hooks/useUndoable";
import { COMPANY_SIZE_LABEL, COMPANY_STATUS_COLOR, COMPANY_STATUS_LABEL, type CompanyStatus } from "@shared/types";

export default function SuperCompanies() {
  const companies = useCompanies();
  const setStatus = useSetCompanyStatus();
  const [q, setQ] = useState("");
  // The filter lives in the URL, so a KPI tile (and Back) can land on it.
  const [params, setParams] = useSearchParams();
  const raw = params.get("status");
  const status: CompanyStatus | "all" = raw === "active" || raw === "pending" || raw === "disabled" ? raw : "all";
  const setStatusFilter = (next: CompanyStatus | "all") =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (next === "all") n.delete("status");
        else n.set("status", next);
        return n;
      },
      { replace: true }
    );
  const [disabling, setDisabling] = useState<CompanyListItem | null>(null);
  const [enabling, setEnabling] = useState<CompanyListItem | null>(null);
  // Disable / enable is shown at once and saved after a 5 s Undo window (the
  // "company disabled" email goes out only when it is saved).
  const undo = useUndoable<CompanyStatus>();

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (companies.data ?? [])
      .filter((c) => (status === "all" ? true : c.status === status))
      .filter((c) => (needle ? `${c.name} ${c.website} ${c.industryName} ${c.adminName}`.toLowerCase().includes(needle) : true));
  }, [companies.data, q, status]);

  const enable = () => {
    const c = enabling;
    setEnabling(null);
    if (!c) return;
    undo.schedule(c.id, {
      value: "active",
      title: `${c.name} is enabled`,
      description: "Its team can log in again — saved in 5 seconds.",
      commit: () => setStatus.mutateAsync({ companyId: c.id, status: "active" }),
    });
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
        <Select value={status} onChange={(e) => setStatusFilter(e.target.value as CompanyStatus | "all")} aria-label="Filter by status" className="hl-select sm:w-44">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending review</option>
          <option value="disabled">Disabled</option>
        </Select>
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
            {list.map((row) => {
              const c = { ...row, status: undo.valueOf(row.id) ?? row.status };
              return (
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
                    <Button size="sm" variant="ghost" onClick={() => setDisabling(row)}>
                      Disable company
                    </Button>
                  )}
                  {c.status === "disabled" && (
                    <Button size="sm" variant="secondary" onClick={() => setEnabling(row)}>
                      Enable company
                    </Button>
                  )}
                  {c.status === "pending" && <span className="text-xs text-[var(--ink-muted)]">Review it under Requests</span>}
                </div>
              </Card>
              );
            })}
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
            const c = disabling;
            setDisabling(null);
            undo.schedule(c.id, {
              value: "disabled",
              title: `${c.name} is disabled`,
              description: "Its admin is emailed your reason when this is saved, in 5 seconds.",
              commit: () => setStatus.mutateAsync({ companyId: c.id, status: "disabled", reason }),
            });
          }}
        />
      )}
      <ConfirmModal
        open={Boolean(enabling)}
        onClose={() => setEnabling(null)}
        onConfirm={enable}
        title={`Enable ${enabling?.name ?? ""}?`}
        description="Its team can log in again and its published jobs return to the job board."
        confirmLabel="Enable company"
      />
    </div>
  );
}
