// Reject with a reason — the applicant is emailed exactly this text, so it's
// required (5–300 characters) and the dialog says so. Closing with typed text
// asks first (rules.md: never lose typed work silently).

import { useState } from "react";
import { Button, ConfirmModal, DraftNotice, Modal, TextAreaField, humanizeError } from "../../components/ui";
import { useTextDraft } from "../../hooks/useFormDraft";

export const REJECT_REASON_MIN = 5;
export const REJECT_REASON_MAX = 300;

export function RejectRequestModal({
  name,
  title,
  description,
  confirmLabel = "Reject request",
  onClose,
  onReject,
}: {
  name: string;
  title?: string;
  description?: string;
  confirmLabel?: string;
  onClose: () => void;
  onReject: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const draft = useTextDraft(`reject-request:${name}`, reason, setReason);
  const length = reason.trim().length;
  const valid = length >= REJECT_REASON_MIN && length <= REJECT_REASON_MAX;

  const close = () => (reason.trim() ? setDiscarding(true) : onClose());

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      await onReject(reason.trim());
      draft.clear();
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal
        open
        onClose={close}
        title={title ?? `Reject ${name}?`}
        description={description ?? "They'll get an email with your reason and can apply again after the cooldown."}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button variant="danger" onClick={submit} disabled={!valid} loading={busy}>
              {confirmLabel}
            </Button>
          </>
        }
      >
        <DraftNotice draft={draft} className="mb-3" />
        <TextAreaField
          label="Reason (sent to them)"
          required
          rows={3}
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          count={{ value: length, max: REJECT_REASON_MAX }}
          hint={length < REJECT_REASON_MIN ? `At least ${REJECT_REASON_MIN} characters.` : undefined}
          placeholder="e.g. We couldn't confirm that you work at our company."
        />
        {error && (
          <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
      </Modal>
      <ConfirmModal
        open={discarding}
        onClose={() => setDiscarding(false)}
        onConfirm={() => {
          setDiscarding(false);
          draft.clear();
          onClose();
        }}
        title="Discard the reason?"
        description="You've started typing a reason. If you close now, it will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
      />
    </>
  );
}
