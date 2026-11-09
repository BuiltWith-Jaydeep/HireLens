// Admin · Job detail — 🛡️ read-only applicant pipeline (UML: View Applicant
// Pipeline, View Evaluations) plus the final close.
//
// The admin sees the job's own stages, every card, AI match scores and past
// evaluations, but can't move candidates or edit the job. When the owner has
// asked to close the job — or when the admin decides to close it directly —
// the Finalize dialog handles open applicants and any over-capacity choice.
// Exam stages show their results and stats read-only (no Import action).

import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useApplications } from "../../hooks/useApplications";
import { useJobOverview } from "../../hooks/useJobs";
import { useExamResults } from "../../hooks/useExams";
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
} from "../../components/ui";
import { ArrowLeftIcon, CopyIcon, EyeIcon, UsersIcon } from "../../components/ui/icons";
import { PipelineBoard } from "../../features/kanban/PipelineBoard";
import { BoardSearch } from "../../features/kanban/BoardSearch";
import { EvaluationPanel } from "../../features/kanban/EvaluationPanel";
import { ExamImportHistory } from "../../features/exam/ExamImportHistory";
import { usePageActions } from "../../hooks/usePalette";
import { copyJobLink } from "../../lib/utils/jobLink";
import { FinalizeCloseModal } from "../../features/admin/FinalizeCloseModal";
import { formatDate, formatSalaryRange, timeAgo } from "../../lib/utils/format";
import { JOB_TYPE_LABEL } from "@shared/types";

export default function AdminJobDetail() {
  const { id } = useParams<{ id: string }>();
  const job = useJobOverview(id);
  const apps = useApplications(id);
  const results = useExamResults(id);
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
  const published = job.data?.status === "published";
  // What Ctrl+K offers on this page (B13a) — the close stays a deliberate click.
  usePageActions(
    published && id
      ? [
          { id: "view-posting", label: "View public posting", icon: <EyeIcon size={20} />, keywords: "job board candidate view", run: () => navigate(`/jobs/${id}`) },
          { id: "copy-link", label: "Copy job link", icon: <CopyIcon size={20} />, keywords: "share url", run: () => copyJobLink(id) },
        ]
      : []
  );
  const [closing, setClosing] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={job.data?.title ?? "Job"}
        description={
          job.data
            ? `${job.data.location} · ${JOB_TYPE_LABEL[job.data.type]} · owned by ${job.data.ownerName}`
            : "Loading the job…"
        }
        above={
          <Link
            to="/admin/jobs"
            className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--ink-2)] no-underline transition-colors hover:text-[var(--ink)]"
          >
            <ArrowLeftIcon size={16} aria-hidden />
            All jobs
          </Link>
        }
        action={
          job.data && (job.data.status === "published" || job.data.status === "closing") ? (
            <Button variant={job.data.status === "closing" ? "primary" : "danger"} onClick={() => setClosing(true)}>
              {job.data.status === "closing" ? "Finalize close" : "Close job"}
            </Button>
          ) : undefined
        }
      />

      <ErrorBoundary area="this job's pipeline">
        <StateWrapper
          isLoading={job.isLoading || apps.isLoading || results.isLoading}
          isError={job.isError || apps.isError || results.isError}
          error={job.error ?? apps.error ?? results.error}
          data={job.data && apps.data && results.data ? { job: job.data, apps: apps.data } : undefined}
          isEmpty={() => false}
          onRetry={() => {
            if (job.isError) void job.refetch();
            if (apps.isError) void apps.refetch();
            if (results.isError) void results.refetch();
          }}
          loading={
            <div className="flex flex-col gap-4">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-72 w-full" />
            </div>
          }
          empty={null}
        >
          {({ job: j, apps: rows }) => {
            const selected = rows.find((a) => a.id === selectedId) ?? null;
            return (
              <div className="flex flex-col gap-4">
                <Card className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Fact label="Status">
                    <JobStatusBadge status={j.status} />
                  </Fact>
                  <Fact label="Capacity">
                    <CapacityMeter confirmed={j.capacity.confirmed} vacancies={j.capacity.vacancies} />
                  </Fact>
                  <Fact label="Applicants">
                    <span className="text-lg font-bold tabular-nums text-[var(--ink)]">{j.applicants}</span>
                  </Fact>
                  <Fact label="Salary · posted">
                    <span className="text-sm text-[var(--ink)]">
                      {formatSalaryRange(j.salaryMin, j.salaryMax)} · {formatDate(j.createdAt)}
                    </span>
                  </Fact>
                </Card>

                {j.status === "closing" && (
                  <Banner
                    tone="warning"
                    action={
                      <Button size="sm" onClick={() => setClosing(true)}>
                        Finalize close
                      </Button>
                    }
                  >
                    <strong>{j.ownerName} asked to close this job</strong>
                    {j.closeRequestedAt ? ` ${timeAgo(j.closeRequestedAt)}` : ""}. It is off the
                    job board.{" "}
                    {j.capacity.exceeded
                      ? `${j.capacity.confirmed} are confirmed for ${j.capacity.vacancies} vacancies — you'll decide who stays.`
                      : "Finalizing rejects anyone still in an open stage."}
                  </Banner>
                )}
                {j.status === "published" && j.capacity.reached && (
                  <Banner tone={j.capacity.exceeded ? "warning" : "info"}>
                    <strong>
                      Required capacity reached ({j.capacity.confirmed}/{j.capacity.vacancies}).
                    </strong>{" "}
                    The job is still open until it's closed manually.
                  </Banner>
                )}

                <p className="text-xs text-[var(--ink-muted)]">
                  Read-only view — only the job's recruiter can move candidates.
                </p>

                {rows.length === 0 ? (
                  <EmptyState
                    icon={<UsersIcon size={24} />}
                    title="No applicants yet"
                    description="Candidates who apply to this job will appear here."
                  />
                ) : (
                  <>
                    <BoardSearch jobId={j.id} apps={rows} onHighlight={setHighlight} />
                    <PipelineBoard
                      job={j}
                      apps={rows}
                      onOpen={(a) => setSelectedId(a.id)}
                      readOnly
                      examResults={results.data ?? []}
                      highlight={highlight}
                    />
                  </>
                )}

                <ExamImportHistory job={j} />

                <EvaluationPanel
                  app={selected}
                  job={j}
                  open={Boolean(selected)}
                  onClose={closePanel}
                  readOnly
                  examResults={results.data ?? []}
                  onOpenApplicant={setSelectedId}
                  openableIds={rows.map((a) => a.id)}
                />

                {closing && (
                  <FinalizeCloseModal
                    job={j}
                    apps={rows}
                    onClose={() => setClosing(false)}
                    onDone={() => setClosing(false)}
                  />
                )}
              </div>
            );
          }}
        </StateWrapper>
      </ErrorBoundary>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">{label}</p>
      {children}
    </div>
  );
}
