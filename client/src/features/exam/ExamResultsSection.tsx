// "Exam results" in the candidate panel — recruiter/admin only.
// One block per exam stage of the job (by stage id), latest attempt first,
// earlier attempts kept below it. A job with no exam stages renders nothing.

import { Badge } from "../../components/ui";
import { ExamIcon } from "../../components/ui/icons";
import { examStages } from "@shared/exam/eligibility";
import { formatMarks, viewResult } from "@shared/exam/scoring";
import { formatDateTime } from "../../lib/utils/format";
import type { ExamResult, Job } from "@shared/types";
import { EXAM_SOURCE_LABEL } from "@shared/types";
import { PassBadge } from "./ExamBits";

export function ExamResultsSection({
  job,
  applicationId,
  results,
}: {
  job: Pick<Job, "pipeline">;
  applicationId: string;
  results: ExamResult[];
}) {
  const stages = examStages(job.pipeline);
  if (!stages.length) return null;

  return (
    <section aria-label="Exam results">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
        <ExamIcon size={16} aria-hidden style={{ color: "var(--role)" }} />
        Exam results
      </h3>
      <div className="flex flex-col gap-2">
        {stages.map((stage) => {
          const attempts = results
            .filter((r) => r.applicationId === applicationId && r.stageId === stage.id)
            .sort((a, b) => b.attempt - a.attempt)
            .map((r) => viewResult(r, stage.exam));
          return (
            <div key={stage.id} className="glass-subtle flex flex-col gap-2 p-3" data-stage-id={stage.id}>
              <p className="text-sm font-medium text-[var(--ink)]">
                {stage.name}
                {stage.exam.examName ? <span className="font-normal text-[var(--ink-muted)]"> · {stage.exam.examName}</span> : null}
              </p>
              {!attempts.length ? (
                <p className="text-xs text-[var(--ink-muted)]">No result imported yet.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {attempts.map((r, i) => (
                    <li key={r.id} className={i === 0 ? "" : "opacity-75"}>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge size="sm" color={r.absent ? "var(--ink-muted)" : "var(--role)"}>
                          {formatMarks(r)}
                        </Badge>
                        {r.category && (
                          <Badge size="sm" color="var(--info)">
                            {r.category}
                          </Badge>
                        )}
                        <PassBadge pass={r.pass} />
                        <span className="text-xs text-[var(--ink-muted)]">
                          Attempt {r.attempt}
                          {i === 0 ? " (latest)" : ""} · {EXAM_SOURCE_LABEL[r.source]} row {r.sourceRow} · {formatDateTime(r.createdAt)}
                        </span>
                      </div>
                      {(r.correct != null || r.incorrect != null || r.rank || r.externalId) && (
                        <p className="mt-1 text-xs text-[var(--ink-2)]">
                          {[
                            r.correct != null ? `${r.correct} correct` : null,
                            r.incorrect != null ? `${r.incorrect} incorrect` : null,
                            r.rank ? `rank ${r.rank} (from the file)` : null,
                            r.externalId ? `roll no. ${r.externalId}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
