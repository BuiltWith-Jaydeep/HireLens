// Behaviour that the motion work must not change or break: a button pulses only after a
// real success, a dismissed toast is gone at once where no animation runs, and content
// that arrives after a skeleton is wrapped for its fade without changing what it renders.

import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "./Button";
import { StateWrapper } from "./StateWrapper";
import { Switch } from "./Switch";
import { Toaster } from "./Toaster";
import { toast, useUiStore } from "../../stores/uiStore";

afterEach(() => useUiStore.setState({ toasts: [] }));

describe("Button success pulse", () => {
  it("pulses once when it stops loading after a success toast", () => {
    const { rerender } = render(<Button loading>Save</Button>);
    act(() => void toast.success("Saved"));
    rerender(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).classList.contains("hl-pulse")).toBe(true);
  });

  it("does not pulse after an error", () => {
    const { rerender } = render(<Button loading>Save</Button>);
    act(() => void toast.error("Couldn't save"));
    rerender(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).classList.contains("hl-pulse")).toBe(false);
  });

  it("does not pulse when nothing was announced", () => {
    const { rerender } = render(<Button loading>Save</Button>);
    rerender(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).classList.contains("hl-pulse")).toBe(false);
  });

  it("keeps its press class and still blocks clicks while loading", () => {
    render(<Button loading>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.classList.contains("hl-press")).toBe(true);
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Toaster", () => {
  it("removes a dismissed toast at once when no animation runs", () => {
    render(<Toaster />);
    let id = "";
    act(() => {
      id = toast.info("Hello");
    });
    expect(screen.getByText("Hello")).toBeTruthy();
    act(() => toast.dismiss(id));
    expect(screen.queryByText("Hello")).toBeNull();
  });
});

describe("StateWrapper", () => {
  const props = { isLoading: false, isError: false, error: undefined, loading: <p>loading</p>, empty: <p>empty</p> };

  it("shows cached content with no wrapper", () => {
    const { container } = render(
      <StateWrapper {...props} data={[1]}>
        {() => <p>content</p>}
      </StateWrapper>
    );
    expect(container.querySelector(".hl-reveal")).toBeNull();
    expect(screen.getByText("content")).toBeTruthy();
  });

  it("wraps content that arrives after the skeleton, and keeps it mounted afterwards", () => {
    const { container, rerender } = render(
      <StateWrapper {...props} isLoading data={undefined}>
        {() => <input aria-label="field" />}
      </StateWrapper>
    );
    expect(screen.getByText("loading")).toBeTruthy();
    rerender(
      <StateWrapper {...props} data={[1]}>
        {() => <input aria-label="field" />}
      </StateWrapper>
    );
    const input = screen.getByLabelText("field");
    expect(container.querySelector(".hl-reveal")).not.toBeNull();
    // A later refresh re-renders in place: the same element, so typed text and focus survive.
    rerender(
      <StateWrapper {...props} isLoading data={[1, 2]}>
        {() => <input aria-label="field" />}
      </StateWrapper>
    );
    expect(screen.getByLabelText("field")).toBe(input);
  });
});

describe("Switch", () => {
  it("still reports and flips its state", () => {
    let value = false;
    const { rerender } = render(<Switch checked={value} onChange={(v) => (value = v)} aria-label="Updates" />);
    const sw = screen.getByRole("switch", { name: "Updates" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    sw.click();
    expect(value).toBe(true);
    rerender(<Switch checked={value} onChange={(v) => (value = v)} aria-label="Updates" />);
    expect(screen.getByRole("switch", { name: "Updates" }).getAttribute("aria-checked")).toBe("true");
  });
});
