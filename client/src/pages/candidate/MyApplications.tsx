// My Applications — 🧑 (pages-and-dataflow.md §8).
//
// Filter/sort + a responsive table. NEVER shows scores or recruiter notes —
// the candidate side simply never fetches evaluations.

import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMyApplications } from "../../hooks/useApplications";
import { useSessionStore } from "../../stores/sessionStore";
import {
  Card,
  DataTable,
  EmptyState,
  NoResultsState,
  PageHeader,
  SkeletonRows,
  StageBadge,
  StateWrapper,
  type Column,
} from "../../components/ui";
import { FileTextIcon } from "../../components/ui/icons";
import { formatDate, timeAgo } from "../../lib/utils/format";
import type { Application, Stage } from "../../types";
import { STAGE_LABEL, STAGE_ORDER } from "../../types";

type SortKey = "recent" | "oldest" | "stage";

export default function MyApplications() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const apps = useMyApplications(user?.id);

  const [stageFilter, setStageFilter] = useState<Stage | "all">("all");
  const [sort, setSort] = useState<SortKey>("recent");

  const filtered = useMemo(() => {
    let rows = [...(apps.data ?? [])];
    if (stageFilter !== "all") rows = rows.filter((a) => a.stage === stageFilter);

    rows.sort((a, b) => {
      if (sort === "stage") {
        return STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage);
      }
      const diff = +new Date(b.createdAt) - +new Date(a.createdAt);
      return sort === "recent" ? diff : -diff;
    });
    return rows;
  }, [apps.data, stageFilter, sort]);

  const columns: Column<Application>[] = [
    {
      key: "job",
      header: "Role",
      hideOnCard: true,
      cell: (a) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-[var(--ink)]">{a.jobTitle}</p>
          <p className="truncate text-xs text-[var(--ink-muted)]">{a.company}</p>
        </div>
      ),
    },
    {
      key: "applied",
      header: "Applied",
      cell: (a) => (
        <span className="whitespace-nowrap text-[var(--ink-2)]">
          {formatDate(a.createdAt)}
        </span>
      ),
    },
    {
      key: "updated",
      header: "Last update",
      cell: (a) => (
        <span className="whitespace-nowrap text-[var(--ink-2)]">
          {timeAgo(a.updatedAt)}
        </span>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      align: "right",
      cell: (a) => <StageBadge stage={a.stage} />,
    },
  ];

  const hasFilter = stageFilter !== "all";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="My applications"
        description="Track where every application stands."
      />

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="flex flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <span className="text-sm font-medium text-[var(--ink)] sm:shrink-0">
            Stage
          </span>
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as Stage | "all")}
            className="hl-select sm:max-w-xs"
          >
            <option value="all">All stages</option>
            {STAGE_ORDER.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABEL[s]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <span className="text-sm font-medium text-[var(--ink)] sm:shrink-0">
            Sort by
          </span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="hl-select sm:max-w-xs"
          >
            <option value="recent">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="stage">Pipeline stage</option>
          </select>
        </label>
      </Card>

      <StateWrapper
        isLoading={apps.isLoading}
        isError={apps.isError}
        error={apps.error}
        data={filtered}
        onRetry={() => apps.refetch()}
        loading={<SkeletonRows count={5} />}
        empty={
          hasFilter ? (
            <NoResultsState
              query={STAGE_LABEL[stageFilter as Stage]}
              onClear={() => setStageFilter("all")}
            />
          ) : (
            <EmptyState
              icon={<FileTextIcon size={24} />}
              title="No applications yet"
              description="Once you apply to a role it'll appear here with its current stage."
              action={{ label: "Browse open roles", onClick: () => navigate("/jobs") }}
            />
          )
        }
      >
        {(rows) => (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(a) => a.id}
            onRowClick={(a) => navigate(`/app/applications/${a.id}`)}
            caption="Your job applications"
            cardTitle={(a) => (
              <div>
                <p className="truncate">{a.jobTitle}</p>
                <p className="truncate text-xs font-normal text-[var(--ink-muted)]">
                  {a.company}
                </p>
              </div>
            )}
          />
        )}
      </StateWrapper>
    </div>
  );
}
