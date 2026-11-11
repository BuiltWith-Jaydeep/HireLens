// Job Detail — 🌐 Public; applying requires 🧑 candidate login.
//
// pages-and-dataflow.md §3: back link, header, full description, sticky apply
// bar. Applying while logged out routes to login and returns here afterwards.

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useJob } from "../../hooks/useJobs";
import { useSimilarJobs } from "../../hooks/useSearch";
import { JobCard } from "../../components/shared/JobCard";
import { useMyApplications } from "../../hooks/useApplications";
import { useSessionStore } from "../../stores/sessionStore";
import { ApplyModal } from "../../features/apply/ApplyModal";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Skeleton,
  SkeletonText,
  StageBadge,
  StateWrapper,
} from "../../components/ui";
import {
  ArrowLeftIcon,
  BriefcaseIcon,
  BuildingIcon,
  ClockIcon,
  MapPinIcon,
} from "../../components/ui/icons";
import { formatSalaryRange, timeAgo } from "../../lib/utils/format";
import { JOB_TYPE_LABEL } from "@shared/types";
import { usePageMeta } from "../../hooks/usePageMeta";

export default function JobDetail() {
  const { id } = useParams<{ id: string }>();
  usePageMeta("HireLens");
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const jobQuery = useJob(id);
  // Similar roles (B13b): an extra — shown only when there are some, and its
  // failure never touches the job's own page (rules.md Rule 1).
  const similar = useSimilarJobs(jobQuery.data ? id : undefined);
  const [applyOpen, setApplyOpen] = useState(false);

  // Has this candidate already applied? Drives the apply button's state.
  const myApps = useMyApplications(
    user?.role === "candidate" ? user.id : undefined
  );
  const existing = myApps.data?.find((a) => a.jobId === id);

  const handleApplyClick = () => {
    if (!user) {
      // Send to login, remembering where to come back to.
      navigate("/login", { state: { from: `/jobs/${id}` } });
      return;
    }
    if (user.role !== "candidate") return;
    setApplyOpen(true);
  };

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/jobs"
        className="inline-flex w-fit items-center gap-2 text-sm font-medium text-[var(--ink-2)] no-underline transition-colors hover:text-[var(--ink)]"
      >
        <ArrowLeftIcon size={16} aria-hidden />
        All open roles
      </Link>

      <StateWrapper
        isLoading={jobQuery.isLoading}
        isError={jobQuery.isError}
        error={jobQuery.error}
        data={jobQuery.data}
        isEmpty={() => false}
        onRetry={() => jobQuery.refetch()}
        loading={
          <Card className="flex flex-col gap-4">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
            <SkeletonText lines={6} className="mt-2" />
          </Card>
        }
        empty={
          <EmptyState
            icon={<BriefcaseIcon size={24} />}
            title="This role is no longer listed"
            description="It may have been closed or removed."
          >
            <Button onClick={() => navigate("/jobs")}>Browse open roles</Button>
          </EmptyState>
        }
      >
        {(job) => {
          // Draft, closing and closed jobs all refuse new applications.
          const closed = job.status !== "published";
          const hasSalary = job.salaryMin != null || job.salaryMax != null;

          return (
            <>
              <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
                {/* ---- Main panel ---- */}
                <Card className="flex flex-col gap-6">
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
                        {job.title}
                      </h1>
                      <Badge color="var(--role)">
                        {JOB_TYPE_LABEL[job.type]}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[var(--ink-2)]">
                      <span className="inline-flex items-center gap-2">
                        <BuildingIcon size={16} aria-hidden />
                        {job.company}
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <MapPinIcon size={16} aria-hidden />
                        {job.location}
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <ClockIcon size={16} aria-hidden />
                        Posted {timeAgo(job.createdAt)}
                      </span>
                    </div>
                  </div>

                  <section>
                    <h2 className="mb-2 text-lg font-semibold text-[var(--ink)]">
                      About this role
                    </h2>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--ink-2)]">
                      {job.description}
                    </p>
                  </section>

                  {job.responsibilities.length > 0 && (
                    <section>
                      <h2 className="mb-2 text-lg font-semibold text-[var(--ink)]">
                        What you'll do
                      </h2>
                      <ul className="flex flex-col gap-2">
                        {job.responsibilities.map((r) => (
                          <li
                            key={r}
                            className="flex gap-3 text-sm text-[var(--ink-2)]"
                          >
                            <span
                              aria-hidden
                              className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ background: "var(--role)" }}
                            />
                            {r}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {job.requirements.length > 0 && (
                    <section>
                      <h2 className="mb-2 text-lg font-semibold text-[var(--ink)]">
                        What we're looking for
                      </h2>
                      <ul className="flex flex-col gap-2">
                        {job.requirements.map((r) => (
                          <li
                            key={r}
                            className="flex gap-3 text-sm text-[var(--ink-2)]"
                          >
                            <span
                              aria-hidden
                              className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ background: "var(--role)" }}
                            />
                            {r}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </Card>

                {/* ---- Desktop apply panel (sticky) ---- */}
                <Card className="top-20 hidden flex-col gap-4 lg:sticky lg:flex">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                      Salary range
                    </p>
                    <p className="mt-1 text-xl font-bold text-[var(--ink)]">
                      {formatSalaryRange(job.salaryMin, job.salaryMax)}
                    </p>
                    {hasSalary && (
                      <p className="text-xs text-[var(--ink-muted)]">per year</p>
                    )}
                  </div>

                  <ApplyAction
                    closed={closed}
                    existingStage={existing?.stage}
                    isCandidate={!user || user.role === "candidate"}
                    onApply={handleApplyClick}
                    loggedOut={!user}
                  />
                </Card>
              </div>

              {/* ---- Mobile/tablet sticky apply bar ---- */}
              <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-[var(--glass-border-soft)] bg-surface-solid/85 p-4 backdrop-blur-[16px] lg:hidden">
                <div className="mx-auto flex w-full max-w-[1400px] items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">
                      {formatSalaryRange(job.salaryMin, job.salaryMax)}
                    </p>
                    <p className="truncate text-xs text-[var(--ink-muted)]">
                      {hasSalary ? "per year" : job.company}
                    </p>
                  </div>
                  <div className="shrink-0">
                    <ApplyAction
                      closed={closed}
                      existingStage={existing?.stage}
                      isCandidate={!user || user.role === "candidate"}
                      onApply={handleApplyClick}
                      loggedOut={!user}
                      compact
                    />
                  </div>
                </div>
              </div>
              {/* Spacer so the sticky bar never covers content. */}
              <div className="h-16 lg:hidden" aria-hidden />

              <ApplyModal
                job={job}
                open={applyOpen}
                onClose={() => setApplyOpen(false)}
              />
            </>
          );
        }}
      </StateWrapper>

      {jobQuery.data && (similar.data?.length ?? 0) > 0 && (
        <section aria-labelledby="similar-roles" className="flex flex-col gap-4">
          <div>
            <h2 id="similar-roles" className="text-lg font-semibold text-[var(--ink)]">
              Similar roles
            </h2>
            <p className="text-sm text-[var(--ink-2)]">Other open roles like this one.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {similar.data!.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
          {/* Keeps the phone's sticky apply bar off the last card. */}
          <div className="h-16 lg:hidden" aria-hidden />
        </section>
      )}
    </div>
  );
}

/** The apply affordance, in every state it can be in. */
function ApplyAction({
  closed,
  existingStage,
  isCandidate,
  loggedOut,
  onApply,
  compact,
}: {
  closed: boolean;
  existingStage?: import("@shared/types").StageInfo;
  isCandidate: boolean;
  loggedOut: boolean;
  onApply: () => void;
  compact?: boolean;
}) {
  if (closed) {
    return (
      <div className={compact ? "" : "flex flex-col gap-2"}>
        <Button disabled fullWidth={!compact}>
          Applications closed
        </Button>
        {!compact && (
          <p className="text-xs text-[var(--ink-muted)]">
            This role isn't accepting new applications.
          </p>
        )}
      </div>
    );
  }

  if (existingStage) {
    return (
      <div className={compact ? "flex items-center gap-2" : "flex flex-col gap-2"}>
        <Button disabled fullWidth={!compact}>
          Already applied
        </Button>
        {!compact && (
          <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
            Currently in <StageBadge stage={existingStage} size="sm" />
          </div>
        )}
      </div>
    );
  }

  if (!isCandidate) {
    return (
      <div className={compact ? "" : "flex flex-col gap-2"}>
        <Button disabled fullWidth={!compact}>
          Apply
        </Button>
        {!compact && (
          <p className="text-xs text-[var(--ink-muted)]">
            Only candidate accounts can apply to jobs.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={compact ? "" : "flex flex-col gap-2"}>
      <Button onClick={onApply} fullWidth={!compact} size={compact ? "md" : "lg"}>
        Apply now
      </Button>
      {!compact && loggedOut && (
        <p className="text-xs text-[var(--ink-muted)]">
          You'll be asked to log in first — we'll bring you right back.
        </p>
      )}
    </div>
  );
}
