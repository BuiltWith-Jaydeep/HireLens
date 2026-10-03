// Shows a generated temporary password ONCE (UML 3.2.6): the admin shares it
// with the recruiter. It works for 7 days, or until the recruiter sets their own.

import { useState } from "react";
import { Button, Modal } from "../../components/ui";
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

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={title}
      footer={<Button onClick={onClose}>I've shared it — done</Button>}
    >
      <div className="flex flex-col gap-4 text-sm text-[var(--ink-2)]">
        <p>
          Share this temporary password with <strong className="text-[var(--ink)]">{name}</strong>{" "}
          ({email}). They'll use it for their first login.
        </p>
        <div className="glass-subtle flex items-center gap-3 rounded-xl p-3">
          <span className="shrink-0" style={{ color: "var(--role)" }} aria-hidden>
            <KeyIcon size={18} />
          </span>
          <code className="min-w-0 flex-1 select-all truncate font-mono text-base font-semibold text-[var(--ink)]">
            {password}
          </code>
          <Button
            size="sm"
            variant="secondary"
            onClick={copy}
            leftIcon={copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="flex items-start gap-2 text-xs">
          <span className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }}>
            <WarningIcon size={14} aria-hidden />
          </span>
          This is the only time it's shown — HireLens keeps no copy and never
          emails it. It works for 7 days; at their first login they confirm
          their email with a code and choose their own password.
        </p>
      </div>
    </Modal>
  );
}
