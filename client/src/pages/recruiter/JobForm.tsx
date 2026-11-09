// Job Form (create + edit) — 🧑‍💼 (pages-and-dataflow.md §11).
//
// One page, four numbered sections, and a sticky summary rail:
//   1 Basics · 2 About the role · 3 Pay & openings · 4 Hiring pipeline
// The rail shows what's still missing (Rule 7.1), a live pipeline preview and
// the save actions. UML 3.2.4: "Save as draft" needs only a title; "Publish"
// needs the full form. Salary is optional.
//
// Rules: 7.1 disabled-until-valid WITH visible reasons · 7.2 inline live
// validation (RHF + Zod, mode "onChange") · 7.3 character count on the
// description · 7.6 forgiving salary input ("6L", "6,00,000", "600000").

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCreateJob, useJob, useUpdateJob } from "../../hooks/useJobs";
import { useApplications } from "../../hooks/useApplications";
import { useExamResults } from "../../hooks/useExams";
import { usePipelineTemplates } from "../../hooks/usePlatform";
import { useUnsavedWork } from "../../hooks/usePalette";
import { useFormDraft } from "../../hooks/useFormDraft";
import { removeDraft } from "../../lib/drafts";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import {
  Button,
  Card,
  ConfirmModal,
  DraftNotice,
  EmptyState,
  PageHeader,
  SelectField,
  Skeleton,
  StateWrapper,
  TextAreaField,
  TextField,
  humanizeError,
} from "../../components/ui";
import {
  ArrowLeftIcon,
  BriefcaseIcon,
  CheckCircleIcon,
  InfoIcon,
  SaveIcon,
  SendIcon,
  WarningIcon,
} from "../../components/ui/icons";
import { pick } from "../../lib/utils/pick";
import { ListEditor } from "../../features/jobs/ListEditor";
import { PipelineBuilder, PipelinePreview } from "../../features/jobs/PipelineBuilder";
import { RemoveStagesDialog } from "../../features/jobs/RemoveStagesDialog";
import { SaveTemplateModal } from "../../features/jobs/SaveTemplateModal";
import {
  DESCRIPTION_MAX,
  draftTitleSchema,
  jobSchema,
  type JobFormValues,
} from "@shared/validation/jobSchema";
import {
  buildPipeline,
  defaultTemplate,
  FINAL_STAGE_ID,
  occupiedRemovedStages,
  pipelineFromTemplate,
  validatePipeline,
} from "@shared/pipeline";
import { compactINR, formatSalaryInput, parseSalary } from "../../lib/utils/format";
import { cn } from "../../lib/utils";
import {
  JOB_TYPE_LABEL,
  type Application,
  type ExamResult,
  type Job,
  type JobInput,
  type JobType,
  type PipelineStage,
  type PipelineTemplate,
  type StageMoves,
} from "@shared/types";
import { FormUx } from "../../components/ui/FormUx";
import { FORM_MODE, reportInvalid } from "../../lib/formUx";

const TYPE_OPTIONS = (Object.keys(JOB_TYPE_LABEL) as JobType[]).map((t) => ({
  value: t,
  label: JOB_TYPE_LABEL[t],
}));

const FIELD_LABEL: Record<string, string> = {
  title: "Job title",
  company: "Company",
  description: "Description",
  responsibilities: "Responsibilities",
  requirements: "Requirements",
  location: "Location",
  type: "Employment type",
  salaryMin: "Minimum salary",
  salaryMax: "Maximum salary",
  vacancies: "Vacancies",
};

