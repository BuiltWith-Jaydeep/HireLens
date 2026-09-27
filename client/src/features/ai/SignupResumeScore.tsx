// Inline AI resume score in the candidate signup wizard (step 3).
// Signup doesn't create a stored account in the frontend phase, so this is a
// PREVIEW only — nothing is saved; the score is stored once the resume is
// uploaded from the profile (and, in the backend phase, at registration).
// Styled for the dark auth screens, not the glass app.

import { useEffect } from "react";
import { Sparkles } from "lucide-react";
import { useScoreResume } from "../../hooks/useUsers";
import { humanizeError } from "../../components/ui";
import { scoreVerdict } from "../../lib/scoring";

export function SignupResumeScore({ file }: { file: File | undefined }) {
  const score = useScoreResume();
  const isPdf = Boolean(file && (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")));
  const { mutate, reset } = score;

  useEffect(() => {
    if (file && isPdf) mutate({ fileName: file.name, sizeBytes: file.size });
    else reset();
  }, [file, isPdf, mutate, reset]);

  if (!file) return null;

  if (!isPdf) {
    return (
      <p className="mt-2 text-[11px] font-normal text-slate-400">
        AI resume scoring works with PDF files — upload a PDF to get a score and tips.
      </p>
    );
  }

  return (
    <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-left font-normal" aria-live="polite">
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
        <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden />
        AI resume check
      </p>
      {score.isPending ? (
        <p className="text-xs text-slate-400">Analyzing your resume…</p>
      ) : score.isError ? (
        <p className="text-xs text-rose-400">
          {humanizeError(score.error).message} {humanizeError(score.error).action}
        </p>
      ) : score.data ? (
        <>
          <p className="text-sm text-slate-100">
            <span className="font-bold tabular-nums">{score.data.score}/100</span>
            <span className="text-slate-400"> · {scoreVerdict(score.data.score)}</span>
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-slate-300">
            {score.data.feedback.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
