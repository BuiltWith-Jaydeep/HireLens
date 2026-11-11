// Manage Jobs — 🧑‍💼 (pages-and-dataflow.md §11).
//
// The recruiter's postings with their pipeline, capacity (confirmed of
// vacancies) and status. Closing is a deliberate, confirmed action that asks
// an admin to finalize it (status "Closing — awaiting admin"); the recruiter
// can withdraw that request. Reaching the vacancies never closes a job.

import { usePrefetcher } from "../../lib/prefetch";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useCancelJobClose, useRecruiterJobs, useRequestJobClose } from "../../hooks/useJobs";
import { useRecruiterApplications } from "../../hooks/useApplications";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import {
  Button,
  CapacityMeter,
  ConfirmModal,
  DataTable,
  EmptyState,
  ErrorState,
  JobStatusBadge,
  PageHeader,
  Skeleton,
  SkeletonTable,
  StateWrapper,
  humanizeError,
  type Column,
} from "../../components/ui";
import { BriefcaseIcon, PlusIcon } from "../../components/ui/icons";
import { CloseRequestModal } from "../../features/jobs/CloseRequestModal";
import { capacity } from "@shared/pipeline";
import { formatSalaryRange, timeAgo } from "../../lib/utils/format";
import type { Job, ProgressBucket } from "@shared/types";
import { BUCKET_LABEL, JOB_TYPE_LABEL, bucketOf } from "@shared/types";

