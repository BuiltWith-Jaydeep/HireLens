// Org Analytics — 🛡️ Admin (pages-and-dataflow.md §20).
// Aggregated charts across every recruiter and job.

import { useOrgAnalytics } from "../../hooks/useAnalytics";
import {
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  Section,
  SkeletonChart,
  SkeletonTiles,
  StatTile,
  StateWrapper,
  type Column,
} from "../../components/ui";
import {
  BriefcaseIcon,
  ChartIcon,
  UserPlusIcon,
  UsersIcon,
} from "../../components/ui/icons";
import {
  CountBarChart,
  StageBarChart,
  TrendChart,
} from "../../features/analytics/Charts";
import { bucketBars } from "../../features/analytics/chartData";
import type { OrgAnalytics as OrgAnalyticsData } from "@shared/types";

type RecruiterRow = OrgAnalyticsData["recruiterBreakdown"][number];

export default function OrgAnalytics() {
  const query = useOrgAnalytics();

  const columns: Column<RecruiterRow>[] = [
    {
      key: "name",
      header: "Recruiter",
      hideOnCard: true,
      cell: (r) => (
        <span className="font-medium text-[var(--ink)]">{r.recruiterName}</span>
      ),
    },
    {
      key: "jobs",
      header: "Jobs posted",
      align: "right",
      cell: (r) => (
        <span className="tabular-nums text-[var(--ink-2)]">{r.jobs}</span>
      ),
    },
    {
      key: "applications",
      header: "Applications",
      align: "right",
      cell: (r) => (
        <span className="tabular-nums text-[var(--ink-2)]">
          {r.applications}
        </span>
      ),
    },
    {
      key: "hires",
      header: "Hires",
      align: "right",
      cell: (r) => (
        <span
          className="font-semibold tabular-nums"
          style={{ color: "var(--stage-hired)" }}
        >
          {r.hires}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Company analytics"
        description="Hiring performance across every recruiter and job."
      />

      <StateWrapper
        isLoading={query.isLoading}
        isError={query.isError}
        error={query.error}
        data={query.data}
        isEmpty={(d) => d.totalApplications === 0 && d.totalJobs === 0}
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
            title="No activity to report yet"
            description="Metrics appear as soon as your recruiters post jobs and candidates apply."
          />
        }
      >
        {(a) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile
                label="Total jobs"
                value={a.totalJobs}
                icon={<BriefcaseIcon size={20} />}
                to="/admin/jobs"
              />
              <StatTile
                label="Total applications"
                value={a.totalApplications}
                icon={<UsersIcon size={20} />}
                to="/admin/jobs"
              />
              <StatTile
                label="Hires"
                hint="Candidates in a job's final stage"
                value={a.totalHires}
                icon={<UsersIcon size={20} />}
                tone="var(--stage-hired)"
                to="/admin/jobs"
              />
              <StatTile
                label="Recruiters"
                hint="Active accounts only"
                value={a.totalRecruiters}
                icon={<UserPlusIcon size={20} />}
                to="/admin/recruiters"
              />
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <Section
                title="Pipeline distribution"
                description="Every application in the company, grouped by progress."
              >
                <Card>
                  <StageBarChart data={bucketBars(a.bucketCounts)} />
                </Card>
              </Section>

              <Section
                title="Applications over time"
                description="Company-wide volume, last three weeks."
              >
                <Card>
                  <TrendChart data={a.trend} />
                </Card>
              </Section>
            </div>

            <Section
              title="Applications by recruiter"
              description="Who is receiving the most candidate interest."
            >
              <Card>
                {a.recruiterBreakdown.length === 0 ? (
                  <p className="py-12 text-center text-sm text-[var(--ink-muted)]">
                    No recruiters yet.
                  </p>
                ) : (
                  <CountBarChart
                    data={
                      a.recruiterBreakdown as unknown as Record<string, unknown>[]
                    }
                    labelKey="recruiterName"
                    valueKey="applications"
                  />
                )}
              </Card>
            </Section>

            <Section
              title="Recruiter breakdown"
              description="Full numbers per recruiter."
            >
              <DataTable
                columns={columns}
                rows={a.recruiterBreakdown}
                rowKey={(r) => r.recruiterId}
                caption="Per-recruiter hiring metrics"
                cardTitle={(r) => r.recruiterName}
              />
            </Section>
          </>
        )}
      </StateWrapper>
    </div>
  );
}
