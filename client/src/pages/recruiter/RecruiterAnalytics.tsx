// Recruiter Analytics — 🧑‍💼 (pages-and-dataflow.md §19).
//
// ROLE-SCOPED: getRecruiterAnalytics(recruiterId) returns only this
// recruiter's aggregates — the frontend never fetches org data and hides it.
// Each chart card owns its own empty state ("Not enough data yet").

import { useRecruiterAnalytics } from "../../hooks/useAnalytics";
import { useSessionStore } from "../../stores/sessionStore";
import {
  Card,
  EmptyState,
  PageHeader,
  Section,
  Skeleton,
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

export default function RecruiterAnalytics() {
  const user = useSessionStore((s) => s.user);
  const query = useRecruiterAnalytics(user?.id);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Your analytics"
        description="How your pipeline is performing. Only your jobs and candidates."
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
            <Card>
              <Skeleton className="h-64 w-full" />
            </Card>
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
              <StatTile
                label="Open jobs"
                value={a.openJobs}
                icon={<BriefcaseIcon size={20} />}
              />
              <StatTile
                label="Total applications"
                value={a.totalApplications}
                icon={<UsersIcon size={20} />}
              />
              <StatTile
                label="In interview"
                value={a.inInterview}
                icon={<ClockIcon size={20} />}
                tone="var(--stage-interview)"
              />
              <StatTile
                label="Hired"
                value={a.hired}
                icon={<UsersIcon size={20} />}
                tone="var(--stage-hired)"
              />
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <Section
                title="Applications per stage"
                description="Where your candidates currently sit."
              >
                <Card>
                  {a.stageCounts.every((s) => s.count === 0) ? (
                    <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
                      Not enough data yet.
                    </p>
                  ) : (
                    <StageBarChart data={a.stageCounts} />
                  )}
                </Card>
              </Section>

              <Section
                title="Average time in stage"
                description="How long candidates wait at each step."
              >
                <Card>
                  {a.timeInStage.every((s) => s.avgDays === 0) ? (
                    <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
                      Not enough data yet.
                    </p>
                  ) : (
                    <TimeInStageChart data={a.timeInStage} />
                  )}
                </Card>
              </Section>

              <Section
                title="Applications over time"
                description="Volume across the last two weeks."
              >
                <Card>
                  <TrendChart data={a.trend} />
                </Card>
              </Section>

              <Section
                title="Applicants per job"
                description="Which of your roles are attracting interest."
              >
                <Card>
                  {a.applicantsPerJob.length === 0 ? (
                    <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
                      Post a job to see this breakdown.
                    </p>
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
    </div>
  );
}
