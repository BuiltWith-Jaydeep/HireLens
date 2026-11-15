import { describe, expect, it } from "vitest";
import { didYouMean, editDistance } from "./suggest.js";

const corpus = ["Staff Nurse", "Data Analyst", "Frontend Engineer", "Fashion Designer"];

describe("did you mean (S-026)", () => {
  it("counts a swap of two neighbouring letters as one edit", () => expect(editDistance("nusre", "nurse")).toBe(1));
  it("catches swapped letters", () => {
    expect(didYouMean("nusre", corpus)).toBe("nurse");
    expect(didYouMean("analyts", corpus)).toBe("analyst");
  });
  it("still catches the earlier cases", () => {
    expect(didYouMean("enginer", corpus)).toBe("engineer");
    expect(didYouMean("desiner", corpus)).toBe("designer");
  });
  it("suggests nothing for a word that is already right or far away", () => {
    expect(didYouMean("nurse", corpus)).toBeNull();
    expect(didYouMean("xylophone", corpus)).toBeNull();
  });
});
