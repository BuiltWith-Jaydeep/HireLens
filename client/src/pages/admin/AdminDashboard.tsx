// Admin Dashboard — 🛡️ (pages-and-dataflow.md §14).
// Org-wide oversight: summary tiles, a "needs your attention" widget (jobs
// awaiting the admin's final close, and open jobs that reached capacity), org
// charts and recruiter activity. Each section owns its own state (Rule 1).

import { Link, useNavigate } from "react-router-dom";
import { useOrgAnalytics } from "../../hooks/useAnalytics";
import { useAllJobs } from "../../hooks/useJobs";
import { useRecruiterRequests } from "../../hooks/usePlatform";
import { useSessionStore } from "../../stores/sessionStore";
import {
  AchievementState,
  Banner,
  Button,
  Card,
  CapacityMeter,
  EmptyState,
  JobStatusBadge,
  PageHeader,
  Section,
  Skeleton,
  SkeletonRows,
  SkeletonTiles,
  StatTile,
  StateWrapper,
} from "../../components/ui";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  ChartIcon,
  UserPlusIcon,
  UsersIcon,
} from "../../components/ui/icons";
import { StageBarChart, TrendChart } from "../../features/analytics/Charts";
import { bucketBars } from "../../features/analytics/chartData";
import { timeAgo } from "../../lib/utils/format";
import type { JobOverview } from "../../lib/api";

export default function AdminDashboard() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const query = useOrgAnalytics();

  const firstName = user?.name.split(" ")[0] ?? "there";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description={`Review close requests and follow hiring across ${user?.company ?? "your company"}.`}
        action={
          <Button onClick={() => navigate("/admin/recruiters")} leftIcon={<UserPlusIcon size={16} />}>
            Manage recruiters
          </Button>
        }
      />

      <RequestsBanner />
      <AttentionSection />

      <StateWrapper
        isLoading={query.isLoading}
        isError={query.isError}
        error={query.error}
        data={query.data}
        isEmpty={(d) => d.totalJobs === 0 && d.totalApplications === 0}
        onRetry={() => query.refetch()}
        loading={
          <div className="flex flex-col gap-8">
            <SkeletonTiles count={4} />
            <Card>
              <Skeleton className="h-64 w-full" />
            </Card>
          </div>
        }
        empty={
          <EmptyState
            icon={<ChartIcon size={24} />}
            title="No activity yet"
            description="Once your recruiters post jobs and candidates start applying, organisation-wide metrics will appear here."
            action={{ label: "Create a recruiter account", onClick: () => navigate("/admin/recruiters") }}
          />
        }
      >
        {(a) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile label="Total jobs" value={a.totalJobs} icon={<BriefcaseIcon size={20} />} to="/admin/jobs" />
              <StatTile label="Total applications" value={a.totalApplications} icon={<UsersIcon size={20} />} to="/admin/jobs" />
              <StatTile
                label="Confirmed hires"
                value={a.totalHires}
                hint="In a job's final stage"
                icon={<UsersIcon size={20} />}
                tone="var(--stage-hired)"
                to="/admin/jobs"
              />
              <StatTile label="Recruiters" value={a.totalRecruiters} icon={<UserPlusIcon size={20} />} to="/admin/recruiters" />
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <Section
                title="Pipeline across the company"
                description="Every application, grouped by progress (each job has its own stages)."
              >
                <Card>
                  <StageBarChart data={bucketBars(a.bucketCounts)} />
                </Card>
              </Section>

              <Section title="Applications over time" description="Volume across the last three weeks.">
                <Card>
                  <TrendChart data={a.trend} />
                </Card>
              </Section>
            </div>

            <Section
              title="Recruiter activity"
              description="Jobs posted and candidates confirmed, per recruiter."
              action={
                <Link
                  to="/admin/analytics"
                  className="inline-flex items-center gap-2 text-sm font-medium no-underline"
                  style={{ color: "var(--role)" }}
                >
                  Full analytics
                  <ArrowRightIcon size={16} aria-hidden />
                </Link>
              }
            >
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {a.recruiterBreakdown.map((r) => {
                  const numbers = (
                    <>
                      <p className="truncate text-sm font-semibold text-[var(--ink)]">{r.recruiterName}</p>
                      <dl className="flex gap-5 text-sm">
                        <div className="flex flex-col-reverse">
                          <dt className="text-xs text-[var(--ink-muted)]">Jobs</dt>
                          <dd className="font-bold tabular-nums text-[var(--ink)]">{r.jobs}</dd>
                        </div>
                        <div className="flex flex-col-reverse">
                          <dt className="text-xs text-[var(--ink-muted)]">Applicants</dt>
                          <dd className="font-bold tabular-nums text-[var(--ink)]">{r.applications}</dd>
                        </div>
                        <div className="flex flex-col-reverse">
                          <dt className="text-xs text-[var(--ink-muted)]">Confirmed</dt>
                          <dd className="font-bold tabular-nums" style={{ color: "var(--stage-hired)" }}>
                            {r.hires}
                          </dd>
                        </div>
                      </dl>
                    </>
                  );
                  // Closed jobs of recruiters who were deleted: no profile to open.
                  return r.former ? (
                    <div key={r.recruiterId} className="glass flex flex-col gap-2 p-5">
                      {numbers}
                    </div>
                  ) : (
                    <Link
                      key={r.recruiterId}
                      to={`/admin/recruiters/${r.recruiterId}`}
                      className="glass glass-hover flex flex-col gap-2 p-5 no-underline"
                    >
                      {numbers}
                    </Link>
                  );
                })}
              </div>
            </Section>
          </>
        )}
      </StateWrapper>
    </div>
  );
}

