// Server test database helper (phases.md B3). Tests run against the Neon TEST
// branch (test/helpers/env.ts swaps the URLs in before anything loads; the
// dev branch is never touched) — each DB test file starts from a clean demo world:
//   guard (never production) → empty every table → base seed → demo seed.
import { resolveSuperadmin, seedBase } from "../../prisma/seed/base.js";
import { hashDemoPassword, seedDemo } from "../../prisma/seed/demo.js";
import { nodeEnvOf } from "../../prisma/seed/env.js";
import { assertNotProduction } from "../../prisma/seed/guard.js";
import { wipeAllTables } from "../../prisma/seed/wipe.js";
import { prisma } from "../../src/lib/db.js";

let passwordHash: Promise<string> | undefined;

/** Reset the test database to the seeded demo world. Call in beforeAll. */
export async function resetAndSeed(): Promise<void> {
  const nodeEnv = nodeEnvOf();
  await assertNotProduction(prisma, nodeEnv, "reset the test database");
  passwordHash ??= hashDemoPassword(process.env.DEMO_PASSWORD);
  await wipeAllTables(prisma);
  await seedBase(prisma, { nodeEnv, superadmin: resolveSuperadmin(process.env, nodeEnv) });
  await seedDemo(prisma, { passwordHash: await passwordHash });
}

/** Seeding over the network to Singapore takes a few seconds. */
export const DB_TIMEOUT = 120_000;

export { prisma };
