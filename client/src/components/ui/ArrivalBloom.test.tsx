import { beforeEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ArrivalBloom } from "./ArrivalBloom";
import { ARRIVAL_FLAG, resetArrivalForTests, takeArrival } from "../../lib/arrival";

describe("arrival bloom (dawn hand-off, dashboard side)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetArrivalForTests();
  });

  it("plays once straight after a dawn, then the flag is gone", () => {
    sessionStorage.setItem(ARRIVAL_FLAG, "1");
    const { container } = render(<ArrivalBloom />);
    expect(container.querySelector(".hl-bloom")).not.toBeNull();
    expect(sessionStorage.getItem(ARRIVAL_FLAG)).toBeNull();
  });

  it("a reload (no flag) shows nothing", () => {
    const { container } = render(<ArrivalBloom />);
    expect(container.querySelector(".hl-bloom")).toBeNull();
  });

  it("the answer is taken once per page load", () => {
    sessionStorage.setItem(ARRIVAL_FLAG, "1");
    expect(takeArrival()).toBe(true);
    expect(takeArrival()).toBe(true); // cached for this load (StrictMode renders twice)
    resetArrivalForTests();
    expect(takeArrival()).toBe(false); // the flag was used up
  });

  it("never throws when storage is blocked", () => {
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error("blocked");
    };
    expect(takeArrival()).toBe(false);
    Storage.prototype.getItem = real;
  });
});
