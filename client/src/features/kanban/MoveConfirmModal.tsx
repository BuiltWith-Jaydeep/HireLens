// Confirmation for moves that can't be undone (UML 3.2.5): into the job's
// final stage, or to Rejected. When the final stage is already at (or over)
// the job's vacancies, the dialog says so — the move is still allowed, and the
// job stays open.

import { Button, Modal } from "../../components/ui";
import { WarningIcon } from "../../components/ui/icons";
import type { CapacityState } from "../../lib/pipeline";
import type { Application, StageInfo } from "../../types";

interface MoveConfirmModalProps {
  app: Application;
  target: StageInfo;
  capacity: CapacityState;
  onCancel: () => void;
  onConfirm: () => void;
}

export function MoveConfirmModal({ app, target, capacity, onCancel, onConfirm }: MoveConfirmModalProps) {
  const toFinal = target.kind === "final";
  const after = capacity.confirmed + 1;
  const overAfter = toFinal && after > capacity.vacancies;

  return (
    <Modal
      open
      onClose={onCancel}
      size="sm"
      title={toFinal ? `Move ${app.candidateName} to ${target.name}?` : `Reject ${app.candidateName}?`}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Keep in {app.stage.name}
          </Button>
          <Button variant={toFinal ? "primary" : "danger"} onClick={onConfirm}>
            {toFinal ? `Move to ${target.name}` : "Reject candidate"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm text-[var(--ink-2)]">
        {toFinal ? (
          <p>
            <strong>{target.name}</strong> is this job's final stage — once moved,
            the card can't be moved again. This makes {app.candidateName} confirmed
            hire <strong>{after}</strong> of <strong>{capacity.vacancies}</strong>.
          </p>
        ) : (
          <p>
            Rejected is final — the card can't be moved back. {app.candidateName}{" "}
            will be notified that their application wasn't taken forward.
          </p>
        )}

        {overAfter && (
          <div
            className="flex items-start gap-2.5 rounded-xl p-3"
            style={{ background: "var(--warning-soft)" }}
            role="alert"
          >
            <span className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }}>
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
