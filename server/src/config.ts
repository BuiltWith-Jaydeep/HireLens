// The ONLY file that reads process.env. Everything else imports `config`.
// Each phase adds the variables it starts using (DB in B3, storage in B6, email in B7…).
// Exceptions (tooling, never part of the running app): prisma.config.ts and
// the seed scripts under prisma/seed/.
import { z } from "zod";

const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

/** "1d", "12h", "30m", "45s" → seconds. */
function durationSeconds(value: string): number {
  const unit = { s: 1, m: 60, h: 3600, d: 86400 }[value.slice(-1) as "s" | "m" | "h" | "d"];
  return Number(value.slice(0, -1)) * unit;
}

/**
 * The gate's bcrypt hash. A bcrypt hash is full of `$`, which .env loaders
 * expand as variables, so the value is stored base64-encoded
 * (`bun run gate:hash` prints it); a raw hash is accepted too (Vercel).
 */
function decodePassphraseHash(value: string): string {
  if (value.startsWith("$2")) return value;
  return Buffer.from(value, "base64").toString("utf8");
}

/** "a, b,a" (+ more lists) → ["a", "b"]: trimmed, no blanks, no repeats. */
function keyList(...lists: (string | undefined)[]): string[] {
  return [...new Set(lists.flatMap((list) => (list ?? "").split(",")).map((key) => key.trim()).filter(Boolean))];
}

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  // Vercel Preview has no CLIENT_URL — it falls back to the deployment's own URL.
  CLIENT_URL: z.url().optional(),
  VERCEL_URL: z.string().min(1).optional(),
  // Vercel sets it to the project's production domain (no scheme) on every deployment.
  VERCEL_PROJECT_PRODUCTION_URL: z.string().min(1).optional(),
  // Set by Vercel on every deployment (NODE_ENV is deliberately not set there).
  VERCEL: z.string().optional(),
  // Vercel's own "which deployment is this": production / preview / development.
  // Production is read from here (audit GA-007): NODE_ENV stays unset on Vercel,
  // because a NODE_ENV=production build would skip the devDependencies it needs.
  VERCEL_ENV: z.string().optional(),
  JWT_SECRET: z.string().min(32, "must be at least 32 characters"),
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^[1-9]\d*[smhd]$/, 'must look like "1d", "12h", "30m" or "45s"')
    .default("1d"),
  // Neon's POOLED url (many function instances). Migrations use DIRECT_URL (prisma.config.ts).
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "must be a postgresql:// connection string"),
  // File storage — Backblaze B2 through its S3-compatible API (B6).
  S3_ENDPOINT: z.url("must be the bucket's https://s3.<region>.backblazeb2.com endpoint"),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  // Every object key starts with this folder: "dev" locally, "prod" in production, "test" in tests.
  STORAGE_PREFIX: z
    .string()
    .regex(/^[a-z0-9-]+$/, 'must be one lower-case word such as "dev" or "prod"')
    .default("dev"),
  // Hidden super-admin gate (B5). Empty = the gate never opens.
  SUPERADMIN_PASSPHRASE_HASH: z
    .string()
    .trim()
    .transform((v) => (v ? decodePassphraseHash(v) : undefined))
    .refine((v) => v === undefined || BCRYPT_HASH.test(v), "must be the value printed by `bun run gate:hash`")
    .optional(),
  // Email (B7). "log" only records each email in EmailLog; "send" also delivers it.
  EMAIL_MODE: z.enum(["send", "log"]).default("log"),
  EMAIL_PROVIDER: z.enum(["gmail", "resend"]).default("gmail"),
  EMAIL_FROM: z.string().trim().optional(),
  SMTP_USER: z.string().trim().optional(),
  SMTP_PASS: z.string().trim().optional(),
  // More Gmail senders (B15), "address:app-password" separated by commas. Used
  // after SMTP_USER: when a send fails, and when its share of the day is used.
  SMTP_BACKUPS: z
    .string()
    .trim()
    .optional()
    .refine(
      (v) => !v || v.split(",").every((pair) => /^[^\s:@,]+@[^\s:@,]+:[^\s:,]+$/.test(pair.trim())),
      "must look like a@gmail.com:apppassword,b@gmail.com:apppassword"
    ),
  RESEND_API_KEY: z.string().trim().optional(),
  // Where an email's pictures are loaded from (B15): a public folder holding the
  // files of src/lib/email/heroes/. Empty = they travel inside the email, which
  // Gmail lists as attached files under the subject.
  EMAIL_ASSETS_URL: z
    .string()
    .trim()
    .transform((v) => v || undefined)
    .pipe(z.string().url().startsWith("https://").optional())
    .optional(),
  // The address a reader can write to, shown in every email's footer (B15).
  SUPPORT_EMAIL: z.string().trim().email().default("support@hirelens.app"),
  // Cloudflare Turnstile (B7: signups and "send code"). Never checked in tests.
  // Empty = every check fails, so a forgotten secret can't switch the CAPTCHA off.
  TURNSTILE_SECRET_KEY: z.string().trim().optional(),
  // The contact form's Google Sheet (Phase 9). A service account that can edit
  // ONLY that one sheet; all three empty = messages are kept in the database and
  // wait. The key is the private_key of the account's JSON (write each line break as a backslash and an n).
  CONTACT_SHEET_ID: z.string().trim().optional(),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().trim().optional(),
  GOOGLE_SERVICE_ACCOUNT_KEY: z.string().optional(),
  // Protects /api/internal/sweep. Empty = the route refuses everyone.
  CRON_SECRET: z.string().trim().optional(),
  // Sentry (B19 step 8): where unexpected errors are reported. Empty = not reported.
  SENTRY_DSN: z
    .string()
    .trim()
    .transform((v) => v || undefined)
    .pipe(z.string().url().optional())
    .optional(),
  // Encrypts the AI keys the super-admin adds from the app (B15b). Empty = keys
  // can't be added there. Changing it makes the stored keys unreadable.
  KEYS_SECRET: z
    .string()
    .trim()
    .refine((v) => v === "" || v.length >= 32, "must be at least 32 characters")
    .optional(),
  // AI (B13). GEMINI_API_KEYS is a pool, tried left to right; GEMINI_API_KEY
  // (single) joins it at the end. No key at all = nothing is scored.
  GEMINI_API_KEYS: z.string().trim().optional(),
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  // The backup provider: asked only when no Gemini key can answer. Text only.
  GROQ_API_KEYS: z.string().trim().optional(),
  GROQ_MODEL: z.string().trim().min(1).default("openai/gpt-oss-120b"),
  // Search by meaning (B13b): the Gemini model that turns a text into numbers.
  // Changing it means every stored row must be made again (bun run ai:embed).
  GEMINI_EMBED_MODEL: z.string().trim().min(1).default("gemini-embedding-2"),
});

