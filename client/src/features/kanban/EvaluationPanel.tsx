// Candidate Evaluation Panel — 🧑‍💼 (pages-and-dataflow.md §13).
//
// Opens as a modal/sheet from a Kanban card: candidate info, the stage moves
// this card is allowed to make (the same rules as dragging), the AI match
// score, resume, score + note form, and the history of prior evaluations. The
// history section is independent of the form so a failed fetch never blocks
// scoring. `readOnly` (admin oversight, closed jobs) hides every control.

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useFormDraft } from "../../hooks/useFormDraft";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAddEvaluation, useCandidateDetails, useEvaluations, useSimilarResumes } from "../../hooks/useEvaluations";
import { EXPERIENCE_LEVELS, WORK_PREFERENCES, type CandidateDetails } from "@shared/types";
import { photoSrc } from "../../lib/api";
import { toast } from "../../stores/uiStore";
import {
  Avatar,
  Badge,
  Button,
  MatchScoreBadge,
  Modal,
  ScoreBadge,
  Skeleton,
  StageBadge,
  TextAreaField,
  ConfirmModal,
  DraftNotice,
  humanizeError,
} from "../../components/ui";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  FileTextIcon,
  MailIcon,
  SparklesIcon,
  XIcon,
} from "../../components/ui/icons";
import { allowedTargets, stageInfo } from "@shared/pipeline";
import {
  evaluationSchema,
  type EvaluationFormValues,
} from "@shared/validation/formSchemas";
import { formatDateTime, formatFileSize } from "../../lib/utils/format";
import type { Application, ExamResult, Job } from "@shared/types";
import { ExamResultsSection } from "../exam/ExamResultsSection";
import { ResumeActions, ResumeWarningBadge } from "../upload/StoredResume";
import { DECLINED_STAGE_ID, NOTE_MAX_LENGTH, REJECTED_STAGE_ID } from "@shared/types";
import { FormUx } from "../../components/ui/FormUx";
import { FORM_MODE, reportInvalid } from "../../lib/formUx";

interface EvaluationPanelProps {
  app: Application | null;
  job: Pick<Job, "id" | "pipeline" | "status">;
  open: boolean;
  onClose: () => void;
  /** Explicit stage move — the keyboard/no-drag path to the same action. */
  onStageChange?: (app: Application, stageId: string) => void;
  /** Admin oversight / closed job: view only, no moves, no new evaluations. */
  readOnly?: boolean;
  /** This job's exam results; shown per exam stage (recruiter/admin only). */
  examResults?: ExamResult[];
  /** Open another applicant of this job (the name on a "similar resume"
   *  notice). Left out, or for an applicant the page doesn't list: plain text. */
  onOpenApplicant?: (applicationId: string) => void;
  /** The applicants the page can open — the ids `onOpenApplicant` accepts. */
  openableIds?: readonly string[];
}

