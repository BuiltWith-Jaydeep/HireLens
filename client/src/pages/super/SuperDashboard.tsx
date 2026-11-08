// Super-admin overview — 👑 (/super). Counts only: the platform owner
// governs companies and never browses a company's candidates or boards.

import { Link } from "react-router-dom";
import { Banner, Card, EmptyState, PageHeader, Section, SkeletonTiles, StatTile, StateWrapper } from "../../components/ui";
import { ArrowRightIcon, BriefcaseIcon, BuildingIcon, InboxIcon, UsersIcon } from "../../components/ui/icons";
import { usePlatformOverview } from "../../hooks/usePlatform";
import { useSessionStore } from "../../stores/sessionStore";

export default function SuperDashboard() {
  const user = useSessionStore((s) => s.user);
  const overview = usePlatformOverview();

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={`Welcome, ${user?.name.split(" ")[0] ?? "there"}`}
        description="The HireLens platform at a glance. You review companies here; each company runs its own hiring."
      />
      <StateWrapper
        isLoading={overview.isLoading}
        isError={overview.isError}
        error={overview.error}
        data={overview.data}
        isEmpty={() => false}
        onRetry={() => overview.refetch()}
        loading={<SkeletonTiles count={4} />}
        empty={<EmptyState icon={<BuildingIcon size={24} />} title="Nothing yet" description="Companies will appear once they register." />}
      >
        {(o) => {
          const waiting = o.pendingCompanyRequests + o.pendingChangeRequests;
          return (
            <>
              {o.emailUpdatesOff.length > 0 && (
                <Banner
                  tone="warning"
                  action={
                    <Link to="/super/email" className="inline-flex items-center gap-1.5 text-sm font-semibold no-underline" style={{ color: "var(--role)" }}>
                      Open email settings <ArrowRightIcon size={16} />
                    </Link>
                  }
                >
                  {o.emailUpdatesOff.length === 2 ? "Candidate and company update emails are" : `${o.emailUpdatesOff[0] === "candidate" ? "Candidate" : "Company"} update emails are`} switched off for
                  everyone. They stay off until you turn them back on.
                </Banner>
              )}
              {waiting > 0 && (
                <Card className="flex flex-wrap items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-sm text-[var(--ink)]">
                    <InboxIcon size={20} />
                    <span>
                      <strong>{o.pendingCompanyRequests}</strong> new compan{o.pendingCompanyRequests === 1 ? "y" : "ies"} and{" "}
                      <strong>{o.pendingChangeRequests}</strong> detail change{o.pendingChangeRequests === 1 ? "" : "s"} are waiting for you.
                    </span>
                  </p>
                  <Link to="/super/requests" className="inline-flex items-center gap-1.5 text-sm font-semibold no-underline" style={{ color: "var(--role)" }}>
                    Review requests <ArrowRightIcon size={16} />
                  </Link>
                </Card>
              )}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatTile label="Active companies" value={o.companies.active} icon={<BuildingIcon size={20} />} tone="var(--success)" to="/super/companies?status=active" />
                <StatTile label="Waiting for review" value={o.companies.pending} icon={<InboxIcon size={20} />} tone="var(--info)" to="/super/requests" />
                <StatTile label="Disabled companies" value={o.companies.disabled} icon={<BuildingIcon size={20} />} to="/super/companies?status=disabled" />
                <StatTile label="Published jobs" value={o.jobs.published} hint={`${o.jobs.total} jobs in total`} icon={<BriefcaseIcon size={20} />} to="/super/companies" />
              </div>
              <Section title="People on HireLens" description="Active accounts by role (pending and rejected signups aren't counted).">
                <div className="grid gap-4 sm:grid-cols-3">
                  {/* Not a link: the super-admin never browses candidates (rules.md), counts only. */}
                  <StatTile label="Candidates" value={o.users.candidates} icon={<UsersIcon size={20} />} tone="var(--role-candidate)" />
                  <StatTile label="Recruiters" value={o.users.recruiters} icon={<UsersIcon size={20} />} tone="var(--role-recruiter)" to="/super/companies" />
                  <StatTile label="Company admins" value={o.users.admins} icon={<UsersIcon size={20} />} tone="var(--role-admin)" to="/super/companies" />
                </div>
              </Section>
            </>
          );
        }}
      </StateWrapper>
    </div>
  );
}
