// Application Detail — 🧑 (pages-and-dataflow.md §17).
//
// Shows ONE application: where it sits in THAT job's own pipeline (real stage
// names), its timeline, and — while it's still open — a Withdraw action
// (UML: the record is kept as "Withdrawn", the recruiter is notified). In the
// final stage (and while the job isn't closed) the candidate can instead
// Decline the offer, which frees the seat. Only the owner can open it.
// Deliberately renders NO recruiter scores, notes or AI match score: the
// candidate side never fetches evaluations and the adapter strips scores.

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApplication, useDeclineOffer, useWithdrawApplication } from "../../hooks/useApplications";
import { useJob } from "../../hooks/useJobs";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import { DECLINE_REASON_MAX } from "../../lib/api";
import {
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  ErrorState,
  Section,
  Skeleton,
  SkeletonText,
  StageBadge,
  StateWrapper,
  TextAreaField,
  humanizeError,
} from "../../components/ui";
import {
  ArrowLeftIcon,
  BuildingIcon,
  CheckIcon,
  FileTextIcon,
  InfoIcon,
} from "../../components/ui/icons";
import { formatDateTime, formatFileSize } from "../../lib/utils/format";
import { isOutcomeKind, sorted } from "@shared/pipeline";
import { stageColor, type Application, type Job } from "@shared/types";
import { cn } from "../../lib/utils";

export default function ApplicationDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const query = useApplication(id, user?.id);
  const job = useJob(query.data?.jobId);
  const withdraw = useWithdrawApplication();
  const decline = useDeclineOffer();
  const [confirming, setConfirming] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState("");

  const onDecline = async () => {
    if (!query.data) return;
    try {
      await decline.mutateAsync({ id: query.data.id, reason: declineReason });
      toast.success("Offer declined", "The recruiter has been told and the seat is open again.");
      setDeclining(false);
      setDeclineReason("");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  const onWithdraw = async () => {
    if (!query.data) return;
    try {
      await withdraw.mutateAsync(query.data.id);
      toast.success("Application withdrawn", "The recruiter has been told. Your application is kept as Withdrawn.");
      setConfirming(false);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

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
            description="It may have been removed."
            action={{
              label: "Back to my applications",
              onClick: () => navigate("/app/applications"),
            }}
          />
        }
      >
        {(app) => {
          const open = app.stage.kind === "applied" || app.stage.kind === "active";
          // Declining is possible only while the job isn't closed.
          const canDecline =
            app.stage.kind === "final" && Boolean(job.data) && job.data?.status !== "closed";
          return (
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

                  {app.stage.kind === "rejected" && app.rejectionReason && (
                    <div className="glass-subtle flex items-start gap-2.5 p-4 text-sm text-[var(--ink-2)]">
                      <span className="mt-0.5 shrink-0 text-[var(--ink-muted)]" aria-hidden>
                        <InfoIcon size={16} />
                      </span>
                      <p>{app.rejectionReason}</p>
                    </div>
                  )}

                  {app.stage.kind === "declined" && app.declineReason && (
                    <div className="glass-subtle flex items-start gap-2.5 p-4 text-sm text-[var(--ink-2)]">
                      <span className="mt-0.5 shrink-0 text-[var(--ink-muted)]" aria-hidden>
                        <InfoIcon size={16} />
                      </span>
                      <p>Reason given: {app.declineReason}</p>
                    </div>
                  )}

                  <PipelineProgress app={app} />

                  {app.coverNote && (
                    <div className="glass-subtle p-4">
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                        Your cover note
                      </p>
                      <p className="text-sm text-[var(--ink-2)]">{app.coverNote}</p>
                    </div>
                  )}
                </Card>

                {/* ---- Stage timeline ---- */}
                <Section title="Timeline" description="Every step your application has taken.">
                  <Card>
                    <ol className="flex flex-col">
                      {app.timeline.map((event, i) => {
                        const isLast = i === app.timeline.length - 1;
                        const color = stageColor({ kind: event.kind, position: Math.max(1, i) });
                        return (
                          <li key={`${event.stageId}-${event.at}`} className="flex gap-4">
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
                                    background: "color-mix(in srgb, var(--ink-muted) 30%, transparent)",
                                    minHeight: "1.5rem",
                                  }}
                                />
                              )}
                            </div>

                            <div className={cn("min-w-0 flex-1", !isLast && "pb-6")}>
                              <p className="text-sm font-semibold text-[var(--ink)]">{event.label}</p>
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
                        style={{ background: "var(--role-soft)", color: "var(--role)" }}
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
                    <p className="text-sm text-[var(--ink-muted)]">No resume on file.</p>
                  )}
                </Card>

                <Card className="flex flex-col gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                    What happens next
                  </p>
                  <p className="text-sm text-[var(--ink-2)]">
                    {open
                      ? "The hiring team reviews applications in order. You'll get a notification the moment your stage changes — no need to check back."
                      : app.stage.kind === "final"
                        ? "Congratulations — you've reached the final stage for this role. If you've decided not to take it, let the recruiter know by declining the offer."
                        : app.stage.kind === "declined"
                          ? "You declined this offer. Keep exploring other roles."
                          : "This application is complete. Keep exploring other roles."}
                  </p>
                  <Button variant="secondary" className="mt-1" onClick={() => navigate("/jobs")}>
                    Browse more roles
                  </Button>
                  {open && (
                    <Button variant="ghost" onClick={() => setConfirming(true)}>
                      Withdraw application
                    </Button>
                  )}
                  {canDecline && (
                    <Button variant="ghost" onClick={() => setDeclining(true)}>
                      Decline offer
                    </Button>
                  )}
                </Card>
              </div>
            </div>
          );
        }}
      </StateWrapper>

      <ConfirmModal
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={onWithdraw}
        title="Withdraw this application?"
        description="The recruiter will be notified and you won't be considered for this role any more. Withdrawing is final — you can't apply to the same job again."
        confirmLabel="Withdraw"
        destructive
        loading={withdraw.isPending}
      />

      <ConfirmModal
        open={declining}
        onClose={() => {
          setDeclining(false);
          setDeclineReason("");
        }}
        onConfirm={onDecline}
        title="Decline this offer?"
        description="The recruiter and the hiring admins will be notified, and your seat goes to someone else. Declining is final — you can't undo it or apply to this job again."
        confirmLabel="Decline offer"
        cancelLabel="Keep my offer"
        destructive
        loading={decline.isPending}
      >
        <TextAreaField
          label="Reason (optional)"
          hint="Shared with the recruiter."
          rows={3}
          value={declineReason}
          maxLength={DECLINE_REASON_MAX}
          count={{ value: declineReason.length, max: DECLINE_REASON_MAX }}
          onChange={(e) => setDeclineReason(e.target.value)}
        />
      </ConfirmModal>
    </div>
  );
}

