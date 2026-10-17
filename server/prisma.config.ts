// Prisma CLI config (migrate, studio, generate). Tooling only — like the seed
// scripts, it reads the environment directly; the app reads it through src/config.ts.
//
// Migrations use the DIRECT (non-pooled) Neon URL: the pooler breaks migration
// locks. The app itself connects with the pooled DATABASE_URL (src/lib/db.ts).
// The Prisma CLI runs as its own process, so `bun run` doesn't hand it
// server/.env — load it here. Node's built-in loader never overwrites a variable
// that is already set (tests point DIRECT_URL elsewhere). Under bun the call
// doesn't exist, but bun loads .env itself; on Vercel there is no file — both no-ops.
import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file, or running under bun: the variables are already in the environment.
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "bun prisma/seed/index.ts",
  },
  datasource: {
    // Empty is fine for `prisma generate`; migrate/studio fail with a clear message.
    url: process.env.DIRECT_URL ?? "",
    // CI only: a throwaway Postgres that `migrate diff --from-migrations` replays
    // the migrations into (Prisma 7 takes it only from here). Unset everywhere else.
    ...(process.env.SHADOW_DATABASE_URL ? { shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL } : {}),
  },
});
