// Inline status banner for page-level states (closing job, capacity reached,
// closed board). Tone is carried by an icon + left border, never color alone.

import type { ReactNode } from "react";
import { InfoIcon, WarningIcon } from "./icons";

export function Banner({
  tone,
  children,
  action,
}: {
  tone: "warning" | "info";
  children: ReactNode;
  action?: ReactNode;
}) {
  const color = tone === "warning" ? "var(--warning)" : "var(--info)";
  return (
    <div
      role="status"
      className="glass flex flex-col gap-3 p-4 text-sm text-[var(--ink-2)] sm:flex-row sm:items-center sm:justify-between"
      style={{ borderLeft: `4px solid ${color}` }}
    >
      <div className="flex items-start gap-3">
        <span className="mt-nudge shrink-0" style={{ color }} aria-hidden>
          {tone === "warning" ? <WarningIcon size={16} /> : <InfoIcon size={16} />}
        </span>
        <span>{children}</span>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
