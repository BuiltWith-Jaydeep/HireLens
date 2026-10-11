// A bare number box for places where the value is a number, not a string
// (exam marks, percentages). It keeps what is typed as text — so "12." can be
// typed on its way to "12.5" — and reports a number, or null when empty.
// Letters, minus and exponent never get in (lib/utils/numeric.ts).

import { forwardRef, useEffect, useState } from "react";
import type { InputHTMLAttributes } from "react";
import { cleanNumeric, inputModeOf, refusesKey, type NumericKind } from "../../lib/utils/numeric";

interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "inputMode"> {
  kind?: Exclude<NumericKind, "money">;
  /** null / NaN = empty. */
  value: number | null;
  onValueChange: (value: number | null) => void;
}

const show = (n: number | null) => (n == null || !Number.isFinite(n) ? "" : String(n));
const parse = (text: string) => (text === "" || text === "." ? null : Number(text));

export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput(
  { kind = "decimal", value, onValueChange, onKeyDown, ...rest },
  ref
) {
  const [text, setText] = useState(show(value));

  // Follow the value when it is changed from outside (a reset, Undo…), but not
  // while the text already means the same number ("12." vs 12).
  useEffect(() => {
    setText((t) => {
      const typed = parse(t);
      const same = typed === value || (typed == null && (value == null || Number.isNaN(value)));
      return same ? t : show(value);
    });
  }, [value]);

  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode={inputModeOf(kind)}
      autoComplete="off"
      value={text}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (!e.defaultPrevented && refusesKey(e, kind, e.currentTarget.value)) e.preventDefault();
      }}
      onChange={(e) => {
        const cleaned = cleanNumeric(e.target.value, kind);
        setText(cleaned);
        onValueChange(parse(cleaned));
      }}
    />
  );
});
