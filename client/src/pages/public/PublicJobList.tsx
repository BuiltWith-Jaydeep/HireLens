// Public Job Listings — 🌐 Public (pages-and-dataflow.md §2).
//
// States: loading skeleton grid · empty (no jobs at all) · empty (no search
// match, with a "did you mean" recovery) · error with retry. The search/filter
// row and the grid degrade independently (Rule 1).

import { useMemo, useState } from "react";
import { useJobLocations, useJobs } from "../../hooks/useJobs";
import { JobCard } from "../../components/shared/JobCard";
import {
  Card,
  EmptyState,
  NoResultsState,
  PageHeader,
  SkeletonGrid,
  StateWrapper,
} from "../../components/ui";
import { BriefcaseIcon, SearchIcon } from "../../components/ui/icons";
import { didYouMean } from "../../lib/utils/format";
import type { JobType } from "@shared/types";
import { JOB_TYPE_LABEL } from "@shared/types";

const TYPE_OPTIONS: { value: JobType | "all"; label: string }[] = [
  { value: "all", label: "All types" },
  ...(Object.keys(JOB_TYPE_LABEL) as JobType[]).map((t) => ({
    value: t,
    label: JOB_TYPE_LABEL[t],
  })),
];

export default function PublicJobList() {
  const [search, setSearch] = useState("");
  const [location, setLocation] = useState("");
  const [type, setType] = useState<JobType | "all">("all");

  const filters = useMemo(
    () => ({ q: search, location, type }),
    [search, location, type]
  );
  const jobsQuery = useJobs(filters);
  // The location filter has its own query, so if it fails the grid still works.
  const locationsQuery = useJobLocations();

  // Unfiltered list powers the "did you mean" corpus.
  const allJobs = useJobs({});
  const suggestion = useMemo(() => {
    if (!search.trim() || jobsQuery.data?.length) return null;
    const corpus = (allJobs.data ?? []).map(
      (j) => `${j.title} ${j.location} ${j.company}`
    );
    return didYouMean(search, corpus);
  }, [search, jobsQuery.data, allJobs.data]);

  const hasFilters =
    search.trim() !== "" || location !== "" || type !== "all";

  const clearFilters = () => {
    setSearch("");
    setLocation("");
    setType("all");
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Open roles"
        description="Browse every published job. No account needed to look around."
      />

      {/* ---- Filter row (its own section — Rule 1) ---- */}
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon
            size={17}
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, company or keyword"
            aria-label="Search jobs"
            className="hl-input pl-10"
          />
        </div>

        <select
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          aria-label="Filter by location"
          className="hl-select sm:w-48"
        >
          <option value="">All locations</option>
          {(locationsQuery.data ?? []).map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        <select
          value={type}
          onChange={(e) => setType(e.target.value as JobType | "all")}
          aria-label="Filter by job type"
          className="hl-select sm:w-40"
        >
          {TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Card>

      {/* ---- Results grid ---- */}
      <StateWrapper
        isLoading={jobsQuery.isLoading}
        isError={jobsQuery.isError}
        error={jobsQuery.error}
        data={jobsQuery.data}
        onRetry={() => jobsQuery.refetch()}
        loading={<SkeletonGrid count={6} />}
        empty={
          hasFilters ? (
            <NoResultsState
              query={search || location || JOB_TYPE_LABEL[type as JobType] || ""}
              suggestion={suggestion}
              onSuggestionClick={(s) => setSearch(s)}
              onClear={clearFilters}
            />
          ) : (
            <EmptyState
              icon={<BriefcaseIcon size={24} />}
              title="No open roles right now"
              description="Nothing is published at the moment — check back soon, or follow us for updates when new roles go live."
            />
          )
        }
      >
        {(jobs) => (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-[var(--ink-2)]">
              {jobs.length} {jobs.length === 1 ? "role" : "roles"}
              {hasFilters ? " match your filters" : " open"}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {jobs.map((job) => (
                <JobCard key={job.id} job={job} />
              ))}
            </div>
          </div>
        )}
      </StateWrapper>
    </div>
  );
}
