// Destructive tooling (demo seed, db:reset:dev, the test helper) must never
// touch production. Two independent checks:
//   1. NODE_ENV=production → refuse.
//   2. The database itself says it is production: the base seed, run in
//      production mode, writes PlatformSetting `environment = "production"`.
//      That row travels with the database, so even a production URL pasted
//      into a local .env is caught.
import type { PrismaClient } from "../../src/generated/prisma/client.js";
import type { NodeEnv } from "./env.js";

export const ENVIRONMENT_KEY = "environment";

export async function isProductionDatabase(prisma: PrismaClient): Promise<boolean> {
  const row = await prisma.platformSetting.findUnique({ where: { key: ENVIRONMENT_KEY } });
  return row?.value === "production";
}

/** Throws unless it is safe to wipe or fill this database with demo data. */
export async function assertNotProduction(prisma: PrismaClient, nodeEnv: NodeEnv, what: string): Promise<void> {
  if (nodeEnv === "production") {
    throw new Error(`Refusing to ${what}: NODE_ENV is "production". Demo data and resets are for the dev and test branches only.`);
  }
  if (await isProductionDatabase(prisma)) {
    throw new Error(
      `Refusing to ${what}: this database is marked as PRODUCTION (PlatformSetting "${ENVIRONMENT_KEY}"). ` +
        "Check DATABASE_URL in server/.env — it must point at the Neon dev branch (tests: TEST_DATABASE_URL, the test branch)."
    );
  }
}
