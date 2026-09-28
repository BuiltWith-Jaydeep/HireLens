// Small exam pieces used on the Kanban board and in the candidate panel:
// the per-card result line and the exam column's summary strip. Color is
// always paired with text (design.md §8).

import { Badge, Button } from "../../components/ui";
import { ExamIcon, UploadIcon } from "../../components/ui/icons";
import { formatMarks, type ExamResultView, type ExamStageStats } from "../../lib/exam/scoring";
import type { PassFail } from "../../types";

export function PassBadge({ pass }: { pass: PassFail }) {
  if (!pass) return null;
  return (
    <Badge size="sm" color={pass === "pass" ? "var(--success)" : "var(--danger)"}>
      {pass === "pass" ? "Passed" : "Failed"}
    </Badge>
  );
}

/** The result line on a card in an exam column. */
export function ExamResultLine({ result }: { result: ExamResultView | null }) {
  if (!result) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)]">
        <ExamIcon size={12} aria-hidden /> Awaiting result
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5" data-testid="exam-result">
      <Badge size="sm" color={result.absent ? "var(--ink-muted)" : "var(--role)"} title={result.attempt > 1 ? `Attempt ${result.attempt}` : undefined}>
        {formatMarks(result)}
        {result.attempt > 1 ? ` · #${result.attempt}` : ""}
      </Badge>
      {result.category && (
        <Badge size="sm" color="var(--info)">
          {result.category}
        </Badge>
      )}
      <PassBadge pass={result.pass} />
    </span>
  );
}

/** Summary + Import action under an exam column's header. */
export function ExamColumnSummary({
  stats,
  onImport,
  stageName,
}: {
  stats: ExamStageStats;
  onImport?: () => void;
  stageName: string;
}) {
  const items: [string, number][] = [
    ["results", stats.withResult],
    ["awaiting", stats.awaiting],
    ["attended", stats.attended],
    ["absent", stats.absent],
    ["passed", stats.passed],
    ["failed", stats.failed],
  ];
  return (
    <div className="flex flex-col gap-2 border-b border-[var(--glass-border-soft)] px-3 py-2">
      <p className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-[var(--ink-2)]" aria-label={`${stageName} exam summary`}>
        {items
          .filter(([k, n]) => n > 0 || k === "results" || k === "awaiting")
          .map(([k, n]) => (
            <span key={k}>
              <strong className="tabular-nums text-[var(--ink)]">{n}</strong> {k}
            </span>
          ))}
      </p>
      {onImport && (
        <Button size="sm" variant="secondary" leftIcon={<UploadIcon size={14} />} onClick={onImport} aria-label={`Import results for ${stageName}`}>
          Import results
        </Button>
      )}
    </div>
  );
}
