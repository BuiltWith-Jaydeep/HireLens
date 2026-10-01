// Proves the server sees the same rules as the client (phases.md B2).
import { describe, expect, test } from "bun:test";
import { matchCompany } from "@shared/company/matching.js";
import { checkMove } from "@shared/pipeline.js";
import { jobSchema } from "@shared/validation/jobSchema.js";

describe("@shared from the server", () => {
  test("rules and schemas import and run", () => {
    expect(typeof matchCompany).toBe("function");
    expect(typeof checkMove).toBe("function");
    expect(jobSchema.safeParse({}).success).toBe(false);
  });
});
