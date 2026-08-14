// Application Detail — 🧑 (pages-and-dataflow.md §17).
//
// Shows ONE application's stage timeline. Deliberately renders NO scores and
// NO recruiter notes: the candidate side never fetches evaluations at all
// (Scenario C). That omission is the feature, not an oversight.

import { Link, useNavigate, useParams } from "react-router-dom";
import { useApplication } from "../../hooks/useApplications";
import {
  Button,
  Card,
  EmptyState,
  Section,
  Skeleton,
  SkeletonText,
  StageBadge,
  StateWrapper,
} from "../../components/ui";
import {
  ArrowLeftIcon,
  BuildingIcon,
  CheckIcon,
  FileTextIcon,
} from "../../components/ui/icons";
import { formatDateTime, formatFileSize } from "../../lib/utils/format";
import { STAGE_COLOR } from "../../types";
import { cn } from "../../lib/utils";

export default function ApplicationDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const query = useApplication(id);

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/app/applications"
        className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--ink-2)] no-underline transition-colors hover:text-[var(--ink)]"
      >
        <ArrowLeftIcon size={16} aria-hidden />
        My applications
      </Link>

      <StateWrapper
        isLoading={query.isLoading}
        isError={query.isError}
        error={query.error}
        data={query.data}
        isEmpty={() => false}
        onRetry={() => query.refetch()}
        loading={
          <Card className="flex flex-col gap-4">
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="h-4 w-1/4" />
            <SkeletonText lines={5} className="mt-3" />
          </Card>
        }
        empty={
          <EmptyState
            icon={<FileTextIcon size={24} />}
            title="Application not found"
            description="It may have been withdrawn or removed."
            action={{
              label: "Back to my applications",
              onClick: () => navigate("/app/applications"),
            }}
          />
        }
      >
        {(app) => (
          <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
            <div className="flex flex-col gap-6">
              <Card className="flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">
                      {app.jobTitle}
                    </h1>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[var(--ink-2)]">
                      <BuildingIcon size={15} aria-hidden />
                      {app.company}
                    </p>
                  </div>
                  <StageBadge stage={app.stage} />
                </div>

                {app.coverNote && (
                  <div className="glass-subtle p-4">
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                      Your cover note
                    </p>
                    <p className="text-sm text-[var(--ink-2)]">
                      {app.coverNote}
                    </p>
                  </div>
                )}
              </Card>

              {/* ---- Stage timeline ---- */}
              <Section
                title="Progress"
                description="Every step your application has taken."
              >
                <Card>
                  <ol className="flex flex-col">
                    {app.timeline.map((event, i) => {
                      const isLast = i === app.timeline.length - 1;
                      const color = STAGE_COLOR[event.stage];
                      return (
                        <li key={`${event.stage}-${event.at}`} className="flex gap-4">
                          {/* Rail */}
                          <div className="flex flex-col items-center">
                            <span
                              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white"
                              style={{ background: color }}
                              aria-hidden
                            >
                              <CheckIcon size={15} />
                            </span>
                            {!isLast && (
                              <span
                                aria-hidden
                                className="w-0.5 flex-1"
                                style={{
                                  background:
                                    "color-mix(in srgb, var(--ink-muted) 30%, transparent)",
                                  minHeight: "1.5rem",
                                }}
                              />
                            )}
                          </div>

                          <div className={cn("min-w-0 flex-1", !isLast && "pb-6")}>
                            <p className="text-sm font-semibold text-[var(--ink)]">
                              {event.label}
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                              {formatDateTime(event.at)}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </Card>
              </Section>
            </div>

            {/* ---- Side panel ---- */}
            <div className="flex flex-col gap-4">
              <Card className="flex flex-col gap-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  Submitted resume
                </p>
                {app.resume ? (
                  <div className="flex items-center gap-3">
                    <span
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-lg"
                      style={{
                        background: "var(--role-soft)",
                        color: "var(--role)",
                      }}
                      aria-hidden
                    >
                      <FileTextIcon size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--ink)]">
                        {app.resume.fileName}
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {formatFileSize(app.resume.sizeBytes)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--ink-muted)]">
                    No resume on file.
                  </p>
                )}
              </Card>

              <Card className="flex flex-col gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  What happens next
                </p>
                <p className="text-sm text-[var(--ink-2)]">
                  The hiring team reviews applications in order. You'll get a
                  notification the moment your stage changes — no need to check
                  back.
                </p>
                <Button
                  variant="secondary"
                  className="mt-1"
                  onClick={() => navigate("/jobs")}
                >
                  Browse more roles
                </Button>
              </Card>
            </div>
          </div>
        )}
      </StateWrapper>
    </div>
  );
}
