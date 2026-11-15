// Candidate Dashboard — 🧑 (pages-and-dataflow.md §6).
//
// Sections load independently (Rule 1/2): the summary tiles and the recent
// applications list each own their own state, so one failing doesn't blank
// the page. Empty state points at the job board rather than showing nothing.

import { Link, useNavigate } from "react-router-dom";
import { useMyApplications } from "../../hooks/useApplications";
import { useRecommendedJobs } from "../../hooks/useSearch";
import { JobCard } from "../../components/shared/JobCard";
import { useSessionStore } from "../../stores/sessionStore";
import {
  Button,
  EmptyState,
  PageHeader,
  Section,
  SkeletonGrid,
  SkeletonRows,
  SkeletonTiles,
  StageBadge,
  StatTile,
  StateWrapper,
} from "../../components/ui";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  ClockIcon,
  FileTextIcon,
  SparklesIcon,
} from "../../components/ui/icons";
import { timeAgo } from "../../lib/utils/format";
import type { Application } from "@shared/types";

export default function CandidateDashboard() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const apps = useMyApplications(user?.id);
  const recommended = useRecommendedJobs(user?.id);

  const firstName = user?.name.split(" ")[0] ?? "there";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description="See where each application stands and find roles that fit your resume."
        action={
          <Button onClick={() => navigate("/jobs")} leftIcon={<BriefcaseIcon size={16} />}>
            Browse jobs
          </Button>
        }
      />

      {/* ---- Summary tiles (own state) ---- */}
      <StateWrapper
        isLoading={apps.isLoading}
        isError={apps.isError}
        error={apps.error}
        data={apps.data}
        isEmpty={() => false}
        onRetry={() => apps.refetch()}
        compactError
        loading={<SkeletonTiles count={3} />}
        empty={null}
      >
        {(rows) => <SummaryTiles apps={rows} />}
      </StateWrapper>

      {/* ---- Recent applications (own state) ---- */}
      <Section
        title="Your applications"
        description="Newest first."
        action={
          apps.data && apps.data.length > 0 ? (
            <Link
              to="/app/applications"
              className="inline-flex items-center gap-2 text-sm font-medium no-underline"
              style={{ color: "var(--role)" }}
            >
              View all
              <ArrowRightIcon size={16} aria-hidden />
            </Link>
          ) : undefined
        }
      >
        <StateWrapper
          isLoading={apps.isLoading}
          isError={apps.isError}
          error={apps.error}
          data={apps.data}
          onRetry={() => apps.refetch()}
          loading={<SkeletonRows count={3} />}
          empty={
            <EmptyState
              icon={<FileTextIcon size={24} />}
              title="You haven't applied to any jobs yet"
              description="Browse the open roles and apply with your resume — your applications and their stages will show up right here."
              action={{ label: "Browse open roles", onClick: () => navigate("/jobs") }}
            />
          }
        >
          {(rows) => (
            <div className="flex flex-col gap-3">
              {rows.slice(0, 5).map((a) => (
                <ApplicationRow key={a.id} app={a} />
              ))}
            </div>
          )}
        </StateWrapper>
      </Section>

      {/* ---- Recommended for you (own state — B13b). Jobs only: never a score. ---- */}
      <Section
        title="Recommended for you"
        description="Open roles close to the resume on your profile. A suggestion, not a decision."
      >
        <StateWrapper
          isLoading={recommended.isLoading}
          isError={recommended.isError}
          error={recommended.error}
          data={recommended.data}
          isEmpty={() => false}
          onRetry={() => recommended.refetch()}
          compactError
          loading={<SkeletonGrid count={3} />}
          empty={null}
        >
          {(list) =>
            list.reason === "ok" || list.reason === "newest" ? (
              <div className="flex flex-col gap-3">
                {list.reason === "newest" && (
                  <p className="text-sm text-[var(--ink-2)]">
                    Nothing is a close match to your resume yet, so here are the newest open roles.
                  </p>
                )}
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {list.jobs.map((job) => (
                    <JobCard key={job.id} job={job} />
                  ))}
                </div>
              </div>
            ) : (
              <p className="glass-subtle px-4 py-3 text-sm text-[var(--ink-2)]">
                {list.reason === "no-resume" && (
                  <>
                    Add your resume and we'll suggest roles that fit it.{" "}
                    <Link to="/app/profile" className="font-medium" style={{ color: "var(--role)" }}>
                      Upload a resume
                    </Link>
                  </>
                )}
                {list.reason === "not-ready" && (
                  <>
                    We're still reading your resume — check back in a moment. A scanned resume (a photo of a page) can't be
                    matched: upload a PDF with selectable text for suggestions.{" "}
                    <Link to="/app/profile" className="font-medium" style={{ color: "var(--role)" }}>
                      Open your profile
                    </Link>
                  </>
                )}
                {list.reason === "none" && (
                  <>
                    No close matches right now.{" "}
                    <Link to="/jobs" className="font-medium" style={{ color: "var(--role)" }}>
                      Browse all open roles
                    </Link>
                  </>
                )}
              </p>
            )
          }
        </StateWrapper>
      </Section>
    </div>
  );
}

function SummaryTiles({ apps }: { apps: Application[] }) {
  // Every job has its own stages, so the tiles count progress, not names.
  const active = apps.filter(
    (a) => a.stage.kind === "applied" || a.stage.kind === "active"
  ).length;
  const inProgress = apps.filter((a) => a.stage.kind === "active").length;
  const selected = apps.filter((a) => a.stage.kind === "final").length;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <StatTile
        label="Active applications"
        value={active}
        hint={`Applied or being reviewed · ${apps.length} submitted in all`}
        icon={<FileTextIcon size={20} />}
        to="/app/applications"
      />
      <StatTile
        label="In progress"
        value={inProgress}
        hint="Past Applied, still being reviewed"
        icon={<ClockIcon size={20} />}
        tone="var(--stage-screening)"
        to="/app/applications?progress=in-progress"
      />
      <StatTile
        label="Selected"
        value={selected}
        hint={selected > 0 ? "Congratulations!" : "Keep going"}
        icon={<SparklesIcon size={20} />}
        tone="var(--stage-hired)"
        to="/app/applications?progress=final"
      />
    </div>
  );
}

function ApplicationRow({ app }: { app: Application }) {
  return (
    <Link
      to={`/app/applications/${app.id}`}
      className="glass glass-hover flex items-center gap-4 p-4 no-underline"
    >
      <span
        className="grid h-10 w-10 shrink-0 place-items-center r-md"
        style={{ background: "var(--role-soft)", color: "var(--role)" }}
        aria-hidden
      >
        <BriefcaseIcon size={20} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-[var(--ink)]">
          {app.jobTitle}
        </p>
        <p className="truncate text-xs text-[var(--ink-muted)]">
          {app.company} · applied {timeAgo(app.createdAt)}
        </p>
      </div>

      <div className="shrink-0">
        <StageBadge stage={app.stage} />
      </div>
    </Link>
  );
}
