import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IconSwap } from "./IconSwap";

describe("IconSwap", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows the first glyph with no animation", () => {
    const { container } = render(
      <IconSwap id="a">
        <i data-glyph="a" />
      </IconSwap>
    );
    expect(container.querySelector(".hl-icon-in")).toBeNull();
    expect(container.querySelector(".hl-icon-out")).toBeNull();
  });

  it("keeps the old glyph fading out while the new one comes in, then removes it", () => {
    const { container, rerender } = render(
      <IconSwap id="a">
        <i data-glyph="a" />
      </IconSwap>
    );
    rerender(
      <IconSwap id="b">
        <i data-glyph="b" />
      </IconSwap>
    );
    expect(container.querySelector(".hl-icon-out [data-glyph='a']")).not.toBeNull();
    expect(container.querySelector(".hl-icon-in [data-glyph='b']")).not.toBeNull();
    act(() => void vi.advanceTimersByTime(300));
    expect(container.querySelector(".hl-icon-out")).toBeNull();
    expect(container.querySelector("[data-glyph='b']")).not.toBeNull();
  });

  it("re-renders in place, without swapping, when the id does not change", () => {
    const { container, rerender } = render(
      <IconSwap id="a">
        <i data-glyph="1" />
      </IconSwap>
    );
    rerender(
      <IconSwap id="a">
        <i data-glyph="2" />
      </IconSwap>
    );
    expect(container.querySelector(".hl-icon-out")).toBeNull();
    expect(container.querySelector("[data-glyph='2']")).not.toBeNull();
  });

  it("is hidden from assistive technology", () => {
    const { container } = render(
      <IconSwap id="a">
        <i />
      </IconSwap>
    );
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
});