export default function ManageJobs() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const warm = usePrefetcher();
  const jobs = useRecruiterJobs(user?.id);
  const apps = useRecruiterApplications(user?.id);
  const requestClose = useRequestJobClose();
  const cancelClose = useCancelJobClose();

  const [closing, setClosing] = useState<Job | null>(null);

  // Filters live in the URL so the dashboard's KPI tiles can land here:
  // ?status=published | open (published or waiting to be closed) and
  // ?progress=applied | in-progress | final (jobs with someone at that progress).
  const [params, setParams] = useSearchParams();
  const rawStatus = params.get("status");
  const statusFilter = rawStatus === "published" || rawStatus === "open" ? rawStatus : null;
  const rawProgress = params.get("progress");
  const progressFilter: ProgressBucket | null =
    rawProgress === "applied" || rawProgress === "in-progress" || rawProgress === "final" ? rawProgress : null;
  const clearFilters = () => setParams({}, { replace: true });

  // Applicants and capacity come from the applications request. While it is
  // loading or failed they are UNKNOWN, not zero (audit CL-005): the cells show
  // a placeholder / a dash and the close dialog leaves the meter out.
  const stageIdsFor = (jobId: string) =>
    apps.data?.filter((a) => a.jobId === jobId).map((a) => a.stageId) ?? [];
  const capFor = (job: Job) => capacity(job, stageIdsFor(job.id));
  const countsKnown = apps.data !== undefined;
  const unknownCell = apps.isError ? (
    <span className="text-[var(--ink-muted)]" title="Couldn't load the applicant counts">
      —
    </span>
  ) : (
    <Skeleton className="ml-auto h-4 w-10" />
  );

  const confirmClose = async () => {
    if (!closing) return;
    try {
      await requestClose.mutateAsync(closing.id);
      toast.success(
        "Close requested",
        `"${closing.title}" is off the job board. An admin will finalize the close.`
      );
      setClosing(null);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  // Withdrawing re-opens the job and notifies every admin, so it asks first.
  const [reopening, setReopening] = useState<Job | null>(null);
  const withdrawRequest = (job: Job) => setReopening(job);
  const confirmWithdraw = async () => {
    const job = reopening;
    if (!job) return;
    try {
      await cancelClose.mutateAsync(job.id);
      toast.success("Close request withdrawn", `"${job.title}" is open again.`);
      setReopening(null);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  const columns: Column<Job>[] = [
    {
      key: "title",
      header: "Role",
      hideOnCard: true,
      cell: (j) => (
        <div className="min-w-0 max-w-[18rem]">
          <p className="truncate font-medium text-[var(--ink)]">{j.title}</p>
          <p className="truncate text-xs text-[var(--ink-muted)]">
            {j.location} · {JOB_TYPE_LABEL[j.type]} · {j.pipeline.length} stages
          </p>
        </div>
      ),
    },
    {
      key: "salary",
      header: "Salary",
      // Laptop widths: Salary and Posted drop out so Actions stay on one line (final check).
      className: "hidden 2xl:table-cell",
      cell: (j) => (
        <span className="whitespace-nowrap text-[var(--ink-2)]">
          {formatSalaryRange(j.salaryMin, j.salaryMax)}
        </span>
      ),
    },
    {
      key: "applicants",
      header: "Applicants",
      align: "right",
      cell: (j) =>
        countsKnown ? (
          <span className="font-medium tabular-nums text-[var(--ink)]">
            {stageIdsFor(j.id).length}
          </span>
        ) : (
          unknownCell
        ),
    },
    {
      key: "capacity",
      header: "Capacity",
      cell: (j) => {
        if (!countsKnown) return unknownCell;
        const c = capFor(j);
        return <CapacityMeter confirmed={c.confirmed} vacancies={c.vacancies} compact className="w-40" />;
      },
    },
    {
      key: "posted",
      header: "Posted",
      className: "hidden 2xl:table-cell",
      cell: (j) => (
        <span className="whitespace-nowrap text-[var(--ink-2)]">{timeAgo(j.createdAt)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (j) => <JobStatusBadge status={j.status} size="sm" />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (j) => (
        <div
          className="flex flex-wrap justify-end gap-2 sm:flex-nowrap"
          // Stop the row's click handler from firing when an action is used.
          onClick={(e) => e.stopPropagation()}
        >
          <Button size="sm" variant="secondary" onClick={() => navigate(`/recruiter/jobs/${j.id}/board`)} {...warm(`/recruiter/jobs/${j.id}/board`)}>
            Board
          </Button>
          {j.status !== "closed" && (
            <Button size="sm" variant="ghost" onClick={() => navigate(`/recruiter/jobs/${j.id}/edit`)}>
              Edit
            </Button>
          )}
          {j.status === "published" && (
            <Button size="sm" variant="ghost" onClick={() => setClosing(j)}>
              Close
            </Button>
          )}
          {j.status === "closing" && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => withdrawRequest(j)}
              loading={cancelClose.isPending && cancelClose.variables === j.id}
            >
              Withdraw close
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Manage jobs"
        description="Your postings, their pipelines and how close each is to its hiring target."
        action={
          <Button onClick={() => navigate("/recruiter/jobs/new")} leftIcon={<PlusIcon size={16} />}>
            Post a job
          </Button>
        }
      />

      <StateWrapper
        isLoading={jobs.isLoading}
        isError={jobs.isError}
        error={jobs.error}
        data={jobs.data}
        onRetry={() => jobs.refetch()}
        loading={<SkeletonTable rows={5} />}
        empty={
          <EmptyState
            icon={<BriefcaseIcon size={24} />}
            title="You haven't posted any jobs yet"
            description="Your postings will show up here with their status, pipeline and hiring progress."
            action={{ label: "Post your first job", onClick: () => navigate("/recruiter/jobs/new") }}
          />
        }
      >
        {(all) => {
          // While the applicants are still loading the progress filter can't
          // be applied yet: the jobs show, and the strip says it is counting.
          const bucketsOf = (jobId: string) =>
            new Set((apps.data ?? []).filter((a) => a.jobId === jobId).map((a) => bucketOf(a.stage.kind)));
          const rows = all
            .filter((j) => (statusFilter === "published" ? j.status === "published" : statusFilter === "open" ? j.status === "published" || j.status === "closing" : true))
            .filter((j) => (progressFilter && countsKnown ? bucketsOf(j.id).has(progressFilter) : true));
          const filterText = [
            statusFilter === "published" ? "open jobs" : statusFilter === "open" ? "jobs that are open or waiting to be closed" : null,
            progressFilter ? `jobs with someone at "${BUCKET_LABEL[progressFilter]}"` : null,
          ]
            .filter(Boolean)
            .join(", ");
          return (
          <div className="flex flex-col gap-4">
            {filterText && (
              <div className="glass-subtle flex flex-wrap items-center justify-between gap-2 r-md px-4 py-3 text-sm text-[var(--ink)]">
                <span>
                  Showing <strong>{filterText}</strong>
                  {progressFilter && !countsKnown ? " — counting applicants…" : ` — ${rows.length} of ${all.length}`}
                </span>
                <Button size="sm" variant="ghost" onClick={clearFilters}>
                  Show all jobs
                </Button>
              </div>
            )}
            {/* Rule 1: the jobs still show; only the counts say they're missing. */}
            {apps.isError && (
              <ErrorState error={apps.error} onRetry={() => apps.refetch()} compact />
            )}
            {filterText && rows.length === 0 ? (
              <EmptyState
                icon={<BriefcaseIcon size={24} />}
                title="No jobs match this filter"
                description="Nothing is at that point right now. Show all jobs to see everything you've posted."
                action={{ label: "Show all jobs", onClick: clearFilters }}
              />
            ) : (
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(j) => j.id}
              caption="Your job postings"
              cardTitle={(j) => (
                <div>
                  <p className="truncate">{j.title}</p>
                  <p className="truncate text-xs font-normal text-[var(--ink-muted)]">
                    {j.location} · {JOB_TYPE_LABEL[j.type]} · {j.pipeline.length} stages
                  </p>
                </div>
              )}
            />
            )}
          </div>
          );
        }}
      </StateWrapper>

      {closing && (
        <CloseRequestModal
          open
          jobTitle={closing.title}
          capacity={countsKnown ? capFor(closing) : null}
          loading={requestClose.isPending}
          onCancel={() => setClosing(null)}
          onConfirm={confirmClose}
        />
      )}

      <ConfirmModal
        open={reopening !== null}
        onClose={() => setReopening(null)}
        onConfirm={confirmWithdraw}
        title="Withdraw the close request?"
        description={`"${reopening?.title ?? ""}" goes back on the job board and accepts applications again. The admins will be notified.`}
        confirmLabel="Withdraw request"
        cancelLabel="Keep closing"
        loading={cancelClose.isPending}
      />
    </div>
  );
}
