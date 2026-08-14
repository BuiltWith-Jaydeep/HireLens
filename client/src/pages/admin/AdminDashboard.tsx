// Admin Dashboard — 🛡️ (pages-and-dataflow.md §14).
// Org-wide oversight: summary tiles + org charts. Read-only by design; the
// Admin is not a day-to-day pipeline worker.

import { Link, useNavigate } from "react-router-dom";
import { useOrgAnalytics } from "../../hooks/useAnalytics";
import { useSessionStore } from "../../stores/sessionStore";
import {
  Button,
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
  ArrowRightIcon,
  BriefcaseIcon,
  ChartIcon,
  UserPlusIcon,
  UsersIcon,
} from "../../components/ui/icons";
import { StageBarChart, TrendChart } from "../../features/analytics/Charts";

export default function AdminDashboard() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const query = useOrgAnalytics();

  const firstName = user?.name.split(" ")[0] ?? "there";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description="Organisation-wide hiring activity across every recruiter and job."
        action={
          <Button
            onClick={() => navigate("/admin/users")}
            leftIcon={<UserPlusIcon size={16} />}
          >
            Create recruiter
          </Button>
        }
      />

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
            action={{
              label: "Create a recruiter account",
              onClick: () => navigate("/admin/users"),
            }}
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
              />
              <StatTile
                label="Total applications"
                value={a.totalApplications}
                icon={<UsersIcon size={20} />}
              />
              <StatTile
                label="Hires"
                value={a.totalHires}
                icon={<UsersIcon size={20} />}
                tone="var(--stage-hired)"
              />
              <StatTile
                label="Recruiters"
                value={a.totalRecruiters}
                icon={<UserPlusIcon size={20} />}
              />
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <Section
                title="Pipeline across the org"
                description="Every application, grouped by stage."
              >
                <Card>
                  <StageBarChart data={a.stageCounts} />
                </Card>
              </Section>

              <Section
                title="Applications over time"
                description="Volume across the last three weeks."
              >
                <Card>
                  <TrendChart data={a.trend} />
                </Card>
              </Section>
            </div>

            <Section
              title="Recruiter activity"
              description="Jobs posted and candidates hired, per recruiter."
              action={
                <Link
                  to="/admin/analytics"
                  className="inline-flex items-center gap-1.5 text-sm font-medium no-underline"
                  style={{ color: "var(--role)" }}
                >
                  Full analytics
                  <ArrowRightIcon size={15} aria-hidden />
                </Link>
              }
            >
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {a.recruiterBreakdown.map((r) => (
                  <Card key={r.recruiterId} className="flex flex-col gap-2">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">
                      {r.recruiterName}
                    </p>
                    <dl className="flex gap-5 text-sm">
                      <div>
                        <dt className="text-xs text-[var(--ink-muted)]">Jobs</dt>
                        <dd className="font-bold tabular-nums text-[var(--ink)]">
                          {r.jobs}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--ink-muted)]">
                          Applicants
                        </dt>
                        <dd className="font-bold tabular-nums text-[var(--ink)]">
                          {r.applications}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--ink-muted)]">Hires</dt>
                        <dd
                          className="font-bold tabular-nums"
                          style={{ color: "var(--stage-hired)" }}
                        >
                          {r.hires}
                        </dd>
                      </div>
                    </dl>
                  </Card>
                ))}
              </div>
            </Section>
          </>
        )}
      </StateWrapper>
    </div>
  );
}
