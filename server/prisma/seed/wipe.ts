// Empties every table (keeps the schema and the migration history). Used by
// `db:reset:dev` and the server test helper — always after guard.assertNotProduction.
import type { PrismaClient } from "../../src/generated/prisma/client.js";

export async function wipeAllTables(prisma: PrismaClient): Promise<number> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return 0;
  const list = rows.map((r) => `"public"."${r.tablename.replace(/"/g, '""')}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} CASCADE`);
  return rows.length;
}
