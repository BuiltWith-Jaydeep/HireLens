// The admin's FINAL close of a job.
//
// Always: applicants still in open stages are rejected ("position closed")
// and notified. If the job is OVER capacity (e.g. 6 confirmed for 5
// vacancies) the admin MUST decide before closing: keep everyone, or pick
// exactly `vacancies` to keep — the rest are rejected ("position filled").
// The same rules run in the adapter (planFinalClose), so the UI and the
// "server" can't disagree.

import { useMemo, useState } from "react";
import { useFinalizeJobClose } from "../../hooks/useJobs";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import {
  Avatar,
  Button,
  CapacityMeter,
  MatchScoreBadge,
  Modal,
  ScoreBadge,
  humanizeError,
} from "../../components/ui";
import { SearchIcon, WarningIcon } from "../../components/ui/icons";
import { FINAL_STAGE_ID, planFinalClose, type CloseChoice } from "@shared/pipeline";
import { cn } from "../../lib/utils";
import type { JobOverview } from "../../lib/api";
import type { Application } from "@shared/types";

type KeepSort = "match" | "evaluation" | "name";

interface FinalizeCloseModalProps {
  job: JobOverview;
  apps: Application[];
  onClose: () => void;
  onDone: () => void;
}

export function FinalizeCloseModal({ job, apps, onClose, onDone }: FinalizeCloseModalProps) {
  const user = useSessionStore((s) => s.user);
  const finalize = useFinalizeJobClose(user?.id ?? "");

  const confirmed = apps.filter((a) => a.stageId === FINAL_STAGE_ID);
  const open = apps.filter((a) => a.stage.kind === "applied" || a.stage.kind === "active");
  const exceeded = confirmed.length > job.vacancies;

  const [mode, setMode] = useState<"keep-all" | "select" | null>(null);
  const [keep, setKeep] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<KeepSort>("match");

  const choice: CloseChoice | null =
    mode === "keep-all" ? { mode: "keep-all" } : mode === "select" ? { mode: "select", keepIds: keep } : null;
  const plan = planFinalClose(job, apps, choice);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return confirmed
      .filter((a) => (needle ? a.candidateName.toLowerCase().includes(needle) : true))
      .sort((a, b) =>
        sort === "name"
          ? a.candidateName.localeCompare(b.candidateName)
          : sort === "evaluation"
            ? (b.latestScore ?? -1) - (a.latestScore ?? -1)
            : (b.matchScore ?? -1) - (a.matchScore ?? -1)
      );
  }, [confirmed, q, sort]);

  const toggle = (id: string) =>
    setKeep((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < job.vacancies ? [...cur, id] : cur
    );

  const onConfirm = async () => {
    try {
      await finalize.mutateAsync({ id: job.id, choice });
      toast.success(
        "Job closed",
        plan.ok
          ? `${plan.plan.keep.length} confirmed · ${plan.plan.rejectOpen.length + plan.plan.rejectConfirmed.length} applicant(s) notified.`
          : undefined
      );
      onDone();
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size={exceeded ? "lg" : "md"}
      title={`Close "${job.title}"`}
      description={
        job.status === "closing"
          ? `${job.ownerName} asked to close this job. Closing is final.`
          : "Closing is final — the job can't be reopened."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={finalize.isPending}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={!plan.ok} loading={finalize.isPending}>
            Close job permanently
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5 text-sm text-[var(--ink-2)]">
        <CapacityMeter confirmed={confirmed.length} vacancies={job.vacancies} />

        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>
            {open.length > 0 ? (
              <>
                <strong className="text-[var(--ink)]">{open.length}</strong> applicant
                {open.length === 1 ? " is" : "s are"} still in open stages — they'll be
                rejected with “This position has been closed.” and notified.
              </>
            ) : (
              "No applicants are left in open stages."
            )}
          </li>
          <li>{job.ownerName} (the job owner) is notified of the closure.</li>
        </ul>

        {exceeded && (
          <section className="flex flex-col gap-3">
            <div
              className="flex items-start gap-2.5 rounded-xl p-3"
              style={{ background: "var(--warning-soft)" }}
              role="alert"
            >
              <span className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }}>
                <WarningIcon size={16} aria-hidden />
              </span>
              <p className="text-[var(--ink)]">
                <strong>Over capacity:</strong> {confirmed.length} candidates are confirmed for{" "}
                {job.vacancies} vacanc{job.vacancies === 1 ? "y" : "ies"}. Decide who stays before
                closing.
              </p>
            </div>

            <div role="radiogroup" aria-label="Who stays" className="grid gap-2 sm:grid-cols-2">
              <ChoiceCard
                selected={mode === "keep-all"}
                onClick={() => setMode("keep-all")}
                title={`Keep all ${confirmed.length}`}
                text="Everyone confirmed stays hired, including the extra."
              />
              <ChoiceCard
                selected={mode === "select"}
                onClick={() => setMode("select")}
                title={`Choose ${job.vacancies} to keep`}
                text="The others are rejected with “The position has been filled.”"
              />
            </div>

            {mode === "select" && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <SearchIcon
                      size={16}
                      aria-hidden
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
                    />
                    <input
                      type="search"
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search confirmed candidates"
                      aria-label="Search confirmed candidates"
                      className="hl-input pl-9"
                    />
                  </div>
                  <select
                    className="hl-select sm:w-48"
                    value={sort}
                    onChange={(e) => setSort(e.target.value as KeepSort)}
                    aria-label="Sort candidates"
                  >
                    <option value="match">AI match score</option>
                    <option value="evaluation">Recruiter score</option>
                    <option value="name">Name</option>
                  </select>
                </div>

                <p className="text-xs font-medium" aria-live="polite">
                  <span style={{ color: keep.length === job.vacancies ? "var(--success)" : "var(--ink-2)" }}>
                    {keep.length} of {job.vacancies} selected
                  </span>
                  {keep.length === job.vacancies &&
                    ` · ${confirmed.length - keep.length} will be rejected`}
                </p>

                <ul className="hl-scroll flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
                  {list.length === 0 && (
                    <li className="glass-subtle p-3 text-center text-xs">No confirmed candidate matches “{q}”.</li>
                  )}
                  {list.map((a) => {
                    const checked = keep.includes(a.id);
                    const disabled = !checked && keep.length >= job.vacancies;
                    return (
                      <li key={a.id}>
                        <label
                          className={cn(
                            "glass-subtle flex cursor-pointer items-center gap-3 rounded-xl p-3 transition-colors",
                            checked && "ring-2",
                            disabled && "cursor-not-allowed opacity-55"
                          )}
                          style={checked ? ({ "--tw-ring-color": "var(--role)" } as React.CSSProperties) : undefined}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggle(a.id)}
                            className="h-4 w-4 accent-[var(--role)]"
                          />
                          <Avatar name={a.candidateName} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-[var(--ink)]">{a.candidateName}</span>
                            <span className="block truncate text-xs text-[var(--ink-muted)]">{a.candidateEmail}</span>
                          </span>
                          <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                            <MatchScoreBadge score={a.matchScore} />
                            {a.latestScore != null && <ScoreBadge score={a.latestScore} />}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        )}

        {!plan.ok && mode !== null && (
          <p className="text-xs" style={{ color: "var(--danger)" }} role="alert">
            {plan.reason}
          </p>
        )}
        {!plan.ok && mode === null && exceeded && (
          <p className="text-xs text-[var(--ink-muted)]">Choose an option above to continue.</p>
        )}
      </div>
    </Modal>
  );
}

function ChoiceCard({
  selected,
  onClick,
  title,
  text,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  text: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "glass-subtle flex flex-col gap-1 rounded-xl p-3 text-left transition-colors hover:bg-white/60",
        selected && "ring-2"
      )}
      style={selected ? ({ "--tw-ring-color": "var(--role)" } as React.CSSProperties) : undefined}
    >
      <span className="text-sm font-semibold text-[var(--ink)]">{title}</span>
      <span className="text-xs text-[var(--ink-muted)]">{text}</span>
    </button>
  );
}
