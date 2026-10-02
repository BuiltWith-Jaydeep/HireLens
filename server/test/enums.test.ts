import { describe, expect, test } from "bun:test";
import { enums } from "../src/lib/enums.js";

describe("enum mapper", () => {
  test("every map round-trips every value", () => {
    for (const [name, map] of Object.entries(enums)) {
      expect(map.values.length, name).toBeGreaterThan(0);
      for (const v of map.values) {
        const db = (map.toDb as (x: string) => string)(v);
        expect((map.fromDb as (x: string) => string)(db), `${name}.${v}`).toBe(v);
      }
    }
  });

  test("hyphenated and special values map to Prisma identifiers", () => {
    expect(enums.jobType.toDb("full-time")).toBe("full_time");
    expect(enums.companySize.toDb("1000+")).toBe("size_1000_plus");
    expect(enums.accessRequestKind.fromDb("recruiter_join")).toBe("recruiter-join");
    expect(enums.notificationKind.toDb("capacity-reached")).toBe("capacity_reached");
  });

  test("unknown values throw instead of writing garbage", () => {
    expect(() => (enums.jobType.toDb as (x: string) => string)("freelance")).toThrow(/Unknown enum value/);
    expect(() => (enums.role.fromDb as (x: string) => string)("owner")).toThrow(/Unknown database enum value/);
  });
});
