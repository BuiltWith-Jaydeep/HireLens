// AI resume check in the candidate signup wizard (step 3).
// Nothing is analysed for a guest (phases.md B13): the resume is read by the
// AI once the account's email is verified, and the score waits on the profile.
// This note says so. Styled for the dark auth screens, not the glass app.

import { SparklesIcon as Sparkles } from "../../components/ui/icons";

export function SignupResumeScore({ file }: { file: File | undefined }) {
  if (!file) return null;
  return (
    <div className="mt-2 r-md border border-dark-line bg-dark-fill p-3 text-left font-normal">
      <p className="mb-1.5 flex items-center gap-1.5 text-micro font-semibold uppercase tracking-wider text-dark-ink-2">
        <Sparkles className="h-3.5 w-3.5 text-dark-warm" aria-hidden />
        AI resume check
      </p>
      <p className="text-xs text-dark-muted">
        We analyze your resume right after you verify your email. Your score and tips will be on your profile.
      </p>
    </div>
  );
}
