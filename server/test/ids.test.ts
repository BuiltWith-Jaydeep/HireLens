import { describe, expect, test } from "bun:test";
import { ID_PREFIX, newId } from "../src/lib/ids.js";

describe("newId", () => {
  test("prefixed, lower-case base36 tail of 14 characters", () => {
    expect(newId("job")).toMatch(/^job-[0-9a-z]{14}$/);
    expect(newId("user")).toMatch(/^u-[0-9a-z]{14}$/);
    expect(newId("application")).toMatch(/^app-[0-9a-z]{14}$/);
  });

  test("never repeats in practice", () => {
    const ids = new Set(Array.from({ length: 5000 }, () => newId("notification")));
    expect(ids.size).toBe(5000);
  });

  test("every table has its own prefix", () => {
    const prefixes = Object.values(ID_PREFIX);
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });
});
