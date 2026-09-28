// Pipeline / Kanban Board — 🧑‍💼 THE FLAGSHIP PAGE (pages-and-dataflow.md §12).
//
// The columns are THIS job's own pipeline (then Rejected / Withdrawn). A drop
// is checked against the move rules first: an invalid move never moves the
// card and a toast explains why; moves into the final stage or Rejected ask
// for confirmation; everything else is optimistic (Rule 12) and rolls back
// with a toast if the save fails (useUpdateStage).
//
// The header shows the job's capacity. Reaching it only raises a banner — the
// job stays open until the owner closes it.
//
// Exam stages get an "Import results" action. The import dialog previews
// everything and writes only exam data — no card is moved by an import.

import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApplications, useUpdateStage } from "../../hooks/useApplications";
import { useCancelJobClose, useJob, useRequestJobClose } from "../../hooks/useJobs";
import { useExamResults } from "../../hooks/useExams";
import { ExamImportModal } from "../../features/exam/ExamImportModal";
import { isExamStage } from "../../lib/exam/eligibility";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import { PipelineBoard } from "../../features/kanban/PipelineBoard";
import { boardColumns } from "../../features/kanban/boardModel";
import { EvaluationPanel } from "../../features/kanban/EvaluationPanel";
import { MoveConfirmModal } from "../../features/kanban/MoveConfirmModal";
import { CloseRequestModal } from "../../features/jobs/CloseRequestModal";
import {
  Banner,
  Button,
  Card,
  CapacityMeter,
  EmptyState,
  ErrorBoundary,
  JobStatusBadge,
  PageHeader,
  Skeleton,
  StateWrapper,
  humanizeError,
} from "../../components/ui";
import { ArrowLeftIcon, PencilIcon, UsersIcon } from "../../components/ui/icons";
import { capacity, checkMove, needsConfirm, stageInfo } from "../../lib/pipeline";
import type { Application, ExamResult, Job, StageInfo } from "../../types";

export default function KanbanBoard() {
  const { id: jobId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const job = useJob(jobId);
  const apps = useApplications(jobId);
  const results = useExamResults(jobId);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={job.data?.title ?? "Pipeline"}
        description={
          job.data
            ? `${job.data.location} · ${apps.data?.length ?? 0} applicant${(apps.data?.length ?? 0) === 1 ? "" : "s"} · ${job.data.pipeline.length}-stage pipeline`
            : "Loading the board…"
        }
        above={
          <Link
            to="/recruiter/jobs"
            className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--ink-2)] no-underline transition-colors hover:text-[var(--ink)]"
          >
            <ArrowLeftIcon size={16} aria-hidden />
            Manage jobs
          </Link>
        }
        action={
          job.data && job.data.status !== "closed" ? (
            <Button
              variant="secondary"
              leftIcon={<PencilIcon size={15} />}
              onClick={() => navigate(`/recruiter/jobs/${job.data.id}/edit`)}
            >
              Edit job & pipeline
            </Button>
          ) : undefined
        }
      />

      <ErrorBoundary area="the pipeline board">
        <StateWrapper
          isLoading={job.isLoading || apps.isLoading || results.isLoading}
          isError={job.isError || apps.isError || results.isError}
          error={job.error ?? apps.error ?? results.error}
          data={
            job.data && apps.data && results.data
              ? { job: job.data, apps: apps.data, results: results.data }
              : undefined
          }
          isEmpty={() => false}
          onRetry={() => {
            job.refetch();
            apps.refetch();
            results.refetch();
          }}
          loading={
            <div className="hl-scroll flex gap-4 overflow-x-auto pb-2">
              {[0, 1, 2, 3, 4].map((s) => (
                <div key={s} className="glass-subtle flex w-[17rem] shrink-0 flex-col gap-2.5 p-2.5">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ))}
            </div>
          }
          empty={null}
        >
          {({ job: j, apps: rows, results: examRows }) =>
            j.postedByRecruiterId !== user?.id ? (
              // Owners only (UML: each recruiter sees only their own jobs).
              <EmptyState
                icon={<UsersIcon size={24} />}
                title="This board belongs to another recruiter"
                description="You can only manage the pipelines of jobs you own."
                action={{ label: "Back to my jobs", onClick: () => navigate("/recruiter/jobs") }}
              />
            ) : (
              <Board job={j} apps={rows} examResults={examRows} />
            )
          }
        </StateWrapper>
      </ErrorBoundary>
    </div>
  );
}

