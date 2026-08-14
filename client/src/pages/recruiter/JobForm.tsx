// Job Form (create + edit) — 🧑‍💼 (pages-and-dataflow.md §11).
//
// Rules: 7.1 disabled-until-valid WITH visible reasons · 7.2 inline live
// validation (RHF + Zod, mode "onChange") · 7.3 character count on the
// description · 7.6 forgiving salary input ("6L", "6,00,000", "600000").

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCreateJob, useJob, useUpdateJob } from "../../hooks/useJobs";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import {
  Button,
  Card,
  PageHeader,
  SelectField,
  Skeleton,
  StateWrapper,
  TextAreaField,
  TextField,
  humanizeError,
} from "../../components/ui";
import { ArrowLeftIcon } from "../../components/ui/icons";
import {
  DESCRIPTION_MAX,
  jobSchema,
  type JobFormValues,
} from "../../lib/validation/jobSchema";
import { compactINR, parseSalary } from "../../lib/utils/format";
import { JOB_TYPE_LABEL, type JobType } from "../../types";

const TYPE_OPTIONS = (Object.keys(JOB_TYPE_LABEL) as JobType[]).map((t) => ({
  value: t,
  label: JOB_TYPE_LABEL[t],
}));

const STATUS_OPTIONS = [
  { value: "published", label: "Published — visible to candidates" },
  { value: "draft", label: "Draft — only you can see it" },
  { value: "closed", label: "Closed — no new applications" },
];

export default function JobForm() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();

  const existing = useJob(isEdit ? id : undefined);
  const createJob = useCreateJob(user?.id ?? "");
  const updateJob = useUpdateJob(user?.id ?? "");

  // Salary lives in local state as free text so the user can type "6L", and is
  // normalized into the RHF numeric fields on every change (Rule 7.6).
  const [minText, setMinText] = useState("");
  const [maxText, setMaxText] = useState("");

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isValid, isSubmitting },
  } = useForm<JobFormValues>({
    resolver: zodResolver(jobSchema),
    mode: "onChange",
    defaultValues: {
      title: "",
      description: "",
      location: "",
      type: "full-time",
      salaryMin: 0,
      salaryMax: 0,
      status: "published",
    },
  });

  const description = watch("description") ?? "";

  // Prefill when editing.
  useEffect(() => {
    if (!existing.data) return;
    const j = existing.data;
    reset({
      title: j.title,
      description: j.description,
      location: j.location,
      type: j.type,
      salaryMin: j.salaryMin,
      salaryMax: j.salaryMax,
      status: j.status,
    });
    setMinText(String(j.salaryMin));
    setMaxText(String(j.salaryMax));
  }, [existing.data, reset]);

  const onSalaryChange = (
    raw: string,
    field: "salaryMin" | "salaryMax",
    setText: (v: string) => void
  ) => {
    setText(raw);
    const parsed = parseSalary(raw);
    setValue(field, parsed ?? Number.NaN, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const onSubmit = handleSubmit(async (values) => {
    try {
      if (isEdit && id) {
        await updateJob.mutateAsync({ id, input: values });
        toast.success("Job updated", `"${values.title}" has been saved.`);
      } else {
        await createJob.mutateAsync(values);
        toast.success(
          values.status === "draft" ? "Draft saved" : "Job published",
          values.status === "draft"
            ? "Only you can see it until you publish."
            : "Candidates can now find and apply to it."
        );
      }
      navigate("/recruiter/jobs");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  });

  // Rule 7.1: list exactly what still needs attention.
  const missing = Object.entries(errors)
    .map(([key]) => key)
    .filter(Boolean);

  const form = (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <Card className="flex flex-col gap-4">
        <TextField
          label="Job title"
          required
          placeholder="e.g. Senior React Engineer"
          error={errors.title?.message}
          {...register("title")}
        />

        <TextAreaField
          label="Description"
          required
          rows={8}
          placeholder="Describe the role, the team, and what success looks like…"
          error={errors.description?.message}
          count={{ value: description.length, max: DESCRIPTION_MAX }}
          hint="Candidates read this first — be specific."
          {...register("description")}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Location"
            required
            placeholder="e.g. Bengaluru, India or Remote (India)"
            error={errors.location?.message}
            {...register("location")}
          />
          <SelectField
            label="Employment type"
            required
            options={TYPE_OPTIONS}
            error={errors.type?.message}
            {...register("type")}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Minimum salary"
            required
            inputMode="numeric"
            placeholder="e.g. 6L or 600000"
            value={minText}
            onChange={(e) =>
              onSalaryChange(e.target.value, "salaryMin", setMinText)
            }
            error={errors.salaryMin?.message}
            hint={
              parseSalary(minText)
                ? `= ${compactINR(parseSalary(minText) as number)} per year`
                : "Type it however you like — 6L, 6,00,000 or 600000."
            }
          />
          <TextField
            label="Maximum salary"
            required
            inputMode="numeric"
            placeholder="e.g. 12L or 1200000"
            value={maxText}
            onChange={(e) =>
              onSalaryChange(e.target.value, "salaryMax", setMaxText)
            }
            error={errors.salaryMax?.message}
            hint={
              parseSalary(maxText)
                ? `= ${compactINR(parseSalary(maxText) as number)} per year`
                : "Must be at least the minimum."
            }
          />
        </div>

        <SelectField
          label="Visibility"
          options={STATUS_OPTIONS}
          error={errors.status?.message}
          {...register("status")}
        />
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-[var(--ink-muted)]">
          {missing.length > 0
            ? `${missing.length} ${missing.length === 1 ? "field needs" : "fields need"} attention before you can save.`
            : "Everything looks good."}
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button
            type="button"
            variant="secondary"
            onClick={() => navigate("/recruiter/jobs")}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={!isValid}
            loading={isSubmitting || createJob.isPending || updateJob.isPending}
          >
            {isEdit ? "Save changes" : "Publish job"}
          </Button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        title={isEdit ? "Edit job" : "Post a job"}
        description={
          isEdit
            ? "Update this posting. Candidates see changes immediately."
            : "Fill in the details and publish — candidates can apply right away."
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
      />

      {isEdit ? (
        <StateWrapper
          isLoading={existing.isLoading}
          isError={existing.isError}
          error={existing.error}
          data={existing.data}
          isEmpty={() => false}
          onRetry={() => existing.refetch()}
          loading={
            <Card className="flex flex-col gap-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-11 w-full" />
              ))}
              <Skeleton className="h-32 w-full" />
            </Card>
          }
          empty={null}
        >
          {() => form}
        </StateWrapper>
      ) : (
        form
      )}
    </div>
  );
}
