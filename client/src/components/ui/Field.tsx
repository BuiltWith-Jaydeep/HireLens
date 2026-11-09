// Form field primitives: label + control + inline error/hint + char counter.
// Implements rules.md Rule 7.2 (inline live validation) and 7.3 (char count).

import { forwardRef, useId } from "react";
import type {
  ChangeEvent,
  InputHTMLAttributes,
  KeyboardEvent,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "../../lib/utils";
import { useFieldFixed } from "../../lib/formUx";
import { CheckIcon } from "./icons";
import { cleanNumeric, inputModeOf, refusesKey, type NumericKind } from "../../lib/utils/numeric";
import { Select, type SelectProps } from "./Select";

interface FieldShellProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  /** Was wrong, is right now (FormUx): a green check beside the label. */
  fixed?: boolean;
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
  fixed,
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
        {fixed && !error && (
          <span className="ml-2 inline-flex items-center align-middle text-[var(--success)]">
            <CheckIcon size={16} aria-hidden />
            <span className="sr-only">Fixed</span>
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
  /** A number field: letters, minus and exponent can't be typed or pasted
   *  (lib/utils/numeric.ts). `onChange` receives the cleaned text. */
  numeric?: NumericKind;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  function TextField({ label, error, hint, count, numeric, className, id, onChange, onKeyDown, ...rest }, ref) {
    const auto = useId();
    const fieldId = id ?? auto;
    const fixed = useFieldFixed(rest.name) && !error;
    const numberProps = numeric
      ? {
          inputMode: inputModeOf(numeric),
          autoComplete: "off",
          onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
            onKeyDown?.(e);
            if (!e.defaultPrevented && refusesKey(e, numeric, e.currentTarget.value)) e.preventDefault();
          },
          onChange: (e: ChangeEvent<HTMLInputElement>) => {
            const cleaned = cleanNumeric(e.target.value, numeric);
            if (cleaned !== e.target.value) e.target.value = cleaned;
            onChange?.(e);
          },
        }
      : { onKeyDown, onChange };
    return (
      <FieldShell
        label={label}
        htmlFor={fieldId}
        error={error}
        hint={hint}
        count={count}
        required={rest.required}
        fixed={fixed}
      >
        <input
          ref={ref}
          id={fieldId}
          aria-invalid={error ? true : undefined}
          data-fixed={fixed || undefined}
          className={cn("hl-input", className)}
          {...rest}
          {...numberProps}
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
  const fixed = useFieldFixed(rest.name) && !error;
  return (
    <FieldShell
      label={label}
      htmlFor={fieldId}
      error={error}
      hint={hint}
      count={count}
      required={rest.required}
      fixed={fixed}
    >
      <textarea
        ref={ref}
        id={fieldId}
        aria-invalid={error ? true : undefined}
        data-fixed={fixed || undefined}
        className={cn("hl-textarea", className)}
        {...rest}
      />
    </FieldShell>
  );
});

// ----------------------------------------------------------------- select ---

interface SelectFieldProps extends Omit<SelectProps, "children" | "tone"> {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  options: { value: string; label: string }[];
}

/** A labelled <Select>. For a react-hook-form field spread `pick(form, name)`
 *  (components/ui/Select) instead of `register`. */
export function SelectField({ label, error, hint, required, options, className, id, ...rest }: SelectFieldProps) {
  const auto = useId();
  const fieldId = id ?? auto;
  const fixed = useFieldFixed((rest as { name?: string }).name) && !error;
  return (
    <FieldShell label={label} htmlFor={fieldId} error={error} hint={hint} required={required} fixed={fixed}>
      <Select id={fieldId} aria-invalid={error ? true : undefined} className={className} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </FieldShell>
  );
}
