// The board's "Filters" button, its panel, the active-filter chips and the live
// count (Phase 6). The matching is in boardFilters.ts; this is only the screen.
// A score band picked in the bar above and a custom range here are one filter:
// setting one clears the other (see PipelineBoard).

import { useId, useMemo, useState } from "react";
import { Button, Card } from "../../components/ui";
import { Select } from "../../components/ui/Select";
import { ChevronDownIcon, FilterIcon, XIcon } from "../../components/ui/icons";
import { SCORE_BAND_LABEL } from "@shared/scoring";
import type { Application, StageInfo } from "@shared/types";
import { cn } from "../../lib/utils";
import {
  countActive,
  EXAM_FILTER_LABEL,
  NO_FILTERS,
  SKILL_MAX,
  SKILLS_MAX,
  type BoardFilters,
  type ExamFilter,
} from "./boardFilters";

interface BoardFilterPanelProps {
  apps: Application[];
  /** The board's columns, for the stage filter. */
  columns: StageInfo[];
  /** The job has an exam stage: the exam-result filter is offered. */
  hasExam: boolean;
  filters: BoardFilters;
  onChange: (next: BoardFilters) => void;
  shown: number;
  total: number;
}

const stageName = (columns: StageInfo[], id: string) => columns.find((c) => c.id === id)?.name ?? id;
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function BoardFilterPanel({ apps, columns, hasExam, filters, onChange, shown, total }: BoardFilterPanelProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const active = countActive(filters);
  const set = (patch: Partial<BoardFilters>) => onChange({ ...filters, ...patch });

  // ---- active-filter chips ------------------------------------------------
  const chips: { key: string; label: string; remove: () => void }[] = [];
  if (filters.min !== null || filters.max !== null) {
    const { min, max } = filters;
    const label = min !== null && max !== null ? `AI score ${min}–${max}` : min !== null ? `AI score ${min}+` : `AI score up to ${max}`;
    chips.push({ key: "range", label, remove: () => set({ min: null, max: null }) });
  } else if (filters.band !== "all") {
    chips.push({ key: "band", label: `AI score ${SCORE_BAND_LABEL[filters.band]}`, remove: () => set({ band: "all" }) });
  }
  for (const s of filters.stages) {
    chips.push({ key: `stage:${s}`, label: stageName(columns, s), remove: () => set({ stages: filters.stages.filter((x) => x !== s) }) });
  }
  if (filters.exam !== "any") chips.push({ key: "exam", label: EXAM_FILTER_LABEL[filters.exam], remove: () => set({ exam: "any" }) });
  if (filters.from || filters.to) {
    const label =
      filters.from && filters.to ? `Applied ${fmtDay(filters.from)} – ${fmtDay(filters.to)}` : filters.from ? `Applied from ${fmtDay(filters.from)}` : `Applied until ${fmtDay(filters.to)}`;
    chips.push({ key: "date", label, remove: () => set({ from: "", to: "" }) });
  }
  for (const s of filters.skills) {
    chips.push({ key: `skill:${s}`, label: s, remove: () => set({ skills: filters.skills.filter((x) => x !== s) }) });
  }

  return (
    <div className="flex flex-col gap-3">
      <Card padded={false} className="flex flex-wrap items-center gap-2 p-3">
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<FilterIcon size={16} />}
          rightIcon={<ChevronDownIcon size={16} className={cn("transition-transform", open && "rotate-180")} />}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
        >
          Filters{active > 0 ? ` (${active})` : ""}
        </Button>

        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={c.remove}
            aria-label={`Remove filter: ${c.label}`}
            className="hl-press inline-flex items-center gap-2 rounded-full bg-[var(--role-soft)] px-3 py-1 text-xs font-medium text-[var(--role)]"
          >
            {c.label}
            <XIcon size={12} aria-hidden />
          </button>
        ))}

        <p role="status" className="ml-auto text-sm text-[var(--ink-muted)]">
          {active > 0 ? `Showing ${shown} of ${total}` : `${total} applicant${total === 1 ? "" : "s"}`}
        </p>
        {active > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onChange(NO_FILTERS)}>
            Clear filters
          </Button>
        )}
      </Card>

      {open && (
        <FilterFields id={panelId} apps={apps} columns={columns} hasExam={hasExam} filters={filters} set={set} />
      )}
    </div>
  );
}

