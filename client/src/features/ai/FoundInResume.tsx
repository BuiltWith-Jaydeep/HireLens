// "Found in your resume" (phases.md B13d): the headline and the skills the AI
// read from the candidate's own resume, offered on the profile form. Adding
// only fills the form — nothing is saved until the candidate presses Save.
// Shown only when there is something new to offer.

import { Button } from "../../components/ui";
import { PlusIcon, SparklesIcon } from "../../components/ui/icons";
import type { ResumeFile } from "@shared/types";

const MAX_SKILLS = 20;

interface FoundInResumeProps {
  found: ResumeFile["found"];
  /** What the form holds right now (saved or not). */
  headline: string;
  skills: string[];
  onHeadline: (headline: string) => void;
  onSkills: (skills: string[]) => void;
}

export function FoundInResume({ found, headline, skills, onHeadline, onSkills }: FoundInResumeProps) {
  if (!found) return null;
  const have = new Set(skills.map((s) => s.trim().toLowerCase()));
  const newSkills = found.skills.filter((s) => !have.has(s.trim().toLowerCase()));
  const newHeadline = found.headline && found.headline.trim() !== headline.trim() ? found.headline.trim() : null;
  if (!newHeadline && newSkills.length === 0) return null;

  const room = MAX_SKILLS - skills.length;
  const full = room <= 0;
  const addAll = () => {
    if (newHeadline) onHeadline(newHeadline);
    if (room > 0) onSkills([...skills, ...newSkills.slice(0, room)]);
  };

  return (
    <section aria-label="Found in your resume" className="glass-subtle flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
          <SparklesIcon size={15} aria-hidden /> Found in your resume
        </h3>
        <Button type="button" size="sm" variant="secondary" onClick={addAll}>
          Add all
        </Button>
      </div>
      <p className="text-xs text-[var(--ink-muted)]">
        Read from your resume by AI — it can be wrong. Adding only fills the form above; press Save changes to keep it.
      </p>

      {newHeadline && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs font-medium text-[var(--ink-muted)]">Headline</span>
          <span className="min-w-0 flex-1 break-words text-[var(--ink)]">{newHeadline}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => onHeadline(newHeadline)}>
            {headline.trim() ? "Use this headline" : "Add headline"}
          </Button>
        </div>
      )}

      {newSkills.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-[var(--ink-muted)]">Skills</span>
          <ul className="flex flex-wrap gap-2">
            {newSkills.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  disabled={full}
                  onClick={() => onSkills([...skills, s])}
                  aria-label={`Add ${s}`}
                  className="inline-flex min-h-[2rem] items-center gap-1.5 rounded-full border border-dashed border-[var(--glass-border-soft)] bg-white/50 px-3 py-1 text-xs font-medium text-[var(--ink-2)] transition-colors hover:border-[var(--role)] hover:text-[var(--role)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PlusIcon size={12} aria-hidden /> {s}
                </button>
              </li>
            ))}
          </ul>
          {full && (
            <p className="text-xs text-[var(--ink-muted)]">
              Your profile already has {MAX_SKILLS} skills, the most it can hold. Remove one above to add another.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
