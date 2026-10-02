// `bun run db:reset:dev` — empties every table of the DEV database (schema and
// migrations stay). Refuses production (guard.ts). Follow with `db:seed`
// (base + demo) or `db:seed:base` (base only).
import { nodeEnvOf, seedPrisma } from "./env.js";
import { assertNotProduction } from "./guard.js";
import { wipeAllTables } from "./wipe.js";

const prisma = seedPrisma();
try {
  await assertNotProduction(prisma, nodeEnvOf(), "reset the database");
  const n = await wipeAllTables(prisma);
  console.log(`Emptied ${n} tables. Next: bun run db:seed (base + demo) or bun run db:seed:base.`);
} catch (err) {
  console.error(`✖ ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