function FilterFields({
  id,
  apps,
  columns,
  hasExam,
  filters,
  set,
}: {
  id: string;
  apps: Application[];
  columns: StageInfo[];
  hasExam: boolean;
  filters: BoardFilters;
  set: (patch: Partial<BoardFilters>) => void;
}) {
  const uid = useId();
  const [skillText, setSkillText] = useState("");

  const known = useMemo(() => [...new Set(apps.flatMap((a) => a.skills ?? []))].sort((a, b) => a.localeCompare(b)).slice(0, 60), [apps]);

  /** Typed skills become filters on Enter, comma or leaving the box. */
  const commitSkills = (text = skillText) => {
    const typed = text.split(",").map((s) => s.trim().slice(0, SKILL_MAX)).filter(Boolean);
    setSkillText("");
    if (typed.length === 0) return;
    const have = new Set(filters.skills.map((s) => s.toLowerCase()));
    const add = typed.filter((s) => !have.has(s.toLowerCase()));
    set({ skills: [...filters.skills, ...add].slice(0, SKILLS_MAX) });
  };

  /** A custom range is one filter with the band chips: using it clears the band. */
  const setRange = (key: "min" | "max", text: string) => {
    const clean = text.replace(/\D/g, "").slice(0, 3);
    const n = clean === "" ? null : Math.min(100, Number(clean));
    set({ [key]: n, band: "all" } as Partial<BoardFilters>);
  };

  const toggleStage = (stageId: string) =>
    set({ stages: filters.stages.includes(stageId) ? filters.stages.filter((s) => s !== stageId) : [...filters.stages, stageId] });

  const label = "mb-2 block text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]";

  return (
    <Card id={id} padded={false} className="grid gap-6 p-4 sm:grid-cols-2 lg:grid-cols-3">
      <fieldset className="min-w-0">
        <legend className={label}>AI score range</legend>
        <div className="flex items-center gap-2">
          <input
            aria-label="AI score from"
            inputMode="numeric"
            placeholder="0"
            value={filters.min ?? ""}
            onChange={(e) => setRange("min", e.target.value)}
            className="hl-input w-20 text-center tabular-nums"
          />
          <span aria-hidden className="text-[var(--ink-muted)]">
            to
          </span>
          <input
            aria-label="AI score to"
            inputMode="numeric"
            placeholder="100"
            value={filters.max ?? ""}
            onChange={(e) => setRange("max", e.target.value)}
            className="hl-input w-20 text-center tabular-nums"
          />
        </div>
        <p className="mt-2 text-xs text-[var(--ink-muted)]">Applicants without a score are left out of a range.</p>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={label}>Applied between</legend>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            aria-label="Applied from"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(e) => set({ from: e.target.value })}
            className="hl-input min-w-0"
          />
          <input
            type="date"
            aria-label="Applied until"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(e) => set({ to: e.target.value })}
            className="hl-input min-w-0"
          />
        </div>
        <p className="mt-2 text-xs text-[var(--ink-muted)]">From the first date to the second, both included.</p>
      </fieldset>

      {hasExam && (
        <div className="min-w-0">
          <label htmlFor={`${uid}-exam`} className={label}>
            Exam result
          </label>
          <Select id={`${uid}-exam`} className="hl-select" value={filters.exam} onChange={(e) => set({ exam: e.target.value as ExamFilter })}>
            {(Object.keys(EXAM_FILTER_LABEL) as ExamFilter[]).map((v) => (
              <option key={v} value={v}>
                {EXAM_FILTER_LABEL[v]}
              </option>
            ))}
          </Select>
        </div>
      )}

      <fieldset className="min-w-0 sm:col-span-2 lg:col-span-1">
        <legend className={label}>Stage</legend>
        <div className="flex flex-wrap gap-2">
          {columns.map((c) => {
            const on = filters.stages.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleStage(c.id)}
                className={cn(
                  "hl-press r-sm px-3 py-2 text-xs font-semibold",
                  on ? "text-ink-invert elev-1" : "bg-wash-2 text-[var(--ink-2)] hover:bg-surface-solid/80 hover:text-[var(--ink)]"
                )}
                style={on ? { background: "var(--role-fill)" } : undefined}
              >
                {c.name}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="min-w-0 sm:col-span-2 lg:col-span-2">
        <label htmlFor={`${uid}-skill`} className={label}>
          Skills they listed when they applied
        </label>
        <input
          id={`${uid}-skill`}
          list={`${uid}-skills`}
          value={skillText}
          maxLength={SKILL_MAX}
          placeholder="Type a skill, press Enter"
          onChange={(e) => {
            // A comma ends a skill, like Enter.
            if (e.target.value.includes(",")) commitSkills(e.target.value);
            else setSkillText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitSkills();
            }
          }}
          onBlur={() => commitSkills()}
          className="hl-input"
        />
        <datalist id={`${uid}-skills`}>
          {known.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <p className="mt-2 text-xs text-[var(--ink-muted)]">An applicant must have every skill you add.</p>
      </div>
    </Card>
  );
}