export interface Config {
  nodeEnv: "development" | "test" | "production";
  isProduction: boolean;
  isTest: boolean;
  /** Where this copy runs, as error reports name it: VERCEL_ENV ("production",
   *  "preview") on Vercel, otherwise nodeEnv. */
  deployEnv: string;
  sentryDsn: string | null;
  port: number;
  clientUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  /** Lifetime of a session (the JWT and its cookie), from JWT_EXPIRES_IN. */
  sessionTtlSeconds: number;
  /** The session cookie is HTTPS-only: production, and every Vercel deployment. */
  secureCookies: boolean;
  /** Only Vercel's proxy may tell us the caller's IP (it overwrites X-Forwarded-For). */
  trustProxy: boolean;
  databaseUrl: string;
  storage: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    /** The folder every object key lives under (dev / prod / test). */
    prefix: string;
  };
  /** bcrypt hash of the hidden gate's passphrase; null = the gate never opens. */
  superadminPassphraseHash: string | null;
  email: {
    /** False = emails are only recorded in EmailLog (tests, always). */
    send: boolean;
    provider: "gmail" | "resend";
    from: string;
    smtpUser: string;
    smtpPass: string;
    /** Every Gmail account that may send, in the order to try (SMTP_USER first). */
    senders: { user: string; pass: string }[];
    resendApiKey: string;
    /** Where the links in an email lead: CLIENT_URL, else the live site's own
     *  domain on Vercel (never a one-off deployment address), else localhost. */
    linkBase: string;
    /** Public folder of the email pictures, no trailing slash; null = sent inside the email. */
    assetsUrl: string | null;
    /** Shown in the footer of every email. */
    support: string;
  };
  /** null = every Turnstile check fails. */
  turnstileSecret: string | null;
  /** The contact form's Google Sheet; null = messages wait in the database. */
  contactSheet: { id: string; email: string; key: string } | null;
  /** null = the sweep route refuses everyone. */
  cronSecret: string | null;
  /** null = AI keys can't be added from the app. */
  keysSecret: string | null;
  ai: {
    /** The key pool, in the order to try: every Gemini key, then the backup's.
     *  A key is never logged, and is sent only to its own provider. */
    keys: { provider: "gemini" | "groq"; key: string }[];
    models: { gemini: string; groq: string };
    /** The embedding model (Gemini keys only — Groq has none). */
    embedModel: string;
  };
}

type Env = Record<string, string | undefined>;

/** Validates the environment; throws one readable error naming every bad variable. */
/** One sending account per address, case ignored, the first listing wins (audit
 *  GD-012): the same address twice would double the day's budget for one real
 *  Gmail account — exactly what Gmail suspends. */
