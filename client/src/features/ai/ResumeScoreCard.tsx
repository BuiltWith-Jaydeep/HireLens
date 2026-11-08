// General AI resume score (0–100) + 2–3 actionable tips, judged on the
// resume alone. Shown on the candidate's Profile & resume page; computed once
// for each new file and stored, so it's shown again without re-scoring. A file
// the AI couldn't be asked about yet shows "Analyze resume".
//
// Rule 11 (labor illusion): "Analyzing your resume…" steps through what the
// analysis looks at — it's a wait where perceived effort builds trust.

import { useEffect, useState } from "react";
import { Button } from "../../components/ui";
import { SparklesIcon, WarningIcon } from "../../components/ui/icons";
import { scoreColor, scoreVerdict } from "@shared/scoring";
import { timeAgo } from "../../lib/utils/format";
import type { ResumeFile } from "@shared/types";

const ANALYZE_STEPS = [
  "Reading your resume…",
  "Checking structure and clarity…",
  "Looking for measurable achievements…",
  "Checking ATS-friendliness…",
];

interface ResumeScoreCardProps {
  resume: ResumeFile | null;
  analyzing: boolean;
  /** Human message when the last analysis failed. */
  error?: { message: string; action: string; retryable: boolean } | null;
  onRetry?: () => void;
}

export function ResumeScoreCard({ resume, analyzing, error, onRetry }: ResumeScoreCardProps) {
  if (analyzing) return <Analyzing />;

  if (error) {
    return (
      <div className="glass-subtle flex flex-col gap-2 r-md p-4" role="alert">
        <p className="flex items-start gap-2 text-sm font-medium text-[var(--ink)]">
          <span className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }}>
            <WarningIcon size={16} aria-hidden />
          </span>
          {error.message}
        </p>
        <p className="text-xs text-[var(--ink-2)]">{error.action}</p>
        {error.retryable && onRetry && (
          <Button size="sm" variant="secondary" className="self-start" onClick={onRetry}>
            Retry analysis
          </Button>
        )}
      </div>
    );
  }

  if (!resume) return null;

  if (resume.generalScore == null) {
    return (
      <div className="glass-subtle flex flex-col gap-2 r-md p-4">
        <p className="text-sm text-[var(--ink-2)]">
          This resume hasn't been analyzed yet. It happens automatically; you can also ask now.
        </p>
        {onRetry && (
          <Button size="sm" variant="secondary" className="self-start" onClick={onRetry}>
            Analyze resume
          </Button>
        )}
      </div>
    );
  }

  const score = resume.generalScore;
  const color = scoreColor(score);
  return (
    <div className="glass-subtle flex flex-col gap-3 r-md p-4">
      <div className="flex items-center gap-3">
        <ScoreRing score={score} color={color} />
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            <SparklesIcon size={16} aria-hidden style={{ color: "var(--role)" }} />
            AI resume score
          </p>
          <p className="text-sm font-semibold" style={{ color }}>
            {scoreVerdict(score)}
          </p>
          {resume.scoredAt && (
            <p className="text-xs text-[var(--ink-muted)]">Analyzed {timeAgo(resume.scoredAt)}</p>
          )}
        </div>
      </div>
      {resume.generalFeedback && resume.generalFeedback.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-[var(--ink)]">How to improve it</p>
          <ul className="flex list-disc flex-col gap-1.5 pl-4 text-xs leading-relaxed text-[var(--ink-2)]">
            {resume.generalFeedback.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-micro text-[var(--ink-muted)]">
        Judged on the resume alone — not on any particular job.
      </p>
    </div>
  );
}

function ScoreRing({ score, color }: { score: number; color: string }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid h-14 w-14 shrink-0 place-items-center" role="img" aria-label={`Score ${score} out of 100`}>
      {/* token-ok: progress ring (a chart), not an icon */}
      <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90" aria-hidden>
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--wash-4)" strokeWidth="6" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (score / 100) * c}
        />
      </svg>
      <span className="absolute text-base font-bold tabular-nums text-[var(--ink)]">{score}</span>
    </span>
  );
}

function Analyzing() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % ANALYZE_STEPS.length), 700);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="glass-subtle flex items-center gap-3 r-md p-4" role="status" aria-live="polite">
      <span
        aria-hidden
        className="hl-spin h-5 w-5 shrink-0 rounded-full border-2 border-t-transparent"
        style={{ borderColor: "var(--role)", borderTopColor: "transparent" }}
      />
      <div>
        <p className="text-sm font-medium text-[var(--ink)]">Analyzing your resume</p>
        <p className="text-xs text-[var(--ink-muted)]">{ANALYZE_STEPS[step]}</p>
      </div>
    </div>
  );
}