/** Jobs waiting on the admin, then open jobs at capacity. Own data + states. */
/** Recruiters waiting for this admin's approval (their own section fails
 *  silently to nothing — the Recruiters page shows the full state). */
function RequestsBanner() {
  const requests = useRecruiterRequests();
  const count = requests.data?.length ?? 0;
  if (!count) return null;
  return (
    <Banner
      tone="info"
      action={
        <Link to="/admin/recruiters?tab=requests" className="text-sm font-semibold no-underline" style={{ color: "var(--role)" }}>
          Review {count === 1 ? "it" : "them"}
        </Link>
      }
    >
      {count} recruiter{count === 1 ? " is" : "s are"} waiting for your approval to join your company.
    </Banner>
  );
}

function AttentionSection() {
  const jobs = useAllJobs();
  const pending = jobs.data?.filter((j) => j.status === "closing") ?? [];
  const atCapacity = jobs.data?.filter((j) => j.status === "published" && j.capacity.reached) ?? [];

  return (
    <Section
      title="Needs your attention"
      description="Close requests to finalize, and open jobs that reached their hiring target."
      action={
        <Link
          to="/admin/jobs?status=closing"
          className="inline-flex items-center gap-2 text-sm font-medium no-underline"
          style={{ color: "var(--role)" }}
        >
          All jobs
          <ArrowRightIcon size={16} aria-hidden />
        </Link>
      }
    >
      <StateWrapper
        isLoading={jobs.isLoading}
        isError={jobs.isError}
        error={jobs.error}
        data={[...pending, ...atCapacity]}
        onRetry={() => jobs.refetch()}
        compactError
        loading={<SkeletonRows count={2} />}
        empty={
          <AchievementState
            title="Nothing waiting on you"
            description="No close requests, and no open job has reached its hiring target."
          />
        }
      >
        {(rows) => (
          <div className="grid gap-3 lg:grid-cols-2">
            {rows.map((j) => (
              <AttentionCard key={j.id} job={j} />
            ))}
          </div>
        )}
      </StateWrapper>
    </Section>
  );
}

function AttentionCard({ job }: { job: JobOverview }) {
  const closing = job.status === "closing";
  return (
    <Link
      to={`/admin/jobs/${job.id}`}
      className="glass glass-hover flex flex-col gap-3 p-4 no-underline"
      style={{ borderLeft: `4px solid ${closing || job.capacity.exceeded ? "var(--warning)" : "var(--info)"}` }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[var(--ink)]">{job.title}</p>
          <p className="truncate text-xs text-[var(--ink-muted)]">
            {job.ownerName}
            {closing && job.closeRequestedAt ? ` · close requested ${timeAgo(job.closeRequestedAt)}` : ""}
          </p>
        </div>
        <JobStatusBadge status={job.status} size="sm" />
      </div>
      <CapacityMeter confirmed={job.capacity.confirmed} vacancies={job.capacity.vacancies} />
      <p className="text-xs font-medium" style={{ color: "var(--role)" }}>
        {closing
          ? job.capacity.exceeded
            ? "Over capacity — decide who stays, then finalize →"
            : "Review and finalize the close →"
          : "Capacity reached — still open →"}
      </p>
    </Link>
  );
}
