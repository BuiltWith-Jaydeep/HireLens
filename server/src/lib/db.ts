// The app's ONE Prisma client (Prisma 7 + node-postgres driver adapter).
// Creating it does not connect — the first query does — so importing this file
// from the app factory, tests or a Vercel function costs nothing.
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "../config.js";
import { PrismaClient } from "../generated/prisma/client.js";
import { pgConnectionString } from "./pgUrl.js";

export function createPrisma(url: string = config.databaseUrl): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: pgConnectionString(url) }) });
}

export const prisma = createPrisma();

/** True when the database answers within `timeoutMs` (health check). */
export async function pingDb(timeoutMs = 5000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
    });
    await Promise.race([prisma.$queryRaw`SELECT 1`, timeout]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