/** "Stage 2 of 4" — the job's real stages, with the current one highlighted.
 *  Its own query, so a failure here never hides the rest of the page. */
function PipelineProgress({ app }: { app: Application }) {
  const job = useJob(app.jobId);
  if (job.isLoading) return <Skeleton className="h-10 w-full" />;
  // Never nothing (Rule 3 / 9.3, audit CL-015): say it failed and let them retry.
  if (job.isError || !job.data) {
    return <ErrorState error={job.error} onRetry={() => void job.refetch()} compact />;
  }
  return <Stepper job={job.data} app={app} />;
}

function Stepper({ job, app }: { job: Job; app: Application }) {
  const stages = sorted(job.pipeline);
  const outcome = isOutcomeKind(app.stage.kind);
  // "Done" comes from the timeline — the stages the application really went
  // through — so a stage the recruiter inserted later never shows as passed.
  const visited = new Set(app.timeline.map((e) => e.stageId));
  // For an outcome, show the last pipeline stage it was in before it ended.
  const lastStage = [...app.timeline].reverse().find((e) => stages.some((s) => s.id === e.stageId));
  const reached = outcome
    ? Math.max(0, stages.findIndex((s) => s.id === lastStage?.stageId))
    : app.stage.position;

  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
        {outcome
          ? `${app.stage.name} at ${stages[reached]?.name ?? "Applied"}`
          : `Stage ${app.stage.position + 1} of ${stages.length}`}
      </p>
      <ol className="flex flex-wrap items-center gap-1.5" aria-label="Hiring stages for this job">
        {stages.map((s, i) => {
          const done = visited.has(s.id) && (outcome || i <= reached);
          const current = !outcome && i === reached;
          const color = stageColor({
            kind: i === 0 ? "applied" : i === stages.length - 1 ? "final" : "active",
            position: i,
          });
          return (
            <li key={s.id} className="flex items-center gap-1.5">
              <span
                className={cn(
                  "max-w-[11rem] truncate rounded-full px-2.5 py-1 text-xs font-medium",
                  current && "ring-2"
                )}
                style={{
                  background: done ? `color-mix(in srgb, ${color} 18%, transparent)` : "rgba(255,255,255,0.5)",
                  color: done ? color : "var(--ink-muted)",
                  ...(current ? ({ "--tw-ring-color": color } as React.CSSProperties) : {}),
                }}
                aria-current={current ? "step" : undefined}
                title={s.name}
              >
                {s.name}
              </span>
              {i < stages.length - 1 && (
                <span aria-hidden className="text-xs text-[var(--ink-muted)]">
                  →
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
