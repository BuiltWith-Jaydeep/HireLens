// Seeds refuse what they must refuse (phases.md B3).
import { afterAll, describe, expect, test } from "bun:test";
import { DEV_SUPERADMIN, resolveSuperadmin, seedBase } from "../prisma/seed/base.js";
import { demoPasswordProblem } from "../prisma/seed/demo.js";
import { assertNotProduction, ENVIRONMENT_KEY } from "../prisma/seed/guard.js";
import { prisma } from "../src/lib/db.js";

describe("super-admin identity for the base seed", () => {
  test("production without SUPERADMIN_EMAIL / SUPERADMIN_NAME → refuses", () => {
    expect(() => resolveSuperadmin({}, "production")).toThrow(/Refusing to seed production/);
    expect(() => resolveSuperadmin({ SUPERADMIN_EMAIL: "me@x.com" }, "production")).toThrow(/SUPERADMIN_NAME/);
  });

  test("production with both → uses them (email lower-cased)", () => {
    expect(resolveSuperadmin({ SUPERADMIN_EMAIL: " Me@X.com ", SUPERADMIN_NAME: "Owner" }, "production")).toEqual({
      email: "me@x.com",
      name: "Owner",
    });
  });

  test("local dev falls back to Rhea", () => {
    expect(resolveSuperadmin({}, "development")).toEqual(DEV_SUPERADMIN);
  });

  test("a bad email is refused", () => {
    expect(() => resolveSuperadmin({ SUPERADMIN_EMAIL: "nope", SUPERADMIN_NAME: "X Y" }, "development")).toThrow(/valid email/);
  });

  test("base seed in production mode without the identity never reaches the database", async () => {
    // resolveSuperadmin runs before seedBase in index.ts — this is the refusal path.
    const run = async () => seedBase(prisma, { nodeEnv: "production", superadmin: resolveSuperadmin({}, "production") });
    expect(await rejection(run())).toMatch(/Refusing to seed production/);
  });
});

describe("DEMO_PASSWORD rule", () => {
  test("missing, short, no number, no symbol → explained", () => {
    expect(demoPasswordProblem(undefined)).toMatch(/missing/);
    expect(demoPasswordProblem("Ab1!")).toMatch(/8 characters/);
    expect(demoPasswordProblem("Abcdefgh!")).toMatch(/number/);
    expect(demoPasswordProblem("Abcdefgh1")).toMatch(/symbol/);
    expect(demoPasswordProblem("Abcdefg1!")).toBeNull();
  });

  test("the configured DEMO_PASSWORD passes the rule", () => {
    expect(demoPasswordProblem(process.env.DEMO_PASSWORD)).toBeNull();
  });
});

/** The error message of a promise that must reject. (bun's `expect().rejects`
 *  hangs when the promise waits on database I/O, so catch it by hand.) */
async function rejection(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error("expected a rejection");
}

describe("production guard (demo seed, reset, tests)", () => {
  afterAll(async () => {
    await prisma.platformSetting.deleteMany({ where: { key: ENVIRONMENT_KEY } });
  }, 30_000);

  test("NODE_ENV=production → refuses", async () => {
    expect(await rejection(assertNotProduction(prisma, "production", "write demo data"))).toMatch(/NODE_ENV is "production"/);
  });

  test("a database marked production → refuses, whatever NODE_ENV says", async () => {
    await prisma.platformSetting.upsert({
      where: { key: ENVIRONMENT_KEY },
      create: { key: ENVIRONMENT_KEY, value: "production" },
      update: { value: "production" },
    });
    expect(await rejection(assertNotProduction(prisma, "development", "write demo data"))).toMatch(/marked as PRODUCTION/);
    expect(await rejection(assertNotProduction(prisma, "test", "reset the test database"))).toMatch(/marked as PRODUCTION/);

    await prisma.platformSetting.delete({ where: { key: ENVIRONMENT_KEY } });
    await assertNotProduction(prisma, "development", "write demo data"); // resolves once the marker is gone
  }, 30_000);
});
