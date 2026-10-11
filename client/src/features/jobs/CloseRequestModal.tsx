// The owner recruiter's "Close job" confirmation. Closing is always a manual
// decision — reaching the vacancies never closes a job — and it happens in
// two steps: the recruiter's close stops new applications right away, and an
// admin finalizes it.

import { Button, CapacityMeter, Modal } from "../../components/ui";
import type { CapacityState } from "@shared/pipeline";

interface CloseRequestModalProps {
  jobTitle: string;
  /** null while the applicant counts are loading or failed: nothing is guessed. */
  capacity: CapacityState | null;
  open: boolean;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function CloseRequestModal({
  jobTitle,
  capacity,
  open,
  loading,
  onCancel,
  onConfirm,
}: CloseRequestModalProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      size="sm"
      title={`Close "${jobTitle}"?`}
      description="This is your decision — nothing closes a job automatically."
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            Keep it open
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={loading}>
            Close job
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm text-[var(--ink-2)]">
        {capacity ? (
          <CapacityMeter confirmed={capacity.confirmed} vacancies={capacity.vacancies} />
        ) : (
          <p role="status" className="rounded-xl bg-white/50 px-3 py-2 text-xs">
            The current number of confirmed hires isn't available right now, so it isn't shown. You can
            still close the job.
          </p>
        )}
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>
            The job leaves the job board right away and stops accepting new
            applications.
          </li>
          <li>
            An admin then reviews it and finalizes the close. Until then you can
            keep moving candidates, or withdraw this request.
          </li>
          <li>
            When the admin finalizes it, candidates still in open stages are
            rejected with a “position closed” message
            {capacity?.exceeded
              ? `, and because ${capacity.confirmed} are confirmed for ${capacity.vacancies} vacancies, the admin decides who stays`
              : ""}
            .
          </li>
          <li>Reaching the required number of hires does not close a job by itself.</li>
        </ul>
      </div>
    </Modal>
  );
}
