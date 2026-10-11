// "Move their jobs to…" — shared by Delete recruiter and Disable recruiter, so
// a recruiter's jobs are never left without an owner who can work them.

import { Select } from "../../components/ui/Select";
import type { RecruiterSummary } from "../../lib/api";
import { reassignReceivers } from "../../lib/api";

interface ReassignJobsFieldProps {
  recruiter: RecruiterSummary;
  /** Every recruiter; the ones who can receive jobs are picked from here. */
  others: RecruiterSummary[];
  value: string;
  onChange: (id: string) => void;
  /** e.g. "active jobs" or "active and draft jobs". */
  what: string;
}

export function ReassignJobsField({ recruiter, others, value, onChange, what }: ReassignJobsFieldProps) {
  const receivers = reassignReceivers(recruiter, others);
  if (!receivers.length) {
    return (
      <p className="glass-subtle p-3 text-sm text-[var(--ink)]">
        No other active recruiter at your company can receive the jobs. Approve,
        create or enable another recruiter first (an invited recruiter must log
        in and finish setup before they can take jobs over). To lock this
        person out right now, use Reset password — it signs them out at once.
      </p>
    );
  }
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-[var(--ink)]">Move their {what} to</span>
      <Select className="hl-select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>
          Choose a recruiter…
        </option>
        {receivers.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name} — {r.jobCounts.published} open job
            {r.jobCounts.published === 1 ? "" : "s"}
          </option>
        ))}
      </Select>
    </label>
  );
}
