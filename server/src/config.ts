// The ONLY file that reads process.env. Everything else imports `config`.
// Each phase adds the variables it starts using (DB in B3, storage in B6, email in B7…).
// Exceptions (tooling, never part of the running app): prisma.config.ts and
// the seed scripts under prisma/seed/.
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  // Vercel Preview has no CLIENT_URL — it falls back to the deployment's own URL.
  CLIENT_URL: z.url().optional(),
  VERCEL_URL: z.string().min(1).optional(),
  JWT_SECRET: z.string().min(32, "must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().min(1).default("1d"),
  // Neon's POOLED url (many function instances). Migrations use DIRECT_URL (prisma.config.ts).
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "must be a postgresql:// connection string"),
});

export interface Config {
  nodeEnv: "development" | "test" | "production";
  isProduction: boolean;
  isTest: boolean;
  port: number;
  clientUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  databaseUrl: string;
}

type Env = Record<string, string | undefined>;

/** Validates the environment; throws one readable error naming every bad variable. */
export function loadConfig(env: Env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => {
      const name = issue.path.join(".");
      return env[name] === undefined
        ? `  - ${name} is missing`
        : `  - ${name}: ${issue.message}`;
    });
    throw new Error(
      `Invalid server environment — fix server/.env (see docs/env-setup.md):\n${problems.join("\n")}`
    );
  }
  const e = parsed.data;
  return {
    nodeEnv: e.NODE_ENV,
    isProduction: e.NODE_ENV === "production",
    isTest: e.NODE_ENV === "test",
    port: e.PORT,
    clientUrl:
      e.CLIENT_URL ?? (e.VERCEL_URL ? `https://${e.VERCEL_URL}` : "http://localhost:5173"),
    jwtSecret: e.JWT_SECRET,
    jwtExpiresIn: e.JWT_EXPIRES_IN,
    databaseUrl: e.DATABASE_URL,
  };
}

export const config = loadConfig(process.env);
