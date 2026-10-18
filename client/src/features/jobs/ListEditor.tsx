// Editable bullet list (responsibilities / requirements on the job form).
// Enter adds the typed item; each item can be edited in place or removed.

import { useId, useState } from "react";
import { Button } from "../../components/ui";
import { useLatest } from "../../hooks/useLatest";
import { toast } from "../../stores/uiStore";
import { PlusIcon, XIcon } from "../../components/ui/icons";
import { LIST_ITEM_MAX, LIST_MAX } from "@shared/validation/jobSchema";

interface ListEditorProps {
  label: string;
  placeholder: string;
  hint?: string;
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}

export function ListEditor({
  label,
  placeholder,
  hint,
  value,
  onChange,
  error,
}: ListEditorProps) {
  const inputId = useId();
  const [draft, setDraft] = useState("");
  const full = value.length >= LIST_MAX;
  const latest = useLatest({ value, onChange });

  const remove = (i: number) => {
    const item = value[i];
    onChange(value.filter((_, j) => j !== i));
    toast.undo(`Removed "${item.length > 40 ? `${item.slice(0, 40)}…` : item || "empty item"}"`, undefined, () => {
      const now = latest.current;
      now.onChange([...now.value.slice(0, i), item, ...now.value.slice(i)]);
    });
  };

  const add = () => {
    const item = draft.trim();
    if (!item || full) return;
    onChange([...value, item.slice(0, LIST_ITEM_MAX)]);
    setDraft("");
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-[var(--ink)]">
        {label}
      </label>

      {value.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {value.map((item, i) => (
            <li key={i} className="flex items-center gap-2">
              <span
                aria-hidden
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: "var(--role)" }}
              />
              <input
                value={item}
                aria-label={`${label} item ${i + 1}`}
                maxLength={LIST_ITEM_MAX}
                spellCheck
                onChange={(e) =>
                  onChange(value.map((v, j) => (j === i ? e.target.value : v)))
                }
                className="hl-input min-h-9 flex-1 py-1.5 text-sm"
              />
              <button
                type="button"
                aria-label={`Remove item ${i + 1}`}
                onClick={() => remove(i)}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
              >
                <XIcon size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <input
          id={inputId}
          value={draft}
          maxLength={LIST_ITEM_MAX}
          disabled={full}
          spellCheck
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          placeholder={full ? `Maximum of ${LIST_MAX} items` : placeholder}
          className="hl-input"
        />
        <Button
          type="button"
          variant="secondary"
          onClick={add}
          disabled={!draft.trim() || full}
          leftIcon={<PlusIcon size={15} />}
        >
          Add
        </Button>
      </div>
      <p
        className="text-xs"
        style={{ color: error ? "var(--danger)" : "var(--ink-muted)" }}
        role={error ? "alert" : undefined}
      >
        {error ?? `${hint ? `${hint} · ` : ""}${value.length}/${LIST_MAX} items`}
      </p>
    </div>
  );
}
