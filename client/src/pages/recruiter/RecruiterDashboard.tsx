// Recruiter Dashboard — 🧑‍💼 (pages-and-dataflow.md §10).
//
// Two independent sections (Rule 1): summary tiles from the applications
// query, and the job list with per-job applicant counts. Either can fail
// without blanking the other.

import { Link, useNavigate } from "react-router-dom";
import { useRecruiterJobs } from "../../hooks/useJobs";
import { useRecruiterApplications } from "../../hooks/useApplications";
import { useSessionStore } from "../../stores/sessionStore";
import {
  Button,
  CapacityMeter,
  EmptyState,
  JobStatusBadge,
  PageHeader,
  Section,
  SkeletonRows,
  SkeletonTiles,
  StatTile,
  StateWrapper,
} from "../../components/ui";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  ClockIcon,
  PlusIcon,
  UsersIcon,
} from "../../components/ui/icons";
import { timeAgo } from "../../lib/utils/format";
import { capacity } from "@shared/pipeline";
import type { Application, Job } from "@shared/types";

export default function RecruiterDashboard() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const jobs = useRecruiterJobs(user?.id);
  const apps = useRecruiterApplications(user?.id);

  const firstName = user?.name.split(" ")[0] ?? "there";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description="Your postings and the candidates moving through them."
        action={
          <Button
            onClick={() => navigate("/recruiter/jobs/new")}
            leftIcon={<PlusIcon size={16} />}
          >
            Post a job
          </Button>
        }
      />

      {/* ---- Summary tiles ---- */}
      <StateWrapper
        isLoading={apps.isLoading || jobs.isLoading}
        // Either request failing is an error: with only apps.isError a failed
        // jobs request left the tiles on their skeleton for ever (audit CL-006).
        isError={apps.isError || jobs.isError}
        error={apps.error ?? jobs.error}
        data={apps.data && jobs.data ? { apps: apps.data, jobs: jobs.data } : undefined}
        isEmpty={() => false}
        onRetry={() => {
          apps.refetch();
          jobs.refetch();
        }}
        compactError
        loading={<SkeletonTiles count={4} />}
        empty={null}
      >
        {({ apps: rows, jobs: jobRows }) => (
          <SummaryTiles apps={rows} jobs={jobRows} />
        )}
      </StateWrapper>

      {/* ---- Their jobs ---- */}
      <Section
        title="Your jobs"
        description="Open the board to move candidates through the pipeline."
        action={
          jobs.data && jobs.data.length > 0 ? (
            <Link
              to="/recruiter/jobs"
              className="inline-flex items-center gap-1.5 text-sm font-medium no-underline"
              style={{ color: "var(--role)" }}
            >
              Manage all
              <ArrowRightIcon size={15} aria-hidden />
            </Link>
          ) : undefined
        }
      >
        <StateWrapper
          isLoading={jobs.isLoading}
          isError={jobs.isError}
          error={jobs.error}
          data={jobs.data}
          onRetry={() => jobs.refetch()}
          loading={<SkeletonRows count={3} />}
          empty={
            <EmptyState
              icon={<BriefcaseIcon size={24} />}
              title="You haven't posted any jobs yet"
              description="Post your first role and candidates will start showing up on your pipeline board."
              action={{
                label: "Post your first job",
                onClick: () => navigate("/recruiter/jobs/new"),
              }}
            />
          }
        >
          {(rows) => (
            <div className="flex flex-col gap-3">
              {rows.slice(0, 5).map((job) => (
                <JobRow
                  key={job.id}
                  job={job}
                  stageIds={
                    // null = the applications request is loading or failed: unknown, not zero.
                    apps.data?.filter((a) => a.jobId === job.id).map((a) => a.stageId) ?? null
                  }
                />
              ))}
            </div>
          )}
        </StateWrapper>
      </Section>
    </div>
  );
}

function SummaryTiles({ apps, jobs }: { apps: Application[]; jobs: Job[] }) {
  const openJobs = jobs.filter((j) => j.status === "published").length;
  const newApplicants = apps.filter((a) => a.stage.kind === "applied").length;
  const inProgress = apps.filter((a) => a.stage.kind === "active").length;
  const confirmed = apps.filter((a) => a.stage.kind === "final").length;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatTile
        label="Open jobs"
        value={openJobs}
        hint={`${jobs.length} total posted`}
        icon={<BriefcaseIcon size={20} />}
        to="/recruiter/jobs?status=published"
      />
      <StatTile
        label="New applicants"
        value={newApplicants}
        hint="Waiting for screening"
        icon={<UsersIcon size={20} />}
        tone="var(--stage-applied)"
        to="/recruiter/jobs?progress=applied"
      />
      <StatTile
        label="In progress"
        value={inProgress}
        hint="Between Applied and the final stage"
        icon={<ClockIcon size={20} />}
        tone="var(--stage-interview)"
        to="/recruiter/jobs?progress=in-progress"
      />
      <StatTile
        label="Confirmed"
        value={confirmed}
        hint="In a job's final stage"
        icon={<UsersIcon size={20} />}
        tone="var(--stage-hired)"
        to="/recruiter/jobs?progress=final"
      />
    </div>
  );
}

function JobRow({ job, stageIds }: { job: Job; stageIds: string[] | null }) {
  const applicants = stageIds?.length ?? 0;
  const cap = stageIds ? capacity(job, stageIds) : null;
  return (
    <Link
      to={`/recruiter/jobs/${job.id}/board`}
      className="glass glass-hover flex flex-wrap items-center gap-4 p-4 no-underline"
    >
      <span
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
        style={{ background: "var(--role-soft)", color: "var(--role)" }}
        aria-hidden
      >
        <BriefcaseIcon size={18} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-[var(--ink)]">
          {job.title}
        </p>
        <p className="truncate text-xs text-[var(--ink-muted)]">
          {job.location} · posted {timeAgo(job.createdAt)}
        </p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-3">
        {cap && stageIds && (
          <>
            <CapacityMeter confirmed={cap.confirmed} vacancies={cap.vacancies} compact className="w-36" />
            <span className="text-sm text-[var(--ink-2)]">
              <strong className="text-[var(--ink)]">{applicants}</strong>{" "}
              {applicants === 1 ? "applicant" : "applicants"}
            </span>
          </>
        )}
        <JobStatusBadge status={job.status} size="sm" />
      </div>
    </Link>
  );
}
