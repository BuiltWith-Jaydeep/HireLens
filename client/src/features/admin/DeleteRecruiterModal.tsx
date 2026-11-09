// Delete (soft) a recruiter — UML 3.2.6. Blocked while they own active
// (published or closing) or draft jobs, unless those move to another active
// recruiter of the company, who is notified. Closed jobs stay for history.

import { useState } from "react";
import { useDeleteRecruiter } from "../../hooks/useUsers";
import { toast } from "../../stores/uiStore";
import { Button, Modal, humanizeError } from "../../components/ui";
import { WarningIcon } from "../../components/ui/icons";
import { ReassignJobsField } from "./ReassignJobsField";
import { reassignReceivers } from "../../lib/api";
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
  const activeJobs =
    recruiter.jobCounts.published + recruiter.jobCounts.closing + recruiter.jobCounts.draft;
  const receivers = reassignReceivers(recruiter, others);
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
          ? `${activeJobs} job${activeJobs === 1 ? " was" : "s were"} moved to ${receiver.name}, who has been notified.`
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
              <span className="mt-nudge shrink-0" style={{ color: "var(--warning)" }}>
                <WarningIcon size={16} aria-hidden />
              </span>
              <span>
                {recruiter.name} still owns <strong>{activeJobs}</strong> active or draft job
                {activeJobs === 1 ? "" : "s"}. They must be reassigned to another
                recruiter first.
              </span>
            </p>
            <ReassignJobsField
              recruiter={recruiter}
              others={others}
              value={target}
              onChange={setTarget}
              what="active and draft jobs"
            />
          </>
        ) : (
          <p>They have no active or draft jobs, so nothing needs to be reassigned.</p>
        )}
        <p className="text-xs text-[var(--ink-muted)]">
          Closed jobs stay on record under their name. Nobody else is
          notified{activeJobs ? " except the recruiter receiving the jobs" : ""}.
        </p>
      </div>
    </Modal>
  );
}
