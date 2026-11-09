// Public Job Listings — 🌐 Public (pages-and-dataflow.md §2).
//
// States: loading skeleton grid · empty (no jobs at all) · empty (no search
// match, with a "did you mean" recovery) · error with retry. The search/filter
// row and the grid degrade independently (Rule 1).
//
// The board is paged on the server (phases.md B10): 24 jobs a page, numbered
// pages, the page number in the URL (`/jobs?page=2`) so a page can be shared
// and Back works. Search and filters run on the server over every job.
//
// SEARCH BY MEANING (phases.md B13b): typing searches by words, as before.
// A signed-in person who presses Enter also gets the roles that MEAN the same
// ("payments" finds a "Razorpay integration" role) — listed after the word
// matches, never instead of them. A guest keeps the word search (no AI for a
// guest), and when the AI can't be asked the board simply answers by words.

import { Select } from "../../components/ui/Select";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useJobLocations, useJobs } from "../../hooks/useJobs";
import { useSessionStore } from "../../stores/sessionStore";
import { SMART_Q_MIN } from "../../lib/api";
import { JobCard } from "../../components/shared/JobCard";
import {
  Card,
  EmptyState,
  NoResultsState,
  PageHeader,
  Pagination,
  SkeletonGrid,
  StateWrapper,
} from "../../components/ui";
import { BriefcaseIcon, SearchIcon, SparklesIcon } from "../../components/ui/icons";
import type { JobType } from "@shared/types";
import { JOB_TYPE_LABEL } from "@shared/types";

import { usePageMeta } from "../../hooks/usePageMeta";
const TYPE_OPTIONS: { value: JobType | "all"; label: string }[] = [
  { value: "all", label: "All types" },
  ...(Object.keys(JOB_TYPE_LABEL) as JobType[]).map((t) => ({
    value: t,
    label: JOB_TYPE_LABEL[t],
  })),
];

/** The search runs on the server now: wait for a pause in the typing. */
const SEARCH_DELAY_MS = 300;

export default function PublicJobList() {
  usePageMeta("Open roles — HireLens", "Browse open jobs from companies hiring on HireLens. Search by role, skill or place, and apply with the resume on your profile.");
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get("page")) || 1);

  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [type, setType] = useState<JobType | "all">("all");
  // Meaning search is asked for with Enter, by a signed-in person only.
  const signedIn = useSessionStore((s) => Boolean(s.user));
  const [smart, setSmart] = useState(false);
  const canAskSmart = signedIn && search.trim().length >= SMART_Q_MIN;

  const goToPage = (next: number) => {
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        if (next <= 1) out.delete("page");
        else out.set("page", String(next));
        return out;
      },
      { replace: false }
    );
  };

  useEffect(() => {
    if (search === query) return;
    const timer = setTimeout(() => {
      setQuery(search);
      // A new search starts at its first page.
      goToPage(1);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, query]);

  const filters = useMemo(
    () => ({ q: query, location, type, page, smart: smart && signedIn }),
    [query, location, type, page, smart, signedIn]
  );
  const jobsQuery = useJobs(filters);
  // The location filter has its own query, so if it fails the grid still works.
  const locationsQuery = useJobLocations();

  const hasFilters = query.trim() !== "" || location !== "" || type !== "all";

  const clearFilters = () => {
    setSmart(false);
    setSearch("");
    setQuery("");
    setLocation("");
    setType("all");
    goToPage(1);
  };

  const data = jobsQuery.data;
  const pageCount = data ? Math.ceil(data.total / data.pageSize) : 0;

  // A page past the end (an old link, or jobs that closed): go to the last one.
  useEffect(() => {
    if (data && data.total > 0 && page > pageCount) goToPage(pageCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, page, pageCount]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Open roles"
        description="No account needed to look around."
      />

      {/* ---- Filter row (its own section — Rule 1) ---- */}
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <form noValidate
          role="search"
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canAskSmart) return;
            setQuery(search);
            setSmart(true);
            goToPage(1);
          }}
        >
          <SearchIcon
            size={16}
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              // Typing again is a word search; Enter asks for the meaning.
              setSmart(false);
            }}
            placeholder="Search by title, company or keyword"
            aria-label="Search jobs"
            className="hl-input pl-10"
          />
        </form>

        <Select
          value={location}
          onChange={(e) => {
            setLocation(e.target.value);
            goToPage(1);
          }}
          aria-label="Filter by location"
          className="hl-select sm:w-48"
        >
          <option value="">All locations</option>
          {(locationsQuery.data ?? []).map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </Select>

        <Select
          value={type}
          onChange={(e) => {
            setType(e.target.value as JobType | "all");
            goToPage(1);
          }}
          aria-label="Filter by job type"
          className="hl-select sm:w-40"
        >
          {TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Card>

      {/* A quiet line, only for someone who can use it (design: no new control). */}
      {signedIn && query.trim().length >= SMART_Q_MIN && (
        <p className="-mt-3 inline-flex items-center gap-2 text-xs text-[var(--ink-muted)]" role="status">
          <SparklesIcon size={16} aria-hidden />
          {data?.smart === "used" && (data.related?.length ?? 0) > 0
            ? "Also showing roles that match what you meant."
            : data?.smart === "used"
              ? "Nothing else matches what you meant — these are the word matches."
              : smart
                ? "Searching by meaning…"
                : "Press Enter to also find roles that match what you mean."}
        </p>
      )}

      {/* ---- Results grid ---- */}
      <StateWrapper
        isLoading={jobsQuery.isLoading}
        isError={jobsQuery.isError}
        error={jobsQuery.error}
        data={data?.items}
        onRetry={() => jobsQuery.refetch()}
        loading={<SkeletonGrid count={6} />}
        empty={
          hasFilters ? (
            <NoResultsState
              query={query || location || JOB_TYPE_LABEL[type as JobType] || ""}
              suggestion={data?.suggestion ?? null}
              onSuggestionClick={(s) => {
                setSearch(s);
                setQuery(s);
                goToPage(1);
              }}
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
        {(jobs) => {
          const total = data?.total ?? jobs.length;
          const related = new Set(data?.related ?? []);
          const first = (page - 1) * (data?.pageSize ?? jobs.length) + 1;
          return (
            <div className="flex flex-col gap-4">
              {/* Each job card's title is an h3; this keeps the outline h1 → h2 → h3. */}
              <h2 className="sr-only">Job results</h2>
              <p className="text-sm text-[var(--ink-2)]">
                {total} {total === 1 ? "role" : "roles"}
                {hasFilters ? " match your filters" : " open"}
                {pageCount > 1 ? ` — showing ${first}–${first + jobs.length - 1}` : ""}
              </p>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {jobs
                  .filter((job) => !related.has(job.id))
                  .map((job) => (
                    <JobCard key={job.id} job={job} />
                  ))}
              </div>
              {jobs.some((job) => related.has(job.id)) && (
                <>
                  <h2 className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-[var(--ink-2)]">
                    <SparklesIcon size={16} aria-hidden />
                    Related to what you meant
                  </h2>
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {jobs
                      .filter((job) => related.has(job.id))
                      .map((job) => (
                        <JobCard key={job.id} job={job} />
                      ))}
                  </div>
                </>
              )}
              <Pagination
                page={page}
                pageCount={pageCount}
                onChange={(next) => {
                  goToPage(next);
                  window.scrollTo({ top: 0 });
                }}
                label="Job results"
                className="mt-2"
              />
            </div>
          );
        }}
      </StateWrapper>
    </div>
  );
}