export default function JobForm() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const existing = useJob(isEdit ? id : undefined);
  const apps = useApplications(isEdit ? id : undefined);
  const results = useExamResults(isEdit ? id : undefined);
  // Templates come from the database (global + this company's own).
  const templates = usePipelineTemplates();
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const draftKey = `job:${id ?? "new"}`;

  // Unsaved-changes guard (Cancel / "Manage jobs" link, and the browser's own
  // prompt on reload or tab close). Other navigation isn't intercepted.
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const leave = () => (dirty ? setLeaving(true) : navigate("/recruiter/jobs"));
  // Ctrl+K asks "Discard?" before it leaves a form with changes (B13a).
  useUnsavedWork(dirty);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title={isEdit ? "Edit job" : "Post a job"}
        description={
          isEdit
            ? "Update this posting and its hiring pipeline."
            : "Describe the role, set how many people you need, and design the hiring pipeline for this job."
        }
        above={
          <Link
            to="/recruiter/jobs"
            onClick={(e) => {
              if (!dirty) return;
              e.preventDefault();
              setLeaving(true);
            }}
            className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--ink-2)] no-underline transition-colors hover:text-[var(--ink)]"
          >
            <ArrowLeftIcon size={16} aria-hidden />
            Manage jobs
          </Link>
        }
      />

      {isEdit ? (
        <StateWrapper
          isLoading={existing.isLoading || apps.isLoading || results.isLoading || templates.isLoading}
          isError={existing.isError || apps.isError || results.isError || templates.isError}
          error={existing.error ?? apps.error ?? results.error ?? templates.error}
          data={
            existing.data && apps.data && results.data && templates.data
              ? { job: existing.data, apps: apps.data, results: results.data, templates: templates.data }
              : undefined
          }
          isEmpty={() => false}
          onRetry={() => {
            if (existing.isError) void existing.refetch();
            if (apps.isError) void apps.refetch();
            if (results.isError) void results.refetch();
            if (templates.isError) void templates.refetch();
          }}
          loading={<FormSkeleton />}
          empty={null}
        >
          {({ job, apps: rows, results: examRows, templates: list }) =>
            job.status === "closed" ? (
              <EmptyState
                icon={<BriefcaseIcon size={24} />}
                title="This job is closed"
                description="Closed jobs can't be edited. Post a new job if you're hiring for this role again."
              />
            ) : (
              <JobFormBody
                key={job.id}
                job={job}
                apps={rows}
                examResults={examRows}
                templates={list}
                onDirtyChange={setDirty}
                draftKey={draftKey}
                onLeave={leave}
              />
            )
          }
        </StateWrapper>
      ) : (
        <StateWrapper
          isLoading={templates.isLoading}
          isError={templates.isError}
          error={templates.error}
          data={templates.data}
          isEmpty={() => false}
          onRetry={() => templates.refetch()}
          loading={<FormSkeleton />}
          empty={null}
        >
          {(list) => <JobFormBody templates={list} onDirtyChange={setDirty} draftKey={draftKey} onLeave={leave} />}
        </StateWrapper>
      )}

      <ConfirmModal
        open={leaving}
        onClose={() => setLeaving(false)}
        onConfirm={() => {
          setLeaving(false);
          setDirty(false);
          if (user) removeDraft(user.id, draftKey);
          navigate("/recruiter/jobs");
        }}
        title="Discard your changes?"
        description="You have unsaved changes to this job. If you leave now, they'll be lost."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
      />
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <Card className="flex flex-col gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
        <Skeleton className="h-32 w-full" />
      </Card>
      <Card>
        <Skeleton className="h-48 w-full" />
      </Card>
    </div>
  );
}

