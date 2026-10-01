// Settings for one exam stage, shown under its row in the Pipeline Builder:
// exam name, maximum marks, pass mark, who can receive results, and the
// editable category bands. Every value belongs to THIS stage only.

import { useId } from "react";
import { PlusIcon, TrashIcon } from "../../components/ui/icons";
import { useLatest } from "../../hooks/useLatest";
import { toast } from "../../stores/uiStore";
import {
  CATEGORY_NAME_MAX,
  EXAM_NAME_MAX,
  MAX_CATEGORIES,
  newCategoryId,
  validateExamConfig,
} from "@shared/exam/scoring";
import type { ExamConfig, ExamEligibility } from "@shared/types";
import { EXAM_ELIGIBILITY_LABEL } from "@shared/types";

interface ExamStageConfigProps {
  stageName: string;
  value: ExamConfig;
  onChange: (next: ExamConfig) => void;
}

/** "" → null, otherwise a number (NaN is kept so validation can flag it). */
const optionalNumber = (raw: string): number | null => (raw.trim() === "" ? null : Number(raw));

export function ExamStageConfig({ stageName, value, onChange }: ExamStageConfigProps) {
  const id = useId();
  const issues = validateExamConfig(value);
  const set = (patch: Partial<ExamConfig>) => onChange({ ...value, ...patch });
  const latest = useLatest({ value, onChange });
  const removeCategory = (id: string) => {
    const removed = value.categories.find((x) => x.id === id);
    set({ categories: value.categories.filter((x) => x.id !== id) });
    if (!removed) return;
    toast.undo(`Removed the "${removed.name.trim() || "unnamed"}" category`, undefined, () => {
      const now = latest.current;
      if (now.value.categories.some((x) => x.id === id)) return;
      now.onChange({ ...now.value, categories: [...now.value.categories, removed] });
    });
  };
  const bands = [...value.categories].sort((a, b) => b.minPercent - a.minPercent);

  return (
    <div
      className="mt-1 flex flex-col gap-3 rounded-lg p-3 sm:ml-[4.25rem]"
      style={{ background: "var(--role-soft)" }}
      aria-label={`${stageName || "Exam"} settings`}
      role="group"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-2)]" htmlFor={`${id}-name`}>
          Exam name (optional)
          <input
            id={`${id}-name`}
            className="hl-input min-h-9 py-1.5 text-sm"
            placeholder="e.g. Technical Aptitude Test"
            maxLength={EXAM_NAME_MAX + 5}
            value={value.examName ?? ""}
            onChange={(e) => set({ examName: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-2)]" htmlFor={`${id}-elig`}>
          Who can receive results
          <select
            id={`${id}-elig`}
            className="hl-select min-h-9 py-1.5 text-sm"
            value={value.eligibility}
            onChange={(e) => set({ eligibility: e.target.value as ExamEligibility })}
          >
            {(Object.keys(EXAM_ELIGIBILITY_LABEL) as ExamEligibility[]).map((k) => (
              <option key={k} value={k}>
                {EXAM_ELIGIBILITY_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-2)]" htmlFor={`${id}-max`}>
          Maximum marks (optional)
          <input
            id={`${id}-max`}
            type="number"
            min={1}
            inputMode="decimal"
            className="hl-input min-h-9 py-1.5 text-sm"
            placeholder="Used when the file has no Total column"
            value={value.maxMarks ?? ""}
            onChange={(e) => set({ maxMarks: optionalNumber(e.target.value) })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-2)]" htmlFor={`${id}-pass`}>
          Pass mark % (optional)
          <input
            id={`${id}-pass`}
            type="number"
            min={0}
            max={100}
            inputMode="decimal"
            className="hl-input min-h-9 py-1.5 text-sm"
            placeholder="Empty = use the file's Result column"
            value={value.passPercent ?? ""}
            onChange={(e) => set({ passPercent: optionalNumber(e.target.value) })}
          />
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-medium text-[var(--ink-2)]">Categories (from the minimum % up)</p>
        <ul className="flex flex-col gap-1.5" aria-label={`${stageName || "Exam"} categories`}>
          {bands.map((c) => (
            <li key={c.id} className="flex items-center gap-2">
              <label className="sr-only" htmlFor={`${id}-${c.id}-n`}>
                Category name
              </label>
              <input
                id={`${id}-${c.id}-n`}
                className="hl-input min-h-8 min-w-0 flex-1 py-1 text-sm"
                maxLength={CATEGORY_NAME_MAX + 5}
                value={c.name}
                onChange={(e) =>
                  set({ categories: value.categories.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)) })
                }
              />
              <span className="text-xs text-[var(--ink-muted)]">from</span>
              <label className="sr-only" htmlFor={`${id}-${c.id}-m`}>
                Minimum percent for {c.name || "this category"}
              </label>
              <input
                id={`${id}-${c.id}-m`}
                type="number"
                min={0}
                max={100}
                className="hl-input min-h-8 w-20 py-1 text-sm"
                value={Number.isFinite(c.minPercent) ? c.minPercent : ""}
                onChange={(e) =>
                  set({
                    categories: value.categories.map((x) =>
                      x.id === c.id ? { ...x, minPercent: e.target.value === "" ? Number.NaN : Number(e.target.value) } : x
                    ),
                  })
                }
              />
              <span className="text-xs text-[var(--ink-muted)]">%</span>
              <button
                type="button"
                aria-label={`Remove category ${c.name || ""}`.trim()}
                title="Remove category"
                onClick={() => removeCategory(c.id)}
                className="grid h-8 w-8 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
              >
                <TrashIcon size={14} />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={value.categories.length >= MAX_CATEGORIES}
            onClick={() =>
              set({ categories: [...value.categories, { id: newCategoryId(), name: "", minPercent: Number.NaN }] })
            }
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold disabled:opacity-40"
            style={{ color: "var(--role)" }}
          >
            <PlusIcon size={13} aria-hidden /> Add category
          </button>
          {!value.categories.length && (
            <span className="text-xs text-[var(--ink-muted)]">No categories — results show marks and pass/fail only.</span>
          )}
        </div>
      </div>

      {issues.length > 0 && (
        <ul role="alert" className="flex flex-col gap-0.5 text-xs" style={{ color: "var(--danger)" }}>
          {issues.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
