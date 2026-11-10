// A job's exam imports, newest first — under the board of its owner recruiter
// and of its company's admin (phases.md B14). Each row is one imported file:
// which stage, how many results, who and when; the file can be downloaded
// while the job is open (it is deleted when the job closes), and the owner can
// remove a wrong import — its results and its file go together.

import { useState } from "react";
import { useExamImports, useRemoveExamImport } from "../../hooks/useExams";
import { useUndoable } from "../../hooks/useUndoable";
import { openStoredFile } from "../../lib/api/upload";
import { formatDateTime } from "../../lib/utils/format";
import { toast } from "../../stores/uiStore";
import { Badge, Button, ConfirmModal, ErrorState, humanizeError } from "../../components/ui";
import { DownloadIcon, ExamIcon, TrashIcon } from "../../components/ui/icons";
import type { ExamImport, Job } from "@shared/types";
import { EXAM_SOURCE_LABEL } from "@shared/types";

interface ExamImportHistoryProps {
  job: Pick<Job, "id" | "status">;
  /** The job's owner on an open job: may remove an import. */
  canRemove?: boolean;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function ExamImportHistory({ job, canRemove = false }: ExamImportHistoryProps) {
  const imports = useExamImports(job.id);
  const remove = useRemoveExamImport(job.id);
  const [removing, setRemoving] = useState<ExamImport | null>(null);
  const undo = useUndoable<true>();

  // A failed request is not "nothing imported" (audit GD-014): say so, with a retry.
  if (imports.isError && !imports.data) {
    return (
      <ErrorState error={imports.error} onRetry={() => void imports.refetch()} compact />
    );
  }
  // An import waiting out its Undo window is shown as already gone.
  const listed = (imports.data ?? []).filter((i) => !undo.isWaiting(i.id));
  // Nothing imported yet (or still loading): the board's own Import action is the way in.
  if (!listed.length) return null;

  const download = async (batch: ExamImport) => {
    if (!batch.fileKey) return;
    try {
      await openStoredFile(batch.fileKey, { download: true });
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  // Confirmed, then hidden at once and deleted after a 5 s Undo window (the results and
  // the file go only when the window ends; leaving the page ends it and deletes at once).
  const onRemove = () => {
    if (!removing) return;
    const batch = removing;
    setRemoving(null);
    undo.schedule(batch.id, {
      value: true,
      title: "Import removed",
      description: `${plural(batch.imported, "result")} from ${batch.fileName} will be deleted from ${batch.stageName} in 5 seconds.`,
      commit: () => remove.mutateAsync(batch.id),
    });
  };

  return (
    <section className="glass flex flex-col gap-3 p-4" aria-label="Exam imports">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
        <ExamIcon size={16} aria-hidden style={{ color: "var(--role)" }} />
        Exam imports
        <span className="rounded-full bg-shade-1 px-1 text-xs tabular-nums text-[var(--ink-2)]">{listed.length}</span>
      </h2>
      <ul className="flex flex-col">
        {listed.map((batch) => {
          const skipped = batch.rowCount - batch.imported;
          return (
            <li
              key={batch.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--glass-border-soft)] py-3 first:border-t-0 first:pt-0"
            >
              <div className="min-w-0 flex-1 basis-64">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--ink)]">
                  <span className="truncate" title={batch.fileName}>
                    {batch.fileName}
                  </span>
                  <Badge size="sm" color="var(--role)">
                    {batch.stageName}
                  </Badge>
                  <Badge size="sm" color="var(--ink-muted)">
                    {EXAM_SOURCE_LABEL[batch.source]}
                  </Badge>
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  {plural(batch.imported, "result")} imported
                  {skipped > 0 ? ` · ${plural(skipped, "row")} left out` : ""} · {formatDateTime(batch.createdAt)}
                  {batch.importedByName ? ` · ${batch.importedByName}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {batch.fileKey ? (
                  <Button size="sm" variant="secondary" leftIcon={<DownloadIcon size={16} />} onClick={() => download(batch)} aria-label={`Download ${batch.fileName}`}>
                    Download
                  </Button>
                ) : (
                  <span className="text-xs text-[var(--ink-muted)]">
                    {job.status === "closed" ? "File deleted when the job closed" : "File not kept"}
                  </span>
                )}
                {canRemove && (
                  <Button size="sm" variant="secondary" leftIcon={<TrashIcon size={16} />} onClick={() => setRemoving(batch)} aria-label={`Remove the import of ${batch.fileName}`}>
                    Remove
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {job.status !== "closed" && (
        <p className="text-xs text-[var(--ink-muted)]">Imported files are kept until this job is closed, then deleted. The results stay.</p>
      )}

      <ConfirmModal
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={onRemove}
        title="Remove this import?"
        description={
          removing
            ? `${plural(removing.imported, "result")} imported into ${removing.stageName} from ${removing.fileName} will be deleted, together with the file. Results from other imports stay. You can undo it for 5 seconds.`
            : ""
        }
        confirmLabel="Remove import"
        cancelLabel="Keep it"
        destructive
        loading={remove.isPending}
      />
    </section>
  );
}
