import { describe, expect, it } from "vitest";
import {
  MIN_READABLE_BYTES,
  UnreadableResumeError,
  scoreBand,
  scoreJobMatch,
  scoreResumeGeneral,
} from "./scoring.js";

describe("scoreResumeGeneral (mock of Gemini general score)", () => {
  it("returns a 0–100 score with 2–3 feedback bullets", () => {
    const r = scoreResumeGeneral({ fileName: "priya-resume.pdf", sizeBytes: 412000 });
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.feedback.length).toBeGreaterThanOrEqual(2);
    expect(r.feedback.length).toBeLessThanOrEqual(3);
    expect(new Set(r.feedback).size).toBe(r.feedback.length);
  });

  it("is deterministic — the same file gets the same score", () => {
    const f = { fileName: "cv.pdf", sizeBytes: 200000 };
    expect(scoreResumeGeneral(f)).toEqual(scoreResumeGeneral(f));
  });

  it("refuses unreadable (empty/scanned) PDFs without scoring them", () => {
    expect(() => scoreResumeGeneral({ fileName: "scan.pdf", sizeBytes: MIN_READABLE_BYTES - 1 })).toThrow(
      UnreadableResumeError
    );
  });
});

describe("scoreJobMatch (mock of Gemini job-match score)", () => {
  const job = {
    title: "Senior React Engineer",
    description: "Own our React codebase.",
    requirements: ["Strong TypeScript and React experience", "Accessibility"],
    responsibilities: ["Mentor engineers"],
  };

  it("scores relevant candidates higher than unrelated ones", () => {
    const strong = scoreJobMatch({ job, candidate: { skills: ["React", "TypeScript", "Accessibility"] } });
    const weak = scoreJobMatch({ job, candidate: { skills: ["Cooking", "Tailoring"] } });
    expect(strong.matchScore).toBeGreaterThan(weak.matchScore);
    expect(strong.matchScore).toBeLessThanOrEqual(100);
    expect(weak.matchScore).toBeGreaterThanOrEqual(0);
  });

  it("returns at most 3 actionable bullets", () => {
    const r = scoreJobMatch({ job, candidate: {} });
    expect(r.feedback.length).toBeGreaterThan(0);
    expect(r.feedback.length).toBeLessThanOrEqual(3);
  });
});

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
