// Confirmation for moves that end a candidate's path (UML 3.2.5): into the
// job's final stage, to Rejected, or (from the final stage) to Offer
// declined. When the final stage is already at (or over) the job's vacancies,
// the dialog says so — the move is still allowed, and the job stays open.
// After confirming, the board gives a short Undo window before it saves.

import { useState } from "react";
import { Button, DraftNotice, Modal, TextAreaField } from "../../components/ui";
import { useTextDraft } from "../../hooks/useFormDraft";
import { WarningIcon } from "../../components/ui/icons";
import { DECLINE_REASON_MAX, DEFAULT_REJECTION_REASON, REJECTION_REASON_MAX } from "../../lib/api";
import type { CapacityState } from "@shared/pipeline";
import type { Application, StageInfo } from "@shared/types";

interface MoveConfirmModalProps {
  app: Application;
  target: StageInfo;
  capacity: CapacityState;
  onCancel: () => void;
  /** `reason` is given for a move to Rejected or to Offer declined. */
  onConfirm: (reason?: string) => void;
}

export function MoveConfirmModal({ app, target, capacity, onCancel, onConfirm }: MoveConfirmModalProps) {
  const [reason, setReason] = useState("");
  const draft = useTextDraft(`move-reason:${app.id}:${target.kind}`, reason, setReason);
  const cancel = () => {
    draft.clear();
    onCancel();
  };
  const confirm = (r?: string) => {
    draft.clear();
    onConfirm(r);
  };
  const toFinal = target.kind === "final";
  const toDeclined = target.kind === "declined";
  const toRejected = target.kind === "rejected";
  const reasonMax = toRejected ? REJECTION_REASON_MAX : DECLINE_REASON_MAX;
  const after = capacity.confirmed + 1;
  const overAfter = toFinal && after > capacity.vacancies;

  return (
    <Modal
      open
      onClose={cancel}
      size="sm"
      title={
        toFinal
          ? `Move ${app.candidateName} to ${target.name}?`
          : toDeclined
            ? `Mark ${app.candidateName}'s offer as declined?`
            : `Reject ${app.candidateName}?`
      }
      footer={
        <>
          <Button variant="secondary" onClick={cancel}>
            Keep in {app.stage.name}
          </Button>
          <Button
            variant={toFinal ? "primary" : "danger"}
            onClick={() => confirm(toDeclined || toRejected ? reason : undefined)}
          >
            {toFinal ? `Move to ${target.name}` : toDeclined ? "Mark offer declined" : "Reject candidate"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm text-[var(--ink-2)]">
        {toFinal ? (
          <p>
            <strong>{target.name}</strong> is this job's final stage — once moved,
            the card can only be marked as offer declined. This makes {app.candidateName} confirmed
            hire <strong>{after}</strong> of <strong>{capacity.vacancies}</strong>.
          </p>
        ) : toDeclined ? (
          <p>
            Use this when {app.candidateName} turned the offer down. Their seat opens
            up again and they'll be notified. Offer declined is final.
          </p>
        ) : (
          <p>
            Rejected is final — the card can't be moved back. {app.candidateName}{" "}
            will be notified that their application wasn't taken forward.
          </p>
        )}
        <p className="text-xs text-[var(--ink-muted)]">
          You'll have 10 seconds to undo before it's saved.
        </p>

        {(toDeclined || toRejected) && <DraftNotice draft={draft} className="" />}
        {(toDeclined || toRejected) && (
          <TextAreaField
            label="Reason (optional)"
            rows={3}
            value={reason}
            maxLength={reasonMax}
            count={{ value: reason.length, max: reasonMax }}
            hint={toRejected ? `${app.candidateName} will see this. Left empty, they see "${DEFAULT_REJECTION_REASON}"` : undefined}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        {overAfter && (
          <div
            className="flex items-start gap-3 r-md p-3"
            style={{ background: "var(--warning-soft)" }}
            role="alert"
          >
            <span className="mt-nudge shrink-0" style={{ color: "var(--warning)" }}>
              <WarningIcon size={16} aria-hidden />
            </span>
            <p className="text-[var(--ink)]">
              Required capacity is already reached ({capacity.confirmed}/{capacity.vacancies}).
              Confirming makes it <strong>{after}/{capacity.vacancies}</strong>. The job stays
              open — when it's closed, an admin decides who stays.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
