import type { ReactNode } from "react";
import { AlertIcon, CheckCircleIcon, InfoIcon, WarningIcon } from "../ui/icons";

export type NoteKind = "bad" | "warn" | "ok" | "info";

const GLYPH = { bad: AlertIcon, warn: WarningIcon, ok: CheckCircleIcon, info: InfoIcon } as const;

/** A note: what happened (title), why / what to do (text), and a link when there is a next step. */
export function NightNote({
  kind,
  title,
  children,
  actions,
  icon,
  role,
}: {
  kind: NoteKind;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  /** "alert" for an answer to a submit, "status" for a notice that was already there. */
  role?: "alert" | "status";
}) {
  const Glyph = GLYPH[kind];
  return (
    <div className={`hl-note hl-note--${kind}`} role={role}>
      {icon ?? <Glyph size={20} aria-hidden />}
      <div className="hl-note-body">
        <div className="hl-note-title">{title}</div>
        {children ? <div className="hl-note-text">{children}</div> : null}
        {actions ? <div className="hl-note-actions">{actions}</div> : null}
      </div>
    </div>
  );
}
