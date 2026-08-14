// Form field primitives: label + control + inline error/hint + char counter.
// Implements rules.md Rule 7.2 (inline live validation) and 7.3 (char count).

import { forwardRef, useId } from "react";
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "../../lib/utils";

interface FieldShellProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  /** Renders "142/200" under the control when a limit is real (Rule 7.3). */
  count?: { value: number; max: number };
  children: ReactNode;
  className?: string;
}

export function FieldShell({
  label,
  htmlFor,
  error,
  hint,
  required,
  count,
  children,
  className,
}: FieldShellProps) {
  const overLimit = count ? count.value > count.max : false;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="text-sm font-medium text-[var(--ink)]"
      >
        {label}
        {required && (
          <span className="ml-1 text-[var(--danger)]" aria-hidden>
            *
          </span>
        )}
      </label>

      {children}

      <div className="flex min-h-4 items-start justify-between gap-3">
        <p
          className={cn(
            "text-xs",
            error ? "text-[var(--danger)]" : "text-[var(--ink-muted)]"
          )}
          role={error ? "alert" : undefined}
        >
          {error || hint || ""}
        </p>
        {count && (
          <span
            className={cn(
              "shrink-0 text-xs tabular-nums",
              overLimit
                ? "font-medium text-[var(--danger)]"
                : "text-[var(--ink-muted)]"
            )}
          >
            {count.value}/{count.max}
          </span>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ input ---

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  count?: { value: number; max: number };
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  function TextField({ label, error, hint, count, className, id, ...rest }, ref) {
    const auto = useId();
    const fieldId = id ?? auto;
    return (
      <FieldShell
        label={label}
        htmlFor={fieldId}
        error={error}
        hint={hint}
        count={count}
        required={rest.required}
      >
        <input
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          className={cn("hl-input", className)}
          {...rest}
        />
      </FieldShell>
    );
  }
);

// --------------------------------------------------------------- textarea ---

interface TextAreaFieldProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  hint?: string;
  count?: { value: number; max: number };
}

export const TextAreaField = forwardRef<
  HTMLTextAreaElement,
  TextAreaFieldProps
>(function TextAreaField(
  { label, error, hint, count, className, id, ...rest },
  ref
) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <FieldShell
      label={label}
      htmlFor={fieldId}
      error={error}
      hint={hint}
      count={count}
      required={rest.required}
    >
      <textarea
        ref={ref}
        id={fieldId}
        aria-invalid={error ? true : undefined}
        className={cn("hl-textarea", className)}
        {...rest}
      />
    </FieldShell>
  );
});

// ----------------------------------------------------------------- select ---

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
  hint?: string;
  options: { value: string; label: string }[];
}

export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(
  function SelectField(
    { label, error, hint, options, className, id, ...rest },
    ref
  ) {
    const auto = useId();
    const fieldId = id ?? auto;
    return (
      <FieldShell
        label={label}
        htmlFor={fieldId}
        error={error}
        hint={hint}
        required={rest.required}
      >
        <select
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          className={cn("hl-select", className)}
          {...rest}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </FieldShell>
    );
  }
);
