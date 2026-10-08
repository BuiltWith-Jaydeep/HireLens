import { describe, expect, it } from "vitest";
import { scoreBand } from "./scoring.js";

describe("scoreBand (recruiter filter)", () => {
  it("maps scores to 80–100 / 60–79 / below 60 / not scored", () => {
    expect(scoreBand(80)).toBe("high");
    expect(scoreBand(100)).toBe("high");
    expect(scoreBand(79)).toBe("mid");
    expect(scoreBand(60)).toBe("mid");
    expect(scoreBand(59)).toBe("low");
    expect(scoreBand(null)).toBe("none");
    expect(scoreBand(undefined)).toBe("none");
  });
});
