// Manage Jobs — 🧑‍💼 (pages-and-dataflow.md §11).
//
// List of the recruiter's postings with edit / open-board / close actions.
// Closing a job is destructive-ish, so it goes through a confirm modal
// (rules.md Rule 6).

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useRecruiterJobs, useSetJobStatus } from "../../hooks/useJobs";
import { useRecruiterApplications } from "../../hooks/useApplications";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import {
  Button,
  ConfirmModal,
  DataTable,
  EmptyState,
  JobStatusBadge,
  PageHeader,
  SkeletonRows,
  StateWrapper,
  humanizeError,
  type Column,
} from "../../components/ui";
import { BriefcaseIcon, PlusIcon } from "../../components/ui/icons";
import { formatSalaryRange, timeAgo } from "../../lib/utils/format";
import type { Job } from "../../types";
import { JOB_TYPE_LABEL } from "../../types";

export default function ManageJobs() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const jobs = useRecruiterJobs(user?.id);
  const apps = useRecruiterApplications(user?.id);
  const setStatus = useSetJobStatus(user?.id ?? "");

  const [closing, setClosing] = useState<Job | null>(null);

  const confirmClose = async () => {
    if (!closing) return;
    try {
      await setStatus.mutateAsync({ id: closing.id, status: "closed" });
      toast.success(
        "Job closed",
        `"${closing.title}" no longer accepts applications.`
      );
      setClosing(null);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  const countFor = (jobId: string) =>
    apps.data?.filter((a) => a.jobId === jobId).length ?? 0;

  const columns: Column<Job>[] = [
    {
      key: "title",
      header: "Role",
      hideOnCard: true,
      cell: (j) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-[var(--ink)]">{j.title}</p>
          <p className="truncate text-xs text-[var(--ink-muted)]">
            {j.location} · {JOB_TYPE_LABEL[j.type]}
          </p>
        </div>
      ),
    },
    {
      key: "salary",
      header: "Salary",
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
      cell: (j) => (
        <span className="font-medium tabular-nums text-[var(--ink)]">
          {countFor(j.id)}
        </span>
      ),
    },
    {
      key: "posted",
      header: "Posted",
      cell: (j) => (
        <span className="whitespace-nowrap text-[var(--ink-2)]">
          {timeAgo(j.createdAt)}
        </span>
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
          className="flex flex-wrap justify-end gap-2"
          // Stop the row's click handler from firing when an action is used.
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigate(`/recruiter/jobs/${j.id}/board`)}
          >
            Board
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate(`/recruiter/jobs/${j.id}/edit`)}
          >
            Edit
          </Button>
          {j.status !== "closed" && (
            <Button size="sm" variant="ghost" onClick={() => setClosing(j)}>
              Close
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
        description="Create, edit and close your postings."
        action={
          <Button
            onClick={() => navigate("/recruiter/jobs/new")}
            leftIcon={<PlusIcon size={16} />}
          >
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
        loading={<SkeletonRows count={5} />}
        empty={
          <EmptyState
            icon={<BriefcaseIcon size={24} />}
            title="You haven't posted any jobs yet"
            description="Your postings will show up here with their status and applicant counts."
            action={{
              label: "Post your first job",
              onClick: () => navigate("/recruiter/jobs/new"),
            }}
          />
        }
      >
        {(rows) => (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(j) => j.id}
            caption="Your job postings"
            cardTitle={(j) => (
              <div>
                <p className="truncate">{j.title}</p>
                <p className="truncate text-xs font-normal text-[var(--ink-muted)]">
                  {j.location} · {JOB_TYPE_LABEL[j.type]}
                </p>
              </div>
            )}
          />
        )}
      </StateWrapper>

      <ConfirmModal
        open={Boolean(closing)}
        onClose={() => setClosing(null)}
        onConfirm={confirmClose}
        title="Close this job?"
        description={`"${closing?.title}" will stop accepting new applications. Candidates already in the pipeline are unaffected, and you can reopen it later by editing the job.`}
        confirmLabel="Close job"
        destructive
        loading={setStatus.isPending}
      />
    </div>
  );
}
