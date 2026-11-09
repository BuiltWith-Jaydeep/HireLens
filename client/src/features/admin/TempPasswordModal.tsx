// Shows a generated temporary password ONCE (UML 3.2.6): the admin shares it
// with the recruiter. It works for 7 days, or until the recruiter sets their own.
//
// The password cannot be shown again, so the modal never closes by accident
// (audit CL-009): Esc, a click outside and the X ask "close anyway?" until the
// password was copied. "I've shared it — done" is the admin saying so, and
// closes at once.

import { useRef, useState } from "react";
import { Button, IconSwap, Modal } from "../../components/ui";
import { pulseElement } from "../../lib/pulse";
import { CheckIcon, CopyIcon, KeyIcon, WarningIcon } from "../../components/ui/icons";

interface TempPasswordModalProps {
  title: string;
  name: string;
  email: string;
  password: string;
  onClose: () => void;
}

export function TempPasswordModal({ title, name, email, password, onClose }: TempPasswordModalProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const codeRef = useRef<HTMLElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setCopyFailed(false);
      pulseElement(copyButton.current, "var(--success)");
    } catch {
      // Rule 9.3: say so, and select the password so Ctrl+C works at once.
      setCopied(false);
      setCopyFailed(true);
      try {
        const range = document.createRange();
        if (codeRef.current) range.selectNodeContents(codeRef.current);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      } catch {
        /* the text is still select-all on click */
      }
    }
  };

  // Esc, the backdrop and the X all come here.
  const requestClose = () => {
    if (confirming) setConfirming(false);
    else if (copied) onClose();
    else setConfirming(true);
  };

  return (
    <Modal
      open
      onClose={requestClose}
      size="sm"
      title={title}
      footer={
        confirming ? (
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Go back
            </Button>
            <Button variant="danger" onClick={onClose}>
              Close anyway
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>I've shared it — done</Button>
        )
      }
    >
      <div className="flex flex-col gap-4 text-sm text-[var(--ink-2)]">
        <p>
          Share this temporary password with <strong className="text-[var(--ink)]">{name}</strong>{" "}
          ({email}). They'll use it for their first login.
        </p>
        <div className="glass-subtle flex items-center gap-3 r-md p-3">
          <span className="shrink-0" style={{ color: "var(--role)" }} aria-hidden>
            <KeyIcon size={20} />
          </span>
          <code
            ref={codeRef}
            className="min-w-0 flex-1 select-all truncate font-mono text-base font-semibold text-[var(--ink)]"
          >
            {password}
          </code>
          <Button
            ref={copyButton}
            size="sm"
            variant="secondary"
            onClick={copy}
            leftIcon={<IconSwap id={copied ? "done" : "copy"}>{copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}</IconSwap>}
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        {copyFailed && (
          <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>
            Couldn't copy it automatically — your browser blocked the clipboard. The password is selected
            above: press Ctrl+C (or ⌘C) to copy it by hand.
          </p>
        )}
        {confirming && (
          <p role="alert" className="text-sm font-medium text-[var(--ink)]">
            You will not see this password again. Close anyway? Only close if you have already shared it —
            otherwise you will need to reset the password to get a new one.
          </p>
        )}
        <p className="flex items-start gap-2 text-xs">
          <span className="mt-nudge shrink-0" style={{ color: "var(--warning)" }}>
            <WarningIcon size={16} aria-hidden />
          </span>
          This is the only time it's shown — HireLens keeps no copy and never
          emails it. It works for 7 days; at their first login they confirm
          their email with a code and choose their own password.
        </p>
      </div>
    </Modal>
  );
}
