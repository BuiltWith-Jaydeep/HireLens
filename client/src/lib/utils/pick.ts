// Wires one react-hook-form field to the site's <Select> — there is no native
// element for `register` to read:  <Select {...pick(form, "designation")} />

import type { FieldValues, Path, PathValue, UseFormReturn } from "react-hook-form";
import type { SelectChange } from "../../components/ui/Select";

export function pick<T extends FieldValues>(form: Pick<UseFormReturn<T>, "watch" | "setValue">, name: Path<T>) {
  return {
    name,
    value: String(form.watch(name) ?? ""),
    onChange: (e: SelectChange) =>
      form.setValue(name, e.target.value as PathValue<T, Path<T>>, { shouldValidate: true, shouldDirty: true }),
  };
}
