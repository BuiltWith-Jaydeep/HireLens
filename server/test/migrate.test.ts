// "Migrate an empty database from zero" (phases.md B3): a throw-away database
// on the test branch gets every migration with `prisma migrate deploy`, is
// checked, then dropped. Nothing in the real dev database is touched.
import { afterAll, describe, expect, test } from "bun:test";
import pg from "pg";
import { pgConnectionString } from "../src/lib/pgUrl.js";

const direct = process.env.DIRECT_URL;
const dbName = `hl_migtest_${Date.now().toString(36)}`;
const urlFor = (name: string) => {
  const u = new URL(direct!);
  u.pathname = `/${name}`;
  return u.toString();
};

/** Run one statement on the test branch's default database. Neon now and then
 *  drops a fresh connection ("Connection terminated unexpectedly") — retry once. */
async function admin(sql: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const c = new pg.Client({ connectionString: pgConnectionString(direct!) });
    c.on("error", () => {}); // a dropped socket must reject the query, not crash the run
    try {
      await c.connect();
      await c.query(sql);
      return;
    } catch (err) {
      if (attempt >= 2) throw err;
    } finally {
      await c.end().catch(() => {});
    }
  }
}

describe("migrations", () => {
  afterAll(async () => {
    await admin(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  }, 60_000);

  test(
    "an empty database migrates from zero to the full schema",
    async () => {
      expect(direct, "DIRECT_URL must be set in server/.env").toBeTruthy();
      await admin(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`); // a retry may find it already created
      await admin(`CREATE DATABASE "${dbName}"`);

      const proc = Bun.spawn(["bunx", "prisma", "migrate", "deploy"], {
        cwd: `${import.meta.dir}/..`,
        env: { ...process.env, DIRECT_URL: urlFor(dbName) },
        stdout: "pipe",
        stderr: "pipe",
      });
      const [code, out, err] = await Promise.all([proc.exited, new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
      expect(code, `${out}\n${err}`).toBe(0);
      expect(out).toContain(dbName); // proves it ran against the throw-away database

      const c = new pg.Client({ connectionString: pgConnectionString(urlFor(dbName)) });
      await c.connect();
      try {
        const tables = await c.query(
          `SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
        );
        expect(tables.rows[0].n).toBe(29);
        const checks = await c.query(
          `SELECT count(*)::int AS n FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace`
        );
        expect(checks.rows[0].n).toBe(75); // 71 + the four of the B19 profile fields
        const partial = await c.query(
          `SELECT count(*)::int AS n FROM pg_indexes WHERE schemaname = 'public' AND indexdef LIKE '%WHERE%'`
        );
        expect(partial.rows[0].n).toBe(7);
      } finally {
        await c.end();
      }
    },
    180_000
  );
});