function Board({ job, apps, examResults }: { job: Job; apps: Application[]; examResults: ExamResult[] }) {
  const user = useSessionStore((s) => s.user);
  const updateStage = useUpdateStage(job);
  const requestClose = useRequestJobClose(user?.id ?? "");
  const cancelClose = useCancelJobClose(user?.id ?? "");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<{ app: Application; target: StageInfo } | null>(null);
  const [closing, setClosing] = useState(false);
  const [importStageId, setImportStageId] = useState<string | null>(null);
  const importStage = job.pipeline.find((s) => s.id === importStageId);
  // Owner boards of published or closing jobs can import; closed are read-only.
  const canImport = job.status === "published" || job.status === "closing";

  const cap = useMemo(() => capacity(job, apps.map((a) => a.stageId)), [job, apps]);
  // The panel always shows the LIVE record (e.g. right after a move).
  const selected = apps.find((a) => a.id === selectedId) ?? null;
  const readOnly = job.status === "closed";

  const save = (app: Application, stageId: string) => {
    const target = stageInfo(job.pipeline, stageId);
    updateStage.mutate(
      { applicationId: app.id, stageId },
      {
        onSuccess: () =>
          toast.success(
            target.kind === "rejected"
              ? `${app.candidateName} was rejected`
              : `${app.candidateName} moved to ${target.name}`,
            "They've been notified."
          ),
        onError: (err) => {
          const { message, action } = humanizeError(err);
          // Rule 6: the rollback already happened; the toast explains why.
          toast.error(message, action);
        },
      }
    );
  };

  /** Every move — drag or button — goes through the same rules. */
  const requestMove = (app: Application, stageId: string) => {
    const check = checkMove(job, app.stageId, stageId);
    if (!check.ok) {
      toast.error("That move isn't allowed", check.reason);
      return;
    }
    if (needsConfirm(job.pipeline, stageId)) {
      // One dialog at a time: the confirmation replaces the candidate panel.
      setSelectedId(null);
      setPending({ app, target: stageInfo(job.pipeline, stageId) });
      return;
    }
    save(app, stageId);
  };

  const onRequestClose = async () => {
    try {
      await requestClose.mutateAsync(job.id);
      toast.success("Close requested", "The job is off the job board. An admin will finalize it.");
      setClosing(false);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  const onCancelClose = async () => {
    try {
      await cancelClose.mutateAsync(job.id);
      toast.success("Close request withdrawn", "The job is open and on the job board again.");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* ---- Status + capacity strip ---- */}
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <JobStatusBadge status={job.status} />
          <span className="text-xs text-[var(--ink-muted)]">
            {boardColumns(job.pipeline).length - 2} stages · Rejected and Withdrawn are added automatically
          </span>
        </div>
        <CapacityMeter confirmed={cap.confirmed} vacancies={cap.vacancies} className="sm:w-64" />
      </Card>

      {job.status === "closing" && (
        <Banner
          tone="warning"
          action={
            <Button size="sm" variant="secondary" onClick={onCancelClose} loading={cancelClose.isPending}>
              Withdraw close request
            </Button>
          }
        >
          <strong>Closing — awaiting admin.</strong> The job is off the job board
          and takes no new applications. You can still move candidates until an
          admin finalizes the close.
        </Banner>
      )}
      {job.status === "published" && cap.reached && (
        <Banner
          tone={cap.exceeded ? "warning" : "info"}
          action={
            <Button size="sm" variant="secondary" onClick={() => setClosing(true)}>
              Close job
            </Button>
          }
        >
          <strong>Required hiring capacity reached ({cap.confirmed}/{cap.vacancies}).</strong>{" "}
          This job is still open. Close it when you don't need more candidates.
        </Banner>
      )}
      {readOnly && (
        <Banner tone="info">
          <strong>This job is closed.</strong> Its pipeline is kept read-only for
          your records.
        </Banner>
      )}

      {apps.length === 0 ? (
        <EmptyState
          icon={<UsersIcon size={24} />}
          title="No one's applied to this job yet"
          description={
            job.status === "draft"
              ? "This job is still a draft. Publish it and applicants will appear here as cards you can move through your pipeline."
              : "As soon as candidates apply they'll appear here as cards you can move through the pipeline."
          }
        >
          {job.status === "published" && (
            <Button variant="secondary" onClick={() => window.open(`/jobs/${job.id}`, "_blank")}>
              View the public posting
            </Button>
          )}
        </EmptyState>
      ) : (
        <PipelineBoard
          job={job}
          apps={apps}
          onOpen={(a) => setSelectedId(a.id)}
          onMove={requestMove}
          readOnly={readOnly}
          examResults={examResults}
          onImportExam={canImport ? setImportStageId : undefined}
        />
      )}

      {isExamStage(importStage) && (
        <ExamImportModal
          open
          onClose={() => setImportStageId(null)}
          job={job}
          stage={importStage}
          apps={apps}
          existing={examResults}
        />
      )}

      <EvaluationPanel
        app={selected}
        job={job}
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        onStageChange={requestMove}
        readOnly={readOnly}
        examResults={examResults}
      />

      {pending && (
        <MoveConfirmModal
          app={pending.app}
          target={pending.target}
          capacity={cap}
          onCancel={() => setPending(null)}
          onConfirm={() => {
            save(pending.app, pending.target.id);
            setPending(null);
          }}
        />
      )}

      <CloseRequestModal
        jobTitle={job.title}
        capacity={cap}
        open={closing}
        loading={requestClose.isPending}
        onCancel={() => setClosing(false)}
        onConfirm={onRequestClose}
      />
    </div>
  );
}
