// <FormUx form={form}> — see lib/formUx.ts for the rules. Wrap a form's fields; each field
// finds out by its `name` whether it was just fixed.

import { useEffect, useRef, useState } from "react";
import type { FieldErrors, FieldValues } from "react-hook-form";
import { FixedContext, errorNames } from "../../lib/formUx";

export function FormUx<T extends FieldValues>({ errors, children }: { errors: FieldErrors<T>; children: React.ReactNode }) {
  const wrong = useRef(new Set<string>());
  const [fixed, setFixed] = useState<ReadonlySet<string>>(new Set());
  const now = errorNames(errors as FieldErrors<FieldValues>);
  const key = now.join("|");

  useEffect(() => {
    const current = new Set(key ? key.split("|") : []);
    setFixed((prev) => {
      const next = new Set(prev);
      current.forEach((n) => next.delete(n));
      wrong.current.forEach((n) => {
        if (!current.has(n)) next.add(n);
      });
      wrong.current = new Set(current);
      return next.size === prev.size && [...next].every((n) => prev.has(n)) ? prev : next;
    });
  }, [key]);

  return <FixedContext.Provider value={fixed}>{children}</FixedContext.Provider>;
}
