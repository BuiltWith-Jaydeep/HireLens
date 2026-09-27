// Delete (soft) a recruiter — UML 3.2.6. Blocked while they own active
// (published or closing) jobs, unless those move to another ACTIVE recruiter,
// who is notified. Draft and closed jobs stay for history.

import { useState } from "react";
import { useDeleteRecruiter } from "../../hooks/useUsers";
import { toast } from "../../stores/uiStore";
import { Button, Modal, humanizeError } from "../../components/ui";
import { WarningIcon } from "../../components/ui/icons";
import type { RecruiterSummary } from "../../lib/api";

interface DeleteRecruiterModalProps {
  recruiter: RecruiterSummary;
  /** Everyone else who could receive the jobs. */
  others: RecruiterSummary[];
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteRecruiterModal({ recruiter, others, onClose, onDeleted }: DeleteRecruiterModalProps) {
  const del = useDeleteRecruiter();
  const activeJobs = recruiter.jobCounts.published + recruiter.jobCounts.closing;
  const receivers = others.filter((r) => r.id !== recruiter.id && r.status === "active");
  const [target, setTarget] = useState("");
  const blocked = activeJobs > 0 && receivers.length === 0;
  const ready = activeJobs === 0 || Boolean(target);

  const onConfirm = async () => {
    try {
      await del.mutateAsync({ id: recruiter.id, reassignToId: activeJobs ? target : undefined });
      const receiver = receivers.find((r) => r.id === target);
      toast.success(
        "Recruiter deleted",
        activeJobs && receiver
          ? `${activeJobs} active job${activeJobs === 1 ? " was" : "s were"} moved to ${receiver.name}, who has been notified.`
          : `${recruiter.name} can no longer log in.`
      );
      onDeleted();
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`Delete ${recruiter.name}?`}
      description="Their account is removed from HireLens and they can no longer log in."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={del.isPending}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={!ready || blocked} loading={del.isPending}>
            {activeJobs ? "Reassign & delete" : "Delete recruiter"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm text-[var(--ink-2)]">
        {activeJobs > 0 ? (
          <>
            <p className="flex items-start gap-2">
              <span className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }}>
                <WarningIcon size={15} aria-hidden />
              </span>
              <span>
                {recruiter.name} still owns <strong>{activeJobs}</strong> active job
                {activeJobs === 1 ? "" : "s"} (published or awaiting close). They must be
                reassigned to another active recruiter first.
              </span>
            </p>
            {blocked ? (
              <p className="glass-subtle p-3 text-[var(--ink)]">
                No active recruiter can receive the jobs. Create or enable another
                recruiter first.
              </p>
            ) : (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[var(--ink)]">Move their active jobs to</span>
                <select className="hl-select" value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="" disabled>
                    Choose a recruiter…
                  </option>
                  {receivers.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} — {r.jobCounts.published} open job{r.jobCounts.published === 1 ? "" : "s"}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        ) : (
          <p>They have no active jobs, so nothing needs to be reassigned.</p>
        )}
        <p className="text-xs text-[var(--ink-muted)]">
          Draft and closed jobs stay on record under their name. Nobody else is
          notified{activeJobs ? " except the recruiter receiving the jobs" : ""}.
        </p>
      </div>
    </Modal>
  );
}
