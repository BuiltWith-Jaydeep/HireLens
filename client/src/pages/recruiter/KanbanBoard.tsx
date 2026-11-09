// Pipeline / Kanban Board — 🧑‍💼 THE FLAGSHIP PAGE (pages-and-dataflow.md §12).
//
// The columns are THIS job's own pipeline (then Rejected / Withdrawn / Offer declined). A drop
// is checked against the move rules first: an invalid move never moves the
// card and a toast explains why; moves into the final stage, Rejected or
// Offer declined ask for confirmation and then get a 10-second Undo window —
// the card moves at once, but nothing is saved (and nobody is notified) until
// the window ends. Everything else is optimistic (Rule 12) and rolls back
// with a toast if the save fails (useUpdateStage).
//
// The header shows the job's capacity. Reaching it only raises a banner — the
// job stays open until the owner closes it.
//
// Exam stages get an "Import results" action. The import dialog previews
// everything and writes only exam data — no card is moved by an import.

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useApplications, useUpdateStage } from "../../hooks/useApplications";
import { invalidateHiring } from "../../hooks/queryKeys";
import { updateApplicationStage } from "../../lib/api";
import { useCancelJobClose, useJob, useRequestJobClose } from "../../hooks/useJobs";
import { useExamImports, useExamResults } from "../../hooks/useExams";
import { ExamImportHistory } from "../../features/exam/ExamImportHistory";
import { ExamImportModal } from "../../features/exam/ExamImportModal";
import { isExamStage } from "@shared/exam/eligibility";
import { useSessionStore } from "../../stores/sessionStore";
import { UNDO_MS, toast } from "../../stores/uiStore";
import { PipelineBoard } from "../../features/kanban/PipelineBoard";
import { BoardSearch } from "../../features/kanban/BoardSearch";
import { EvaluationPanel } from "../../features/kanban/EvaluationPanel";
import { usePageActions } from "../../hooks/usePalette";
import { copyJobLink, publicJobUrl } from "../../lib/utils/jobLink";
import { firePulse } from "../../lib/pulse";
import { DUR } from "../../lib/motion";
import { MoveConfirmModal } from "../../features/kanban/MoveConfirmModal";
import { CloseRequestModal } from "../../features/jobs/CloseRequestModal";
import {
  Banner,
  Button,
  Card,
  CapacityMeter,
  ConfirmModal,
  EmptyState,
  ErrorBoundary,
  JobStatusBadge,
  PageHeader,
  Skeleton,
  StateWrapper,
  humanizeError,
} from "../../components/ui";
import { ArrowLeftIcon, CopyIcon, EyeIcon, PencilIcon, UsersIcon } from "../../components/ui/icons";
import { capacity, checkMove, needsConfirm, stageInfo } from "@shared/pipeline";
import type { Application, ExamResult, Job, StageInfo } from "@shared/types";

export default function KanbanBoard() {
  const { id: jobId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const job = useJob(jobId);
  // Owners only (UML: each recruiter sees only their own jobs). Decided from
  // the job alone — another recruiter's applicants are never even requested
  // (the API refuses them anyway).
  const notOwner = Boolean(job.data && job.data.postedByRecruiterId !== user?.id);
  const ownJobId = job.data && !notOwner ? jobId : undefined;
  const apps = useApplications(ownJobId);
  const results = useExamResults(ownJobId);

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
              leftIcon={<PencilIcon size={16} />}
              onClick={() => navigate(`/recruiter/jobs/${job.data.id}/edit`)}
            >
              Edit job & pipeline
            </Button>
          ) : undefined
        }
      />

      <ErrorBoundary area="the pipeline board">
        {notOwner ? (
          <EmptyState
            icon={<UsersIcon size={24} />}
            title="This board belongs to another recruiter"
            description="You can only manage the pipelines of jobs you own."
            action={{ label: "Back to my jobs", onClick: () => navigate("/recruiter/jobs") }}
          />
        ) : (
        <StateWrapper
          // A job that failed to load is an error, not "still loading": without
          // the first test the board waited for ever on its skeleton (found in B18).
          isLoading={!job.isError && (job.isLoading || !ownJobId || apps.isLoading || results.isLoading)}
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
          {({ job: j, apps: rows, results: examRows }) => <Board job={j} apps={rows} examResults={examRows} />}
        </StateWrapper>
        )}
      </ErrorBoundary>
    </div>
  );
}

/** A confirmed final move waiting out its undo window (or being saved). */
interface DelayedMove {
  /** The stage the card was in when the move was confirmed. */
  fromStageId: string;
  stageId: string;
  reason?: string;
  timer: ReturnType<typeof setTimeout> | null;
  toastId: string;
}