export function EvaluationPanel({
  app,
  job,
  open,
  onClose,
  onStageChange,
  readOnly,
  examResults = [],
  onOpenApplicant,
  openableIds = [],
}: EvaluationPanelProps) {
  const jobId = job.id;
  const history = useEvaluations(app?.id);
  // Its own request: if it fails the panel simply shows no notice (Rule 1).
  const similar = useSimilarResumes(open && app?.resume ? app.id : undefined);
  const details = useCandidateDetails(open && app ? app.id : undefined);
  const addEvaluation = useAddEvaluation(jobId);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<EvaluationFormValues>({
    resolver: zodResolver(evaluationSchema),
    ...FORM_MODE,
    defaultValues: { score: 7, note: "" },
  });

  const note = watch("note") ?? "";
  const score = watch("score") ?? 7;

  // Reset the form whenever a different candidate is opened.
  useEffect(() => {
    if (app) reset({ score: 7, note: "" });
  }, [app?.id, app, reset]);

  // (After the reset above, so a restored draft is not wiped by it.)
  // A typed note survives a failed save, a reload or a closed tab, one draft per candidate.
  const draft = useFormDraft({
    key: `evaluation:${app?.id ?? "none"}`,
    value: { score, note },
    dirty: note.trim() !== "",
    ready: open && !!app,
    apply: (d) => reset({ score: d.score, note: d.note }, { keepDefaultValues: true }),
    reset: () => reset({ score: 7, note: "" }),
  });

  const onSubmit = handleSubmit(async (values) => {
    if (!app) return;
    try {
      await addEvaluation.mutateAsync({
        applicationId: app.id,
        score: values.score,
        note: values.note,
      });
      toast.success(
        "Evaluation saved",
        `${app.candidateName} scored ${values.score}/10.`
      );
      draft.clear();
      reset({ score: 7, note: "" });
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  }, reportInvalid);

  // A typed-but-unsaved note is lost on close, so ask first.
  const [confirmClose, setConfirmClose] = useState(false);
  const requestClose = () => (note.trim() ? setConfirmClose(true) : onClose());
  // Opening another applicant from here loses a typed note in the same way.
  const [openNext, setOpenNext] = useState<string | null>(null);
  const requestOpen = (applicationId: string) =>
    note.trim() ? setOpenNext(applicationId) : onOpenApplicant?.(applicationId);

  if (!app) return null;

  return (
    <>
    <Modal
      open={open}
      onClose={requestClose}
      title={app.candidateName}
      description={app.candidateEmail}
      size="lg"
    >
      <div className="flex flex-col gap-6">
        {/* ---- Candidate summary ---- */}
        <div className="flex flex-wrap items-center gap-4">
          <Avatar
            name={app.candidateName}
            src={details.data?.photoKey ? photoSrc(details.data.photoKey) : undefined}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-2)]">
              <MailIcon size={16} aria-hidden />
              {app.candidateEmail}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StageBadge stage={app.stage} />
              {app.latestScore != null && (
                <ScoreBadge score={app.latestScore} />
              )}
            </div>
          </div>
        </div>

        {/* ---- What the candidate told us at signup (B19, D4) — not seen by the AI ---- */}
        {details.data && <CandidateFacts details={details.data} />}

        {/* ---- Allowed stage moves (keyboard-friendly alternative to drag) ---- */}
        {!readOnly && onStageChange && (
          <StageActions app={app} job={job} onMove={(id) => onStageChange(app, id)} />
        )}

        {app.stage.kind === "rejected" && app.rejectionReason && (
          <p className="glass-subtle p-3 text-sm text-[var(--ink-2)]">
            <strong className="text-[var(--ink)]">Rejection message: </strong>
            {app.rejectionReason}
          </p>
        )}

        {/* ---- Exam results per exam stage (renders nothing without exams) ---- */}
        <ExamResultsSection job={job} applicationId={app.id} results={examResults} />

        {/* ---- AI match score (recruiter/admin only) ---- */}
        <section>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
            <SparklesIcon size={16} aria-hidden style={{ color: "var(--role)" }} />
            AI job match
          </h3>
          <div className="glass-subtle flex flex-col gap-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <MatchScoreBadge score={app.matchScore} label="Match" />
              <span className="text-xs text-[var(--ink-muted)]">
                From the resume and the job as they were when they applied · separate from the 1–10 recruiter score
              </span>
            </div>
            {app.matchFeedback?.length ? (
              <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-[var(--ink-2)]">
                {app.matchFeedback.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--ink-muted)]">
                {app.matchScore == null
                  ? "The AI was busy when they applied. The score is filled in automatically, usually by the next day."
                  : "No AI feedback for this application."}
              </p>
            )}
            {app.aiSummary && <p className="text-sm text-[var(--ink)]">{app.aiSummary}</p>}
            {(app.aiStrengths?.length || app.aiGaps?.length) ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <AiPoints title="Strengths for this job" points={app.aiStrengths ?? []} tone="var(--success)" />
                <AiPoints title="Gaps for this job" points={app.aiGaps ?? []} tone="var(--warning)" />
              </div>
            ) : null}
            <p className="text-micro text-[var(--ink-muted)]">
              AI can be wrong. It informs your decision — it never moves or rejects anyone.
            </p>
          </div>
        </section>

        {/* ---- Resume (own state — Rule 1) ---- */}
        <section>
          <h3 className="mb-2 text-sm font-semibold text-[var(--ink)]">
            Resume
          </h3>
          {app.resume ? (
            <div className="glass-subtle flex flex-wrap items-center gap-3 p-4">
              <span
                className="grid h-11 w-11 shrink-0 place-items-center r-md"
                style={{ background: "var(--role-soft)", color: "var(--role)" }}
                aria-hidden
              >
                <FileTextIcon size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--ink)]">
                  {app.resume.fileName}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  {formatFileSize(app.resume.sizeBytes)}
                </p>
                <ResumeWarningBadge resume={app.resume} />
              </div>
              <ResumeActions resume={app.resume} />
              {app.resumeAddressesAi && (
                <div className="basis-full">
                  <Badge color="var(--warning)" size="sm">
                    This resume contains text addressed to an AI
                  </Badge>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">The score ignores it. It can be a false alarm.</p>
                </div>
              )}
              {(similar.data?.length ?? 0) > 0 && (
                <div className="basis-full">
                  <ul className="flex flex-col gap-1">
                    {similar.data!.map((other) => (
                      <li key={other.applicationId} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--ink-2)]">
                        <Badge color="var(--warning)" size="sm">
                          {other.kind === "same-file" ? "Same file as another applicant" : "Very similar to another applicant's resume"}
                        </Badge>
                        {onOpenApplicant && openableIds.includes(other.applicationId) ? (
                          <button
                            type="button"
                            onClick={() => requestOpen(other.applicationId)}
                            className="-my-2 rounded px-1 py-2 font-semibold text-[var(--role)] underline-offset-2 hover:underline"
                          >
                            {other.candidateName}
                          </button>
                        ) : (
                          <span className="font-semibold text-[var(--ink)]">{other.candidateName}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">A shared template can look alike — check before you decide.</p>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-[var(--ink-muted)]">
              This candidate didn't attach a resume.
            </p>
          )}
        </section>

        {app.coverNote && (
          <section>
            <h3 className="mb-2 text-sm font-semibold text-[var(--ink)]">
              Cover note
            </h3>
            <p className="glass-subtle p-4 text-sm text-[var(--ink-2)]">
              {app.coverNote}
            </p>
          </section>
        )}

        {/* ---- Score + note form ---- */}
        {!readOnly && (
        <section>
          <h3 className="mb-3 text-sm font-semibold text-[var(--ink)]">
            Add an evaluation
          </h3>
          <FormUx errors={errors}>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label
                htmlFor="score"
                className="flex items-center justify-between text-sm font-medium text-[var(--ink)]"
              >
                <span>Score</span>
                <span
                  className="text-base font-bold tabular-nums"
                  style={{ color: "var(--role)" }}
                >
                  {score}/10
                </span>
              </label>
              <input
                id="score"
                type="range"
                min={1}
                max={10}
                step={1}
                className="hl-range"
                style={{ "--fill": `${((score - 1) / 9) * 100}%` } as React.CSSProperties}
                {...register("score", { valueAsNumber: true })}
              />
              <div className="flex justify-between text-xs text-[var(--ink-muted)]">
                <span>1 — not a fit</span>
                <span>10 — outstanding</span>
              </div>
              {errors.score && (
                <p className="text-xs" style={{ color: "var(--danger)" }}>
                  {errors.score.message}
                </p>
              )}
            </div>

            <DraftNotice draft={draft} className="" />
            <TextAreaField
              label="Note"
              required
              rows={4}
              placeholder="What stood out? What are your concerns?"
              error={errors.note?.message}
              count={{ value: note.length, max: NOTE_MAX_LENGTH }}
              hint="At least 10 characters. Recorded against this stage so decisions stay traceable."
              {...register("note")}
            />

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                loading={addEvaluation.isPending}
              >
                Save evaluation
              </Button>
            </div>
          </form>
          </FormUx>
        </section>
        )}

        {/* ---- History (own state) ---- */}
        <section>
          <h3 className="mb-3 text-sm font-semibold text-[var(--ink)]">
            Previous evaluations
          </h3>

          {history.isLoading ? (
            <div className="flex flex-col gap-3">
              {[0, 1].map((i) => (
                <div key={i} className="glass-subtle p-4">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="mt-2 h-3 w-full" />
                </div>
              ))}
            </div>
          ) : history.isError ? (
            <div className="glass-subtle flex items-center justify-between gap-3 p-4">
              <p className="text-sm text-[var(--ink-2)]">
                Couldn't load previous evaluations.
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => history.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : !history.data?.length ? (
            <p className="glass-subtle p-4 text-sm text-[var(--ink-muted)]">
              {readOnly ? "No evaluations yet." : "No evaluations yet — yours will be the first."}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {history.data.map((ev) => (
                <li key={ev.id} className="glass-subtle p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <ScoreBadge score={ev.score} />
                      <Badge size="sm" color="var(--ink-2)">{ev.stageName}</Badge>
                    </span>
                    <span className="text-xs text-[var(--ink-muted)]">
                      {ev.recruiterName} · {formatDateTime(ev.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-[var(--ink-2)]">{ev.note}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
      <ConfirmModal
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        onConfirm={() => {
          setConfirmClose(false);
          draft.clear();
          reset({ score: 7, note: "" });
          onClose();
        }}
        title="Discard your note?"
        description="Your score and note for this candidate haven't been saved."
        confirmLabel="Discard note"
        cancelLabel="Keep writing"
        destructive
      />
      <ConfirmModal
        open={openNext !== null}
        onClose={() => setOpenNext(null)}
        onConfirm={() => {
          const next = openNext;
          setOpenNext(null);
          reset({ score: 7, note: "" });
          if (next) onOpenApplicant?.(next);
        }}
        title="Discard your note?"
        description="Your score and note for this candidate haven't been saved. Opening the other applicant discards them."
        confirmLabel="Discard note"
        cancelLabel="Keep writing"
        destructive
      />
    </>
  );
}

/** One short list of the AI's points for the recruiter (never shown to a candidate). */
/** The candidate's signup details that were given; nothing when none was. */
function CandidateFacts({ details }: { details: CandidateDetails }) {
  const facts = [
    ["Father's name", details.fatherName],
    ["Experience", EXPERIENCE_LEVELS.find((l) => l.value === details.experienceLevel)?.label],
    ["Preferred location", details.preferredLocation],
    ["Expected salary", details.expectedSalary != null ? `₹${details.expectedSalary.toLocaleString("en-IN")} a year` : null],
    ["Work preference", WORK_PREFERENCES.find((w) => w.value === details.workPreference)?.label],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  if (facts.length === 0) return null;
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {facts.map(([label, value]) => (
        <div key={label} className="flex flex-col">
          <dt className="text-xs text-[var(--ink-muted)]">{label}</dt>
          <dd className="font-medium text-[var(--ink)]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function AiPoints({ title, points, tone }: { title: string; points: string[]; tone: string }) {
  if (points.length === 0) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-semibold" style={{ color: tone }}>
        {title}
      </p>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-[var(--ink-2)]">
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}

/** The moves this card may make right now, as explicit buttons. */
function StageActions({
  app,
  job,
  onMove,
}: {
  app: Application;
  job: Pick<Job, "pipeline" | "status">;
  onMove: (stageId: string) => void;
}) {
  const targets = allowedTargets(job, app.stageId).map((id) => stageInfo(job.pipeline, id));
  const back = targets.find((t) => t.position >= 0 && t.position < app.stage.position);
  const forward = targets.find((t) => t.position > app.stage.position);
  const canReject = targets.some((t) => t.id === REJECTED_STAGE_ID);
  const canDecline = targets.some((t) => t.id === DECLINED_STAGE_ID);

  return (
    <div className="glass-subtle flex flex-col gap-2 p-4">
      <p className="text-sm font-medium text-[var(--ink)]">Move this candidate</p>
      {targets.length === 0 ? (
        <p className="text-xs text-[var(--ink-muted)]">
          {job.status === "closed"
            ? "This job is closed, so its pipeline can't change."
            : `${app.stage.name} is final — this card can't be moved.`}
        </p>
      ) : canDecline ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" leftIcon={<XIcon size={16} />} onClick={() => onMove(DECLINED_STAGE_ID)}>
              Mark offer declined
            </Button>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            {app.stage.name} is final. If the candidate turned the offer down,
            mark it here — the seat opens up again and they're notified.
          </p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {back && (
              <Button size="sm" variant="secondary" leftIcon={<ArrowLeftIcon size={16} />} onClick={() => onMove(back.id)}>
                Back to {back.name}
              </Button>
            )}
            {forward && (
              <Button size="sm" rightIcon={<ArrowRightIcon size={16} />} onClick={() => onMove(forward.id)}>
                {forward.kind === "final" ? `Confirm — ${forward.name}` : `Forward to ${forward.name}`}
              </Button>
            )}
            {canReject && (
              <Button size="sm" variant="ghost" leftIcon={<XIcon size={16} />} onClick={() => onMove(REJECTED_STAGE_ID)}>
                Reject
              </Button>
            )}
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            One stage at a time, forward or back, or reject. Moving a candidate
            notifies them automatically.
          </p>
        </>
      )}
    </div>
  );
}
