// Helpers for the site's own <Select> (components/ui/Select.tsx): a button that
// opens a listbox, so a test opens it and clicks an option — there is no native
// <select> to `selectOptions` on.

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/** Opens `trigger`, clicks the option whose value is `value`. */
export async function choose(trigger: HTMLElement, value: string) {
  await userEvent.click(trigger);
  const list = await screen.findByRole("listbox");
  const option = list.querySelector<HTMLElement>(`[role="option"][data-value="${value}"]`);
  if (!option) throw new Error(`No option with value "${value}" in the open list`);
  await userEvent.click(option);
}

/** What `trigger` offers, as { value, text } — opens it, reads, closes it. */
export async function optionsOf(trigger: HTMLElement) {
  await userEvent.click(trigger);
  const list = await screen.findByRole("listbox");
  const out = within(list)
    .getAllByRole("option")
    .map((o) => ({ value: o.getAttribute("data-value") ?? "", text: o.textContent ?? "" }));
  await userEvent.keyboard("{Escape}");
  return out;
}

/** The select showing `text` (a selected option or a placeholder). */
export async function comboShowing(text: RegExp | string) {
  const all = await screen.findAllByRole("combobox", { hidden: true });
  const hit = all.find((el) => (typeof text === "string" ? el.textContent?.includes(text) : text.test(el.textContent ?? "")));
  if (!hit) throw new Error(`No select is showing ${String(text)}`);
  return hit;
}