function Board({ job, apps: storedApps, examResults }: { job: Job; apps: Application[]; examResults: ExamResult[] }) {
  const qc = useQueryClient();
  const updateStage = useUpdateStage(job);

  // Delayed moves live outside the query cache so a background refetch can't
  // undo them visually. The board shows the stored apps with them applied.
  const delayed = useRef(new Map<string, DelayedMove>());
  const [delayedView, setDelayedView] = useState<Record<string, string>>({});
  const apps = useMemo(
    () =>
      storedApps.map((a) =>
        delayedView[a.id]
          ? { ...a, stageId: delayedView[a.id], stage: stageInfo(job.pipeline, delayedView[a.id]) }
          : a
      ),
    [storedApps, delayedView, job.pipeline]
  );
  const forget = (appId: string) => {
    delayed.current.delete(appId);
    setDelayedView((v) => {
      const next = { ...v };
      delete next[appId];
      return next;
    });
  };
  const requestClose = useRequestJobClose();
  const cancelClose = useCancelJobClose();

  // Find candidates (B13b) links here with ?candidate=<application id>: that card's panel opens.
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(() => params.get("candidate"));
  const closePanel = () => {
    setSelectedId(null);
    if (params.has("candidate")) {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("candidate");
          return next;
        },
        { replace: true }
      );
    }
  };
  /** The board search's matches (B13b); null = no search. */
  const [highlight, setHighlight] = useState<ReadonlySet<string> | null>(null);
  const navigate = useNavigate();
  // What Ctrl+K offers on this page (B13a) — nothing that needs a confirm.
  usePageActions([
    ...(job.status === "draft" || job.status === "published"
      ? [{ id: "edit-job", label: "Edit this job", icon: <PencilIcon size={20} />, keywords: "pipeline stages", run: () => navigate(`/recruiter/jobs/${job.id}/edit`) }]
      : []),
    ...(job.status === "published"
      ? [
          { id: "view-posting", label: "View public posting", icon: <EyeIcon size={20} />, keywords: "job board candidate view", run: () => navigate(`/jobs/${job.id}`) },
          { id: "copy-link", label: "Copy job link", icon: <CopyIcon size={20} />, keywords: "share url", run: () => copyJobLink(job.id) },
        ]
      : []),
  ]);
  const [pending, setPending] = useState<{ app: Application; target: StageInfo } | null>(null);
  const [closing, setClosing] = useState(false);
  const [importStageId, setImportStageId] = useState<string | null>(null);
  const importStage = job.pipeline.find((s) => s.id === importStageId);
  // Owner boards of published or closing jobs can import; closed are read-only.
  const canImport = job.status === "published" || job.status === "closing";
  // Earlier imports: the dialog recognises the same file again; the list under the board shows them.
  const examImports = useExamImports(job.id);

  const cap = useMemo(() => capacity(job, apps.map((a) => a.stageId)), [job, apps]);
  // The panel always shows the LIVE record (e.g. right after a move).
  const selected = apps.find((a) => a.id === selectedId) ?? null;
  const readOnly = job.status === "closed";

  /** Confirmed final moves: show now, save after the undo window. */
  const saveLater = (app: Application, stageId: string, reason?: string) => {
    const target = stageInfo(job.pipeline, stageId);
    const title =
      target.kind === "rejected"
        ? `${app.candidateName} was rejected`
        : target.kind === "declined"
          ? `${app.candidateName}'s offer marked as declined`
          : `${app.candidateName} moved to ${target.name}`;
    const toastId = toast.undo(title, "They'll be notified when the undo window ends.", () => {
      const move = delayed.current.get(app.id);
      if (!move?.timer) return; // already saving
      clearTimeout(move.timer);
      forget(app.id);
      toast.info("Move undone", `${app.candidateName} is back in ${app.stage.name}.`);
    });
    const timer = setTimeout(() => commit(app), UNDO_MS);
    delayed.current.set(app.id, { fromStageId: app.stageId, stageId, reason, timer, toastId });
    setDelayedView((v) => ({ ...v, [app.id]: stageId }));
  };

  const commit = (app: Application) => {
    const move = delayed.current.get(app.id);
    if (!move) return;
    move.timer = null;
    // mutateAsync, not mutate(vars, {onError, onSettled}): TanStack Query runs
    // those per-call callbacks only for the LAST call on a shared mutation, so
    // two moves committed within one request's latency lost the first move's
    // cleanup and error toast (audit CL-004). Each promise settles on its own.
    updateStage
      .mutateAsync({ applicationId: app.id, stageId: move.stageId, reason: move.reason, fromStageId: move.fromStageId })
      // Saved: one ring on the card, once its drop has settled.
      .then(() => firePulse(`app:${app.id}`, DUR.slow + 60))
      .catch((err) => {
        const { message, action } = humanizeError(err);
        toast.error(message, action);
      })
      .finally(() => forget(app.id));
  };

  // Leaving the board ends every open undo window: save those moves now, so
  // nothing the recruiter confirmed is silently lost. The same when the tab is
  // closed or reloaded — that request is marked to outlive the page.
  useEffect(() => {
    const pending = delayed.current;
    const saveNow = (keepalive: boolean) => {
      for (const [appId, move] of pending) {
        if (!move.timer) continue;
        clearTimeout(move.timer);
        toast.dismiss(move.toastId);
        updateApplicationStage(appId, move.stageId, { reason: move.reason, fromStageId: move.fromStageId, keepalive })
          .catch((err) => {
            const { message, action } = humanizeError(err);
            toast.error(message, action);
          })
          .finally(() => invalidateHiring(qc));
      }
      pending.clear();
    };
    const onPageHide = () => {
      saveNow(true);
      setDelayedView({});
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      saveNow(false);
    };
  }, [qc]);

  const save = (app: Application, stageId: string) => {
    const target = stageInfo(job.pipeline, stageId);
    // mutateAsync for the same reason as commit(): per-call callbacks are lost
    // when a second move starts before this one answers.
    updateStage
      .mutateAsync({ applicationId: app.id, stageId, fromStageId: app.stageId })
      .then(() =>
        toast.success(
          target.kind === "rejected"
            ? `${app.candidateName} was rejected`
            : `${app.candidateName} moved to ${target.name}`,
          "They've been notified."
        )
      )
      .then(() => firePulse(`app:${app.id}`, DUR.slow + 60))
      .catch((err) => {
        const { message, action } = humanizeError(err);
        // Rule 6: the rollback already happened; the toast explains why.
        toast.error(message, action);
      });
  };

  /** Every move — drag or button — goes through the same rules. */
  const requestMove = (app: Application, stageId: string) => {
    if (delayed.current.has(app.id)) {
      toast.info("Still saving the last move", "Undo it, or wait a few seconds before moving this candidate again.");
      return;
    }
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

  const [reopening, setReopening] = useState(false);
  const onCancelClose = async () => {
    try {
      await cancelClose.mutateAsync(job.id);
      toast.success("Close request withdrawn", "The job is open and on the job board again.");
      setReopening(false);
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
            {job.pipeline.length} stages · Rejected, Withdrawn and Offer declined are added automatically
          </span>
        </div>
        <CapacityMeter confirmed={cap.confirmed} vacancies={cap.vacancies} className="sm:w-64" />
      </Card>

      {job.status === "closing" && (
        <Banner
          tone="warning"
          action={
            <Button size="sm" variant="secondary" onClick={() => setReopening(true)}>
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
            <Button variant="secondary" onClick={() => window.open(publicJobUrl(job.id), "_blank")}>
              View the public posting
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          <BoardSearch jobId={job.id} apps={apps} onHighlight={setHighlight} />
          <PipelineBoard
            job={job}
            apps={apps}
            onOpen={(a) => setSelectedId(a.id)}
            onMove={requestMove}
            readOnly={readOnly}
            examResults={examResults}
            onImportExam={canImport ? setImportStageId : undefined}
            highlight={highlight}
          />
        </>
      )}

      <ExamImportHistory job={job} canRemove={canImport} />

      {isExamStage(importStage) && (
        <ExamImportModal
          open
          onClose={() => setImportStageId(null)}
          job={job}
          stage={importStage}
          apps={apps}
          existing={examResults}
          imports={examImports.data ?? []}
        />
      )}

      <EvaluationPanel
        app={selected}
        job={job}
        open={Boolean(selected)}
        onClose={closePanel}
        onStageChange={requestMove}
        readOnly={readOnly}
        examResults={examResults}
        onOpenApplicant={setSelectedId}
        openableIds={apps.map((a) => a.id)}
      />

      {pending && (
        <MoveConfirmModal
          app={pending.app}
          target={pending.target}
          capacity={cap}
          onCancel={() => setPending(null)}
          onConfirm={(reason) => {
            saveLater(pending.app, pending.target.id, reason);
            setPending(null);
          }}
        />
      )}

      <ConfirmModal
        open={reopening}
        onClose={() => setReopening(false)}
        onConfirm={onCancelClose}
        title="Withdraw the close request?"
        description={`"${job.title}" goes back on the job board and accepts applications again. The admins will be notified.`}
        confirmLabel="Withdraw request"
        cancelLabel="Keep closing"
        loading={cancelClose.isPending}
      />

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
