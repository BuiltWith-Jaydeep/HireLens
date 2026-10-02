// `bun run db:seed`       → base + demo (dev only)
// `bun run db:seed:base`  → base only (every environment — production too)
// Both are idempotent and add-only (see base.ts / demo.ts).
import { resolveSuperadmin, seedBase } from "./base.js";
import { tableCounts } from "./counts.js";
import { hashDemoPassword, seedDemo } from "./demo.js";
import { nodeEnvOf, seedPrisma } from "./env.js";
import { assertNotProduction } from "./guard.js";

const baseOnly = process.argv.includes("--base");
const nodeEnv = nodeEnvOf();
const prisma = seedPrisma();

try {
  const superadmin = resolveSuperadmin(process.env, nodeEnv);
  // Check everything the demo seed needs BEFORE writing anything.
  const passwordHash = baseOnly ? null : await hashDemoPassword(process.env.DEMO_PASSWORD);
  if (!baseOnly) await assertNotProduction(prisma, nodeEnv, "write demo data");

  await seedBase(prisma, { nodeEnv, superadmin });
  console.log(`✔ base seed (${nodeEnv}) — super-admin ${superadmin.email}`);

  if (passwordHash) {
    await seedDemo(prisma, { passwordHash });
    console.log("✔ demo seed — every demo account uses DEMO_PASSWORD from server/.env");
  }

  const counts = await tableCounts(prisma);
  console.log(
    Object.entries(counts)
      .filter(([, n]) => n > 0)
      .map(([t, n]) => `  ${t.padEnd(22)} ${n}`)
      .join("\n")
  );
} catch (err) {
  console.error(`✖ ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
