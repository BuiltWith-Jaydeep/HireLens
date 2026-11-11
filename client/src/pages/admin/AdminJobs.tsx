// Admin · Jobs — 🛡️ (UML: View All Jobs, Close Job, View Applicant Pipeline).
//
// Every job in the organisation, whoever owns it. Jobs whose owner asked to
// close them ("Closing — awaiting admin") are listed first; capacity shows
// how many are confirmed against the vacancies. Admins can't edit jobs or
// move candidates — they oversee, and they finalize closes.

import { usePrefetcher } from "../../lib/prefetch";
import { Select } from "../../components/ui/Select";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAllJobs } from "../../hooks/useJobs";
import { useRecruiters } from "../../hooks/useUsers";
import {
  Badge,
  Button,
  Card,
  CapacityMeter,
  DataTable,
  EmptyState,
  JobStatusBadge,
  NoResultsState,
  PageHeader,
  SkeletonTable,
  StateWrapper,
  type Column,
} from "../../components/ui";
import { BriefcaseIcon, SearchIcon } from "../../components/ui/icons";
import { timeAgo } from "../../lib/utils/format";
import type { JobOverview } from "../../lib/api";
import { JOB_STATUS_LABEL, JOB_TYPE_LABEL, type JobStatus } from "@shared/types";

const STATUS_FILTERS: (JobStatus | "all")[] = ["all", "closing", "published", "draft", "closed"];

export default function AdminJobs() {
  const navigate = useNavigate();
  const warm = usePrefetcher();
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") as JobStatus | "all" | null) ?? "all";
  const [q, setQ] = useState("");
  const [ownerId, setOwnerId] = useState<string>("all");

  const jobs = useAllJobs({ q, status, ownerId });
  const allJobs = useAllJobs();
  const recruiters = useRecruiters();

  // No number while the list is loading or failed: a "0" there would be a lie (audit CL-017).
  const count = (s: JobStatus | "all"): number | null =>
    !allJobs.data ? null : s === "all" ? allJobs.data.length : allJobs.data.filter((j) => j.status === s).length;

  const setStatus = (s: JobStatus | "all") => {
    const next = new URLSearchParams(params);
    if (s === "all") next.delete("status");
    else next.set("status", s);
    setParams(next, { replace: true });
  };

  const columns: Column<JobOverview>[] = [
    {
      key: "job",
      header: "Job",
      hideOnCard: true,
      cell: (j) => (
        <div className="min-w-0 max-w-[10rem]">
          <p className="truncate font-medium text-[var(--ink)]" title={j.title}>{j.title}</p>
          <p className="truncate text-xs text-[var(--ink-muted)]">
            {j.location} · {JOB_TYPE_LABEL[j.type]} · {j.pipeline.length} stages
          </p>
        </div>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      cell: (j) => <span className="whitespace-nowrap text-[var(--ink-2)]">{j.ownerName}</span>,
    },
    {
      key: "applicants",
      header: "Applicants",
      align: "right",
      cell: (j) => <span className="font-medium tabular-nums">{j.applicants}</span>,
    },
    {
      key: "capacity",
      header: "Capacity",
      cell: (j) => (
        <CapacityMeter confirmed={j.capacity.confirmed} vacancies={j.capacity.vacancies} compact className="w-28" />
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (j) => (
        <div className="flex flex-col items-start gap-1">
          <JobStatusBadge status={j.status} size="sm" />
          {j.status === "closing" && j.closeRequestedAt && (
            <span className="text-micro text-[var(--ink-muted)]">requested {timeAgo(j.closeRequestedAt)}</span>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (j) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Button className="whitespace-nowrap"
            size="sm"
            variant={j.status === "closing" ? "primary" : "secondary"}
            onClick={() => navigate(`/admin/jobs/${j.id}`)}
            {...warm(`/admin/jobs/${j.id}`)}
          >
            {j.status === "closing" ? "Review & close" : "View"}
          </Button>
        </div>
      ),
    },
  ];

  const filtered = q.trim() !== "" || ownerId !== "all" || status !== "all";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Jobs"
        description="Every job in your company. Review close requests and open any pipeline."
      />

      <Card className="flex flex-col gap-3">
        <div className="hl-scroll -mx-1 flex gap-1 overflow-x-auto px-1" role="tablist" aria-label="Filter by status">
          {STATUS_FILTERS.map((s) => {
            const active = s === status;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatus(s)}
                className={
                  "hl-press inline-flex shrink-0 items-center gap-2 r-sm px-3 py-2 text-xs font-semibold " +
                  (active ? "text-ink-invert elev-1" : "bg-wash-2 text-[var(--ink-2)] hover:bg-surface-solid/80")
                }
                style={active ? { background: "var(--role)" } : undefined}
              >
                {s === "all" ? "All" : s === "closing" ? "Awaiting close" : JOB_STATUS_LABEL[s]}
                {count(s) !== null && (
                  <span className={"rounded-full px-1 text-micro tabular-nums " + (active ? "bg-surface-solid/25" : "bg-shade-1")}>
                    {count(s)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <SearchIcon
              size={16}
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
            />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by title, location or owner"
              aria-label="Search jobs"
              className="hl-input pl-10"
            />
          </div>
          <Select
            className="hl-select sm:w-56"
            value={ownerId}
            onChange={(e) => setOwnerId(e.target.value)}
            aria-label="Filter by owner"
          >
            <option value="all">All recruiters</option>
            {recruiters.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <StateWrapper
        isLoading={jobs.isLoading}
        isError={jobs.isError}
        error={jobs.error}
        data={jobs.data}
        onRetry={() => jobs.refetch()}
        loading={<SkeletonTable rows={6} />}
        empty={
          filtered ? (
            <NoResultsState
              query={q || (status !== "all" ? JOB_STATUS_LABEL[status] : "this filter")}
              onClear={() => {
                setQ("");
                setOwnerId("all");
                setStatus("all");
              }}
            />
          ) : (
            <EmptyState
              icon={<BriefcaseIcon size={24} />}
              title="No jobs yet"
              description="Jobs your recruiters post will appear here."
            />
          )
        }
      >
        {(rows) => (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(j) => j.id}
            onRowClick={(j) => navigate(`/admin/jobs/${j.id}`)}
            caption="All jobs in the organisation"
            cardTitle={(j) => (
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate">{j.title}</p>
                  <p className="truncate text-xs font-normal text-[var(--ink-muted)]">
                    {j.location} · {j.pipeline.length} stages
                  </p>
                </div>
                {j.capacity.exceeded && <Badge color="var(--danger)" size="sm">Over capacity</Badge>}
              </div>
            )}
          />
        )}
      </StateWrapper>
    </div>
  );
}