function JobFormBody({
  job,
  apps = [],
  examResults = [],
  templates,
  onDirtyChange,
  draftKey,
  onLeave,
}: {
  job?: Job;
  apps?: Application[];
  examResults?: ExamResult[];
  templates: PipelineTemplate[];
  onDirtyChange: (dirty: boolean) => void;
  /** Where this form's local draft is kept (Phase 3). */
  draftKey: string;
  /** Cancel: leaves, asking first when there are unsaved changes. */
  onLeave: () => void;
}) {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const createJob = useCreateJob();
  const updateJob = useUpdateJob();

  const [minText, setMinText] = useState(job?.salaryMin != null ? formatSalaryInput(job.salaryMin) : "");
  const [maxText, setMaxText] = useState(job?.salaryMax != null ? formatSalaryInput(job.salaryMax) : "");
  const [pipeline, setPipeline] = useState<PipelineStage[]>(() => {
    if (job) return job.pipeline;
    const start = defaultTemplate(templates);
    return start ? pipelineFromTemplate(start) : buildPipeline(["Applied", "Hired"]);
  });
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [pendingEdit, setPendingEdit] = useState<{
    input: Partial<JobInput>;
    removed: { stageId: string; name: string; count: number }[];
  } | null>(null);
  const [pipelineTouched, setPipelineTouched] = useState(false);
  const [savingAs, setSavingAs] = useState<JobInput["status"] | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    trigger,
    watch,
    reset,
    formState: { errors, isDirty },
  } = useForm<JobFormValues>({
    resolver: zodResolver(jobSchema),
    ...FORM_MODE,
    defaultValues: {
      title: job?.title ?? "",
      // Display only: the API sets the job's company from the recruiter's
      // company and ignores this field (S12).
      company: job?.company ?? user?.company ?? "",
      description: job?.description ?? "",
      responsibilities: job?.responsibilities ?? [],
      requirements: job?.requirements ?? [],
      location: job?.location ?? "",
      type: job?.type ?? "full-time",
      salaryMin: job?.salaryMin ?? null,
      salaryMax: job?.salaryMax ?? null,
      vacancies: job?.vacancies ?? 1,
    },
  });

  const [initialPipeline] = useState(pipeline);
  const dirty = isDirty || pipeline !== initialPipeline;
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const values = watch();

  // Typed work survives a failed save, a reload or a closed tab. The pipeline is kept for a NEW job
  // only: on an edit it is tied to the stages the applicants are in, so it is never put back.
  const draft = useFormDraft({
    key: draftKey,
    value: { form: values, minText, maxText, pipeline: job ? undefined : pipeline },
    dirty,
    apply: (d) => {
      reset({ ...getValues(), ...d.form }, { keepDefaultValues: true });
      setMinText(d.minText);
      setMaxText(d.maxText);
      if (d.pipeline) setPipeline(d.pipeline);
    },
    reset: () => {
      reset();
      setMinText(job?.salaryMin != null ? formatSalaryInput(job.salaryMin) : "");
      setMaxText(job?.salaryMax != null ? formatSalaryInput(job.salaryMax) : "");
      setPipeline(initialPipeline);
    },
  });
  const responsibilities = values.responsibilities ?? [];
  const requirements = values.requirements ?? [];

  // Everything the rail needs is derived from the live values.
  const parsed = jobSchema.safeParse(values);
  const missing = parsed.success
    ? []
    : [...new Set(parsed.error.issues.map((i) => String(i.path[0])))];
  const pipelineIssues = validatePipeline(pipeline);
  const shownPipelineIssues = pipelineTouched || job ? pipelineIssues : pipelineIssues.filter((i) => i.stageId === null);
  const pipelineOk = pipelineIssues.length === 0;
  const titleOk = draftTitleSchema.safeParse(values.title).success;
  const listError = (field: "responsibilities" | "requirements") =>
    parsed.success ? undefined : parsed.error.issues.find((i) => i.path[0] === field)?.message;

  const occupancy = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of apps) map[a.stageId] = (map[a.stageId] ?? 0) + 1;
    return map;
  }, [apps]);
  const resultCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of examResults) map[r.stageId] = (map[r.stageId] ?? 0) + 1;
    return map;
  }, [examResults]);
  const confirmed = occupancy[FINAL_STAGE_ID] ?? 0;
  const vacancies = Number.isFinite(values.vacancies) ? values.vacancies : 0;
  const belowConfirmed = Boolean(job) && vacancies > 0 && vacancies < confirmed;

  const isDraft = !job || job.status === "draft";
  const busy = createJob.isPending || updateJob.isPending;

  const onSalaryChange = (
    raw: string,
    field: "salaryMin" | "salaryMax",
    setText: (v: string) => void
  ) => {
    setText(raw);
    const parsedSalary = raw.trim() === "" ? null : (parseSalary(raw) ?? Number.NaN);
    setValue(field, parsedSalary, { shouldValidate: true, shouldDirty: true });
    // Re-check the pair so "max ≥ min" updates as either side changes.
    trigger(field === "salaryMin" ? "salaryMax" : "salaryMin");
  };

  // Polish the visible text to a clean Indian-grouped number once the user is
  // done typing (BUG-012); the parsed number driving form state is untouched.
  const onSalaryBlur = (text: string, setText: (v: string) => void) => {
    const parsed = parseSalary(text);
    if (parsed != null) setText(formatSalaryInput(parsed));
  };

  const toInput = (v: JobFormValues, status: JobInput["status"]): JobInput => ({
    title: v.title.trim(),
    company: v.company.trim(),
    description: v.description,
    responsibilities: v.responsibilities.map((s) => s.trim()).filter(Boolean),
    requirements: v.requirements.map((s) => s.trim()).filter(Boolean),
    location: v.location.trim(),
    type: v.type,
    salaryMin: Number.isFinite(v.salaryMin) ? v.salaryMin : null,
    salaryMax: Number.isFinite(v.salaryMax) ? v.salaryMax : null,
    vacancies: Number.isFinite(v.vacancies) && v.vacancies >= 1 ? v.vacancies : 1,
    pipeline,
    status,
  });

  const save = async (input: JobInput, moves?: StageMoves) => {
    setSavingAs(input.status);
    try {
      if (job) {
        await updateJob.mutateAsync({ id: job.id, input, stageMoves: moves });
        toast.success(
          job.status === "draft" && input.status === "published" ? "Job published" : "Job updated",
          `"${input.title}" has been saved.`
        );
      } else {
        await createJob.mutateAsync(input);
        toast.success(
          input.status === "draft" ? "Draft saved" : "Job published",
          input.status === "draft"
            ? "Only you can see it until you publish."
            : "Candidates can now find and apply to it."
        );
      }
      draft.clear();
      onDirtyChange(false);
      navigate("/recruiter/jobs");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    } finally {
      setSavingAs(null);
    }
  };

  /** Edits that remove occupied stages go through the move dialog first. */
  const submit = (input: JobInput) => {
    setPipelineTouched(true);
    if (!pipelineOk) {
      toast.error("Fix the hiring pipeline first", pipelineIssues[0].message);
      return;
    }
    if (job) {
      const removed = occupiedRemovedStages(
        job.pipeline,
        pipeline,
        apps.map((a) => a.stageId)
      );
      if (removed.length) {
        setPendingEdit({ input, removed });
        return;
      }
    }
    void save(input);
  };

  const onPublish = handleSubmit(
    (v) => submit(toInput(v, "published")),
    reportInvalid
  );

  const onSaveDraft = async () => {
    const ok = await trigger("title");
    if (!ok) return;
    if (minText.trim() !== "" && parseSalary(minText) == null) {
      toast.error("Fix the minimum salary first", "Couldn't read that as a number — try 6L, 6,00,000 or 600000.");
      return;
    }
    if (maxText.trim() !== "" && parseSalary(maxText) == null) {
      toast.error("Fix the maximum salary first", "Couldn't read that as a number — try 6L, 6,00,000 or 600000.");
      return;
    }
    const v = getValues();
    if (!Number.isFinite(v.vacancies) || v.vacancies < 1) {
      toast.error("Fix vacancies first", "Enter how many people you need to hire for this role.");
      return;
    }
    submit(toInput(v, "draft"));
  };

  const checklist: { label: string; done: boolean }[] = [
    { label: "Title", done: !missing.includes("title") },
    { label: "Company & location", done: !missing.includes("company") && !missing.includes("location") },
    { label: "Description (40+ characters)", done: !missing.includes("description") },
    { label: "Vacancies", done: !missing.includes("vacancies") },
    { label: "Salary (optional)", done: !missing.includes("salaryMin") && !missing.includes("salaryMax") },
    { label: "Hiring pipeline", done: pipelineOk },
  ];
  const canPublish = parsed.success && pipelineOk;
  const remaining = checklist.filter((c) => !c.done).length;

  const actions = (
    <div className="flex flex-col gap-2">
      {isDraft ? (
        <>
          <Button
            type="button"
            onClick={onPublish}
            disabled={!canPublish || busy}
            loading={busy && savingAs === "published"}
            leftIcon={<SendIcon size={16} />}
            fullWidth
          >
            Publish job
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={onSaveDraft}
            disabled={!titleOk || busy}
            loading={busy && savingAs === "draft"}
            leftIcon={<SaveIcon size={16} />}
            fullWidth
          >
            {job ? "Save draft" : "Save as draft"}
          </Button>
        </>
      ) : (
        <Button
          type="button"
          onClick={onPublish}
          disabled={!canPublish || busy}
          loading={busy}
          leftIcon={<SaveIcon size={16} />}
          fullWidth
        >
          Save changes
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        onClick={onLeave}
        disabled={busy}
        fullWidth
      >
        Cancel
      </Button>
    </div>
  );

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <FormUx errors={errors}>
        <form onSubmit={(e) => e.preventDefault()} noValidate className="flex min-w-0 flex-col gap-6">
          <DraftNotice draft={draft} className="" />
          {/* ---- 1. Basics ---- */}
          <FormSection n={1} title="Basics" description="What candidates see first on the job board.">
            <TextField
              label="Job title"
              required
              placeholder="e.g. Senior React Engineer"
              error={errors.title?.message}
              {...register("title")}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Company"
                required
                readOnly
                aria-readonly="true"
                error={errors.company?.message}
                hint="Your company on HireLens. Only your company's admin can change its name."
                {...register("company")}
              />
              <TextField
                label="Location"
                required
                placeholder="e.g. Bengaluru, India or Remote (India)"
                error={errors.location?.message}
                {...register("location")}
              />
            </div>
            <SelectField
              label="Employment type"
              required
              options={TYPE_OPTIONS}
              error={errors.type?.message}
              {...pick({ watch, setValue }, "type")}
            />
          </FormSection>

          {/* ---- 2. About the role ---- */}
          <FormSection n={2} title="About the role" description="Be specific — candidates read this before applying.">
            <TextAreaField
              label="Description"
              required
              rows={7}
              spellCheck
              placeholder="Describe the role, the team, and what success looks like…"
              error={errors.description?.message}
              count={{ value: (values.description ?? "").length, max: DESCRIPTION_MAX }}
              {...register("description")}
            />
            <ListEditor
              label="Responsibilities"
              placeholder="e.g. Build and ship React components — press Enter to add"
              hint="Optional"
              value={responsibilities}
              onChange={(next) => setValue("responsibilities", next, { shouldValidate: true, shouldDirty: true })}
              error={listError("responsibilities")}
            />
            <ListEditor
              label="Requirements"
              placeholder="e.g. 3+ years with TypeScript — press Enter to add"
              hint="Optional · also used by the AI match score"
              value={requirements}
              onChange={(next) => setValue("requirements", next, { shouldValidate: true, shouldDirty: true })}
              error={listError("requirements")}
            />
          </FormSection>

          {/* ---- 3. Pay & openings ---- */}
          <FormSection n={3} title="Pay & openings" description="Salary is optional. Vacancies drive the capacity alert.">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Minimum salary"
                numeric="money"
                placeholder="e.g. 6L or 600000"
                value={minText}
                onChange={(e) => onSalaryChange(e.target.value, "salaryMin", setMinText)}
                onBlur={() => onSalaryBlur(minText, setMinText)}
                error={errors.salaryMin?.message}
                hint={
                  parseSalary(minText) != null
                    ? `= ${compactINR(parseSalary(minText) as number)} per year`
                    : "Optional — 6L, 6,00,000 or 600000 all work."
                }
              />
              <TextField
                label="Maximum salary"
                numeric="money"
                placeholder="e.g. 12L or 1200000"
                value={maxText}
                onChange={(e) => onSalaryChange(e.target.value, "salaryMax", setMaxText)}
                onBlur={() => onSalaryBlur(maxText, setMaxText)}
                error={errors.salaryMax?.message}
                hint={
                  parseSalary(maxText) != null
                    ? `= ${compactINR(parseSalary(maxText) as number)} per year`
                    : "Optional — must be at least the minimum."
                }
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Vacancies"
                required
                numeric="int"
                maxLength={4}
                error={errors.vacancies?.message}
                hint="How many people you need to hire for this role."
                {...register("vacancies", { valueAsNumber: true })}
              />
              <div
                className="glass-subtle flex items-start gap-2.5 self-start r-md p-3 text-xs text-[var(--ink-2)] sm:mt-7"
                role={belowConfirmed ? "alert" : undefined}
              >
                <span
                  className="mt-0.5 shrink-0"
                  style={{ color: belowConfirmed ? "var(--warning)" : "var(--role)" }}
                  aria-hidden
                >
                  {belowConfirmed ? <WarningIcon size={16} /> : <InfoIcon size={16} />}
                </span>
                <p>
                  {belowConfirmed
                    ? `${confirmed} candidates are already confirmed, so this job will be over capacity. You and the admins will be notified — the admin decides who stays when the job is closed.`
                    : "When the confirmed count reaches this number you and the admins get a notification. The job is never closed automatically — closing is always your decision."}
                </p>
              </div>
            </div>
          </FormSection>

          {/* ---- 4. Hiring pipeline ---- */}
          <FormSection
            n={4}
            title="Hiring pipeline"
            description="The stages candidates move through for THIS job. Your Kanban board shows exactly these columns."
          >
            <PipelineBuilder
              value={pipeline}
              templates={templates}
              onSaveTemplate={() => setSavingTemplate(true)}
              onChange={(next) => {
                setPipeline(next);
                setPipelineTouched(true);
              }}
              issues={shownPipelineIssues}
              occupancy={job ? occupancy : undefined}
              resultCounts={job ? resultCounts : undefined}
            />
          </FormSection>
        </form>
        </FormUx>

        {/* ---- Summary rail ---- */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-20" aria-label="Job summary">
          <Card className="flex flex-col gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Summary
              </p>
              <p className="mt-1 truncate text-base font-semibold text-[var(--ink)]">
                {values.title?.trim() || "Untitled role"}
              </p>
              <p className="truncate text-xs text-[var(--ink-muted)]">
                {[values.location?.trim(), JOB_TYPE_LABEL[values.type as JobType]]
                  .filter(Boolean)
                  .join(" · ") || "Location and type not set"}
              </p>
            </div>

            <ul className="flex flex-col gap-1.5" aria-label="Completion checklist">
              {checklist.map((c) => (
                <li key={c.label} className="flex items-center gap-2 text-sm">
                  <span
                    aria-hidden
                    style={{ color: c.done ? "var(--success)" : "var(--ink-muted)" }}
                  >
                    {c.done ? (
                      <CheckCircleIcon size={16} />
                    ) : (
                      <span className="block h-4 w-4 rounded-full border-2 border-current" />
                    )}
                  </span>
                  <span className={c.done ? "text-[var(--ink)]" : "text-[var(--ink-2)]"}>
                    {c.label}
                  </span>
                  <span className="sr-only">{c.done ? "done" : "still needed"}</span>
                </li>
              ))}
            </ul>

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Pipeline · {pipeline.length} stages
              </p>
              <PipelinePreview stages={pipeline} />
            </div>

            <div className="hidden lg:block">{actions}</div>

            <p className="hidden text-xs text-[var(--ink-muted)] lg:block">
              {canPublish
                ? "Everything looks good."
                : remaining > 0
                  ? `${remaining} item${remaining === 1 ? "" : "s"} left before you can ${isDraft ? "publish" : "save"}.${isDraft && titleOk ? " You can save a draft now." : ""}`
                  : ""}
            </p>
            {missing.length > 0 && (
              <p className="hidden text-xs text-[var(--ink-muted)] lg:block">
                Needs attention: {missing.map((m) => FIELD_LABEL[m] ?? m).join(", ")}.
              </p>
            )}
          </Card>
        </aside>
      </div>

      {/* ---- Mobile / tablet sticky action bar ---- */}
      <div className="fixed inset-x-0 bottom-16 z-sticky border-t border-[var(--glass-border-soft)] bg-surface-solid/85 p-3 backdrop-blur-[16px] md:bottom-0 md:pl-[88px] lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs text-[var(--ink-2)]">
            {canPublish ? "Ready to save" : `${remaining} item${remaining === 1 ? "" : "s"} left`}
          </p>
          {isDraft && (
            <Button type="button" size="sm" variant="secondary" onClick={onSaveDraft} disabled={!titleOk || busy}>
              {job ? "Save draft" : "Draft"}
            </Button>
          )}
          <Button type="button" size="sm" onClick={onPublish} disabled={!canPublish || busy} loading={busy}>
            {isDraft ? "Publish" : "Save"}
          </Button>
        </div>
      </div>
      <div className="h-16 lg:hidden" aria-hidden />

      {pendingEdit && job && (
        <RemoveStagesDialog
          open
          removed={pendingEdit.removed}
          nextPipeline={pipeline}
          loading={updateJob.isPending}
          onCancel={() => setPendingEdit(null)}
          onConfirm={(moves) => {
            const input = pendingEdit.input as JobInput;
            setPendingEdit(null);
            void save(input, moves);
          }}
        />
      )}

      {savingTemplate && (
        <SaveTemplateModal pipeline={pipeline} onClose={() => setSavingTemplate(false)} />
      )}
    </>
  );
}

function FormSection({
  n,
  title,
  description,
  children,
}: {
  n: number;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-4">
      <header className="flex items-start gap-3">
        <span
          className={cn("grid h-8 w-8 shrink-0 place-items-center r-md text-sm font-bold")}
          style={{ background: "var(--role-soft)", color: "var(--role)" }}
          aria-hidden
        >
          {n}
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[var(--ink)]">{title}</h2>
          <p className="mt-0.5 text-sm text-[var(--ink-2)]">{description}</p>
        </div>
      </header>
      {children}
    </Card>
  );
}
