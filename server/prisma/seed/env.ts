// Environment for the seed scripts (tooling — like prisma.config.ts, it reads
// process.env itself instead of src/config.ts, so seeding never needs the
// app's secrets such as JWT_SECRET). `bun prisma/seed/…` loads server/.env.
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client.js";
import { pgConnectionString } from "../../src/lib/pgUrl.js";

export type NodeEnv = "development" | "test" | "production";

export function nodeEnvOf(env: Record<string, string | undefined> = process.env): NodeEnv {
  const v = env.NODE_ENV;
  return v === "production" || v === "test" ? v : "development";
}

export function seedPrisma(env: Record<string, string | undefined> = process.env): PrismaClient {
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is missing — fix server/.env (see docs/env-setup.md).");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: pgConnectionString(url) }) });
}