export function uniqueSenders<T extends { user: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((s) => {
    const key = s.user.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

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
  const onVercel = Boolean(e.VERCEL);
  // Tests stay tests; otherwise a Vercel production deployment is production
  // whatever NODE_ENV says (a Preview stays development-like).
  const nodeEnv = e.NODE_ENV === "test" ? "test" : e.VERCEL_ENV === "production" ? "production" : e.NODE_ENV;
  // Tests never send, whatever .env says.
  const send = e.EMAIL_MODE === "send" && nodeEnv !== "test";
  if (send) {
    const missing =
      e.EMAIL_PROVIDER === "gmail"
        ? (["EMAIL_FROM", "SMTP_USER", "SMTP_PASS"] as const).filter((name) => !e[name])
        : (["EMAIL_FROM", "RESEND_API_KEY"] as const).filter((name) => !e[name]);
    if (missing.length > 0) {
      throw new Error(
        `Invalid server environment — fix server/.env (see docs/env-setup.md):\n${missing
          .map((name) => `  - ${name} is missing (EMAIL_MODE=send with EMAIL_PROVIDER=${e.EMAIL_PROVIDER})`)
          .join("\n")}`
      );
    }
  }
  return {
    nodeEnv,
    isProduction: nodeEnv === "production",
    isTest: nodeEnv === "test",
    deployEnv: e.VERCEL_ENV || nodeEnv,
    sentryDsn: e.SENTRY_DSN ?? null,
    port: e.PORT,
    clientUrl:
      e.CLIENT_URL ?? (e.VERCEL_URL ? `https://${e.VERCEL_URL}` : "http://localhost:5173"),
    jwtSecret: e.JWT_SECRET,
    jwtExpiresIn: e.JWT_EXPIRES_IN,
    sessionTtlSeconds: durationSeconds(e.JWT_EXPIRES_IN),
    secureCookies: nodeEnv === "production" || onVercel,
    trustProxy: onVercel,
    databaseUrl: e.DATABASE_URL,
    storage: {
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      bucket: e.S3_BUCKET,
      accessKeyId: e.S3_ACCESS_KEY_ID,
      secretAccessKey: e.S3_SECRET_ACCESS_KEY,
      prefix: e.STORAGE_PREFIX,
    },
    superadminPassphraseHash: e.SUPERADMIN_PASSPHRASE_HASH ?? null,
    email: {
      send,
      provider: e.EMAIL_PROVIDER,
      from: e.EMAIL_FROM || "HireLens <no-reply@hirelens.app>",
      smtpUser: e.SMTP_USER ?? "",
      smtpPass: e.SMTP_PASS ?? "",
      senders: uniqueSenders([
        ...(e.SMTP_USER && e.SMTP_PASS ? [{ user: e.SMTP_USER, pass: e.SMTP_PASS }] : []),
        ...(e.SMTP_BACKUPS ?? "")
          .split(",")
          .map((pair) => pair.trim())
          .filter(Boolean)
          .map((pair) => ({ user: pair.slice(0, pair.indexOf(":")), pass: pair.slice(pair.indexOf(":") + 1) })),
      ]),
      resendApiKey: e.RESEND_API_KEY ?? "",
      linkBase: (
        e.CLIENT_URL ??
        (e.VERCEL_PROJECT_PRODUCTION_URL
          ? `https://${e.VERCEL_PROJECT_PRODUCTION_URL}`
          : e.VERCEL_URL
            ? `https://${e.VERCEL_URL}`
            : "http://localhost:5173")
      ).replace(/\/+$/, ""),
      assetsUrl: e.EMAIL_ASSETS_URL ? e.EMAIL_ASSETS_URL.replace(/\/+$/, "") : null,
      support: e.SUPPORT_EMAIL,
    },
    turnstileSecret: e.TURNSTILE_SECRET_KEY || null,
    contactSheet:
      e.CONTACT_SHEET_ID && e.GOOGLE_SERVICE_ACCOUNT_EMAIL && e.GOOGLE_SERVICE_ACCOUNT_KEY
        ? {
            id: e.CONTACT_SHEET_ID,
            email: e.GOOGLE_SERVICE_ACCOUNT_EMAIL,
            key: e.GOOGLE_SERVICE_ACCOUNT_KEY.replace(/\\n/g, "\n"),
          }
        : null,
    cronSecret: e.CRON_SECRET || null,
    keysSecret: e.KEYS_SECRET || null,
    ai: {
      keys: [
        ...keyList(e.GEMINI_API_KEYS, e.GEMINI_API_KEY).map((key) => ({ provider: "gemini" as const, key })),
        ...keyList(e.GROQ_API_KEYS).map((key) => ({ provider: "groq" as const, key })),
      ],
      models: { gemini: e.GEMINI_MODEL, groq: e.GROQ_MODEL },
      embedModel: e.GEMINI_EMBED_MODEL,
    },
  };
}

export const config = loadConfig(process.env);
