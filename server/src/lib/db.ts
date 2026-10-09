// The app's ONE Prisma client (Prisma 7 + node-postgres driver adapter).
// Creating it does not connect — the first query does — so importing this file
// from the app factory, tests or a Vercel function costs nothing.
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "../config.js";
import { PrismaClient } from "../generated/prisma/client.js";
import { pgConnectionString } from "./pgUrl.js";

export const QUERY_TIMEOUT_MS = 30_000;

export function createPrisma(url: string = config.databaseUrl): PrismaClient {
  // No query may hold a request longer than 30 seconds (B18). The database has
  // the same limit of its own (migration b18_statement_timeout), but Neon's
  // pooled address can hand out a connection opened before it was set — this
  // one always applies: the query's caller gets an error and the request ends.
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: pgConnectionString(url), query_timeout: QUERY_TIMEOUT_MS }),
  });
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
