// Candidate Evaluation Panel — 🧑‍💼 (pages-and-dataflow.md §13).
//
// Opens as a modal/sheet from a Kanban card: candidate info, resume, score +
// note form, and the history of prior evaluations. The resume block owns its
// own loading/error (Rule 1), and the history section is independent of the
// form so a failed fetch never blocks scoring.

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAddEvaluation, useEvaluations } from "../../hooks/useEvaluations";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import {
  Avatar,
  Button,
  Modal,
  ScoreBadge,
  Skeleton,
  StageBadge,
  TextAreaField,
  humanizeError,
} from "../../components/ui";
import { DownloadIcon, FileTextIcon, MailIcon } from "../../components/ui/icons";
import {
  evaluationSchema,
  type EvaluationFormValues,
} from "../../lib/validation/formSchemas";
import { formatDateTime, formatFileSize } from "../../lib/utils/format";
import type { Application, Stage } from "../../types";
import { NOTE_MAX_LENGTH, STAGE_LABEL, STAGE_ORDER } from "../../types";

interface EvaluationPanelProps {
  app: Application | null;
  jobId: string;
  open: boolean;
  onClose: () => void;
  /** Explicit stage move — the keyboard/no-drag path to the same action. */
  onStageChange: (app: Application, stage: Stage) => void;
}

export function EvaluationPanel({
  app,
  jobId,
  open,
  onClose,
  onStageChange,
}: EvaluationPanelProps) {
  const user = useSessionStore((s) => s.user);
  const history = useEvaluations(app?.id);
  const addEvaluation = useAddEvaluation(
    user?.id ?? "",
    user?.name ?? "",
    jobId
  );

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isValid },
  } = useForm<EvaluationFormValues>({
    resolver: zodResolver(evaluationSchema),
    mode: "onChange",
    defaultValues: { score: 7, note: "" },
  });

  const note = watch("note") ?? "";
  const score = watch("score") ?? 7;

  // Reset the form whenever a different candidate is opened.
  useEffect(() => {
    if (app) reset({ score: 7, note: "" });
  }, [app?.id, app, reset]);

  const onSubmit = handleSubmit(async (values) => {
    if (!app) return;
    try {
      await addEvaluation.mutateAsync({
        applicationId: app.id,
        score: values.score,
        note: values.note,
        stage: app.stage,
      });
      toast.success(
        "Evaluation saved",
        `${app.candidateName} scored ${values.score}/10.`
      );
      reset({ score: 7, note: "" });
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  });

  if (!app) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={app.candidateName}
      description={app.candidateEmail}
      size="lg"
    >
      <div className="flex flex-col gap-6">
        {/* ---- Candidate summary ---- */}
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={app.candidateName} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-2)]">
              <MailIcon size={14} aria-hidden />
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

        {/* ---- Explicit stage control (keyboard-friendly alternative to drag) ---- */}
        <div className="glass-subtle flex flex-col gap-2 p-4">
          <label
            htmlFor="stage-select"
            className="text-sm font-medium text-[var(--ink)]"
          >
            Pipeline stage
          </label>
          <select
            id="stage-select"
            className="hl-select"
            value={app.stage}
            onChange={(e) => onStageChange(app, e.target.value as Stage)}
          >
            {STAGE_ORDER.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABEL[s]}
              </option>
            ))}
          </select>
          <p className="text-xs text-[var(--ink-muted)]">
            Moving a candidate notifies them automatically.
          </p>
        </div>

        {/* ---- Resume (own state — Rule 1) ---- */}
        <section>
          <h3 className="mb-2 text-sm font-semibold text-[var(--ink)]">
            Resume
          </h3>
          {app.resume ? (
            <div className="glass-subtle flex flex-wrap items-center gap-3 p-4">
              <span
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl"
                style={{ background: "var(--role-soft)", color: "var(--role)" }}
                aria-hidden
              >
                <FileTextIcon size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--ink)]">
                  {app.resume.fileName}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  {formatFileSize(app.resume.sizeBytes)}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<DownloadIcon size={15} />}
                onClick={() =>
                  toast.info(
                    "Resume download is a backend feature",
                    "In the backend phase this opens a presigned Cloudflare R2 link."
                  )
                }
              >
                Download
              </Button>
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
        <section>
          <h3 className="mb-3 text-sm font-semibold text-[var(--ink)]">
            Add an evaluation
          </h3>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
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
                className="w-full accent-[var(--role)]"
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

            <TextAreaField
              label="Note"
              required
              rows={4}
              placeholder="What stood out? What are your concerns?"
              error={errors.note?.message}
              count={{ value: note.length, max: NOTE_MAX_LENGTH }}
              hint="Recorded against this stage so decisions stay traceable."
              {...register("note")}
            />

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                disabled={!isValid}
                loading={addEvaluation.isPending}
              >
                Save evaluation
              </Button>
              {!isValid && (
                <p className="text-xs text-[var(--ink-muted)]">
                  Add a note of at least 10 characters to save.
                </p>
              )}
            </div>
          </form>
        </section>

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
              No evaluations yet — yours will be the first.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {history.data.map((ev) => (
                <li key={ev.id} className="glass-subtle p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <ScoreBadge score={ev.score} />
                      <StageBadge stage={ev.stage} size="sm" />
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
  );
}
