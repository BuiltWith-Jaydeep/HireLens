// `bun run db:deploy:test` — applies new migrations to the Neon `test` branch.
// Run it after every new migration, or the tests meet an old schema.
import { spawnSync } from "node:child_process";

const direct = process.env.TEST_DIRECT_URL;
if (!direct) throw new Error("TEST_DIRECT_URL is missing — add it to server/.env (docs/env-setup.md §1).");

const run = spawnSync("bunx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, DIRECT_URL: direct },
});
process.exit(run.status ?? 1);
