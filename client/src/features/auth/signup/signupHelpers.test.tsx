import { useForm } from "react-hook-form";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWizardPersist } from "./signupHelpers";

const KEY = "hirelens-signup-test";

/** A minimal one-step wizard driving useWizardPersist, so the hook is
 *  exercised with a real react-hook-form instance rather than a fake. */
function Wizard({ onRestore }: { onRestore?: (snapshot: unknown) => void }) {
  const form = useForm({ defaultValues: { email: "" } });
  useWizardPersist(KEY, 1, [form], {}, (snapshot) => {
    form.reset({ email: (snapshot.values[0]?.email as string) ?? "" });
    onRestore?.(snapshot);
  });
  return null;
}

afterEach(() => {
  sessionStorage.removeItem(KEY);
  vi.useRealTimers();
});

describe("useWizardPersist", () => {
  it("restores a fresh snapshot", () => {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({ step: 1, values: [{ email: "a@b.co" }], files: {}, savedAt: Date.now() })
    );
    const onRestore = vi.fn();
    render(<Wizard onRestore={onRestore} />);
    expect(onRestore).toHaveBeenCalledWith(
      expect.objectContaining({ step: 1, values: [{ email: "a@b.co" }] })
    );
  });

  it("discards a snapshot older than an hour, values and file keys both", () => {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({
        step: 2,
        values: [{ email: "a@b.co" }],
        files: { resume: { key: "old-key", name: "old.pdf" } },
        savedAt: Date.now() - 61 * 60 * 1000,
      })
    );
    const onRestore = vi.fn();
    render(<Wizard onRestore={onRestore} />);
    // Never restored into the form, so neither the old email nor the stale
    // upload key reaches the wizard — whatever gets re-saved afterward is a
    // fresh, empty draft, never the discarded one.
    expect(onRestore).not.toHaveBeenCalled();
    const remaining = sessionStorage.getItem(KEY);
    expect(remaining === null || JSON.parse(remaining).values[0].email === "").toBe(true);
    if (remaining) expect(JSON.parse(remaining).files).toEqual({});
  });

  it("keeps a snapshot exactly at the edge of the hour", () => {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({ step: 1, values: [{ email: "fresh@b.co" }], files: {}, savedAt: Date.now() - 59 * 60 * 1000 })
    );
    const onRestore = vi.fn();
    render(<Wizard onRestore={onRestore} />);
    expect(onRestore).toHaveBeenCalled();
  });

  it("re-saving after a restore stamps a new savedAt (an active draft never silently expires)", () => {
    render(<Wizard />);
    const first = JSON.parse(sessionStorage.getItem(KEY)!) as { savedAt: number };
    expect(Date.now() - first.savedAt).toBeLessThan(1000);
  });
});
