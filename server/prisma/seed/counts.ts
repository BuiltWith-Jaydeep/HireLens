// Row counts per table — printed after seeding and compared by the tests.
import type { PrismaClient } from "../../src/generated/prisma/client.js";

export async function tableCounts(prisma: PrismaClient): Promise<Record<string, number>> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
    ORDER BY tablename`;
  const counts: Record<string, number> = {};
  for (const { tablename } of rows) {
    const [row] = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM "public"."${tablename.replace(/"/g, '""')}"`
    );
    counts[tablename] = Number(row?.n ?? 0);
  }
  return counts;
}
