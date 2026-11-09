// Recruiter Analytics — 🧑‍💼 (pages-and-dataflow.md §19).
//
// ROLE-SCOPED: getRecruiterAnalytics(recruiterId) returns only this
// recruiter's aggregates — the frontend never fetches org data and hides it.
// Jobs have different pipelines, so the overview counts progress buckets
// (Applied / In progress / Selected / Rejected / Withdrawn / Offer declined); the "One job"
// section shows a single job's real stages. Each chart owns its empty state.

import { Select } from "../../components/ui/Select";
import { useState } from "react";
import { useJobPipelineAnalytics, useRecruiterAnalytics } from "../../hooks/useAnalytics";
import { useRecruiterJobs } from "../../hooks/useJobs";
import { useSessionStore } from "../../stores/sessionStore";
import {
  CapacityMeter,
  Card,
  EmptyState,
  PageHeader,
  Section,
  SkeletonChart,
  SkeletonTiles,
  StatTile,
  StateWrapper,
} from "../../components/ui";
import {
  BriefcaseIcon,
  ChartIcon,
  ClockIcon,
  UsersIcon,
} from "../../components/ui/icons";
import {
  CountBarChart,
  StageBarChart,
  TimeInStageChart,
  TrendChart,
} from "../../features/analytics/Charts";
import { bucketBars, bucketTimeBars, jobStageBars } from "../../features/analytics/chartData";

const NotEnough = ({ text = "Not enough data yet." }: { text?: string }) => (
  <p className="py-12 text-center text-sm text-[var(--ink-muted)]">{text}</p>
);

export default function RecruiterAnalytics() {
  const user = useSessionStore((s) => s.user);
  const query = useRecruiterAnalytics(user?.id);
  const overviewEmpty = !!query.data && query.data.totalApplications === 0 && query.data.openJobs === 0;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Your analytics"
        description="How your pipelines are performing. Only your jobs and candidates."
      />

      <StateWrapper
        isLoading={query.isLoading}
        isError={query.isError}
        error={query.error}
        data={query.data}
        isEmpty={(d) => d.totalApplications === 0 && d.openJobs === 0}
        onRetry={() => query.refetch()}
        loading={
          <div className="flex flex-col gap-8">
            <SkeletonTiles count={4} />
            <SkeletonChart />
          </div>
        }
        empty={
          <EmptyState
            icon={<ChartIcon size={24} />}
            title="Not enough data yet"
            description="Post a job and start receiving applications — your metrics will appear here automatically."
          />
        }
      >
        {(a) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile label="Open jobs" value={a.openJobs} hint="Published or waiting to be closed" icon={<BriefcaseIcon size={20} />} to="/recruiter/jobs?status=open" />
              <StatTile
                label="Total applications"
                value={a.totalApplications}
                icon={<UsersIcon size={20} />}
                to="/recruiter/jobs"
              />
              <StatTile
                label="In progress"
                value={a.inProgress}
                hint="Between Applied and the final stage"
                icon={<ClockIcon size={20} />}
                tone="var(--stage-interview)"
                to="/recruiter/jobs?progress=in-progress"
              />
              <StatTile
                label="Confirmed"
                value={a.confirmed}
                hint="In a job's final stage"
                icon={<UsersIcon size={20} />}
                tone="var(--stage-hired)"
                to="/recruiter/jobs?progress=final"
              />
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <Section
                title="Where your candidates are"
                description="Every job's pipeline differs, so this groups them by progress."
              >
                <Card>
                  {a.bucketCounts.every((s) => s.count === 0) ? (
                    <NotEnough />
                  ) : (
                    <StageBarChart data={bucketBars(a.bucketCounts)} />
                  )}
                </Card>
              </Section>

              <Section title="Average wait" description="Days candidates spend before moving on.">
                <Card>
                  {a.bucketTime.every((s) => s.avgDays === 0) ? (
                    <NotEnough />
                  ) : (
                    <TimeInStageChart data={bucketTimeBars(a.bucketTime)} />
                  )}
                </Card>
              </Section>

              <Section title="Applications over time" description="Volume across the last two weeks.">
                <Card>
                  <TrendChart data={a.trend} />
                </Card>
              </Section>

              <Section title="Applicants per job" description="Your ten roles attracting the most interest.">
                <Card>
                  {a.applicantsPerJob.length === 0 ? (
                    <NotEnough text="Post a job to see this breakdown." />
                  ) : (
                    <CountBarChart
                      data={a.applicantsPerJob as unknown as Record<string, unknown>[]}
                      labelKey="jobTitle"
                      valueKey="applicants"
                    />
                  )}
                </Card>
              </Section>
            </div>
          </>
        )}
      </StateWrapper>

      {/* Its own section with its own data (Rule 1): the overview failing or loading must not
          blank it. It stays hidden only when the overview says there is nothing to show at all. */}
      {!overviewEmpty && <JobPipelineSection recruiterId={user?.id ?? ""} />}
    </div>
  );
}

/** One job's real stages — its own section with its own states (Rule 1). */
function JobPipelineSection({ recruiterId }: { recruiterId: string }) {
  const jobs = useRecruiterJobs(recruiterId);
  const [picked, setPicked] = useState<string | null>(null);
  const jobId = picked ?? jobs.data?.[0]?.id;
  const stats = useJobPipelineAnalytics(jobId, recruiterId);

  return (
    <Section
      title="One job's pipeline"
      description="The real stages of a single job — counts and average days in each."
      action={
        jobs.data && jobs.data.length > 0 ? (
          <Select
            className="hl-select min-h-9 py-1.5 text-sm sm:w-64"
            value={jobId}
            onChange={(e) => setPicked(e.target.value)}
            aria-label="Choose a job"
          >
            {jobs.data.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </Select>
        ) : undefined
      }
    >
      <StateWrapper
        isLoading={jobs.isLoading || stats.isLoading}
        isError={jobs.isError || stats.isError}
        error={jobs.error ?? stats.error}
        data={jobs.data?.length === 0 ? null : stats.data}
        isEmpty={(d) => d === null}
        // Retry only what failed.
        onRetry={() => {
          if (jobs.isError) void jobs.refetch();
          if (stats.isError) void stats.refetch();
        }}
        loading={
          <SkeletonChart />
        }
        empty={<EmptyState icon={<BriefcaseIcon size={24} />} title="No jobs yet" description="Post a job to see its pipeline here." />}
      >
        {(d) =>
          d && (
            <div className="grid gap-6 xl:grid-cols-2">
              <Card className="flex flex-col gap-4">
                <CapacityMeter confirmed={d.confirmed} vacancies={d.vacancies} />
                {d.stages.every((s) => s.count === 0) ? (
                  <NotEnough text="No applications for this job yet." />
                ) : (
                  <StageBarChart data={jobStageBars(d.stages, "count")} />
                )}
              </Card>
              <Card>
                {d.stages.every((s) => s.avgDays === 0) ? (
                  <NotEnough />
                ) : (
                  <TimeInStageChart
                    data={jobStageBars(
                      d.stages.filter((s) => s.kind === "applied" || s.kind === "active"),
                      "avgDays"
                    )}
                  />
                )}
              </Card>
            </div>
          )
        }
      </StateWrapper>
    </Section>
  );
}
