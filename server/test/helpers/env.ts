// Preloaded before every test file (bunfig.toml). Server tests WIPE their
// database, so they run only on the Neon `test` branch — never `dev` (the
// owner's localhost data) and never `production`. No test URL = no test run.
const pooled = process.env.TEST_DATABASE_URL;
const direct = process.env.TEST_DIRECT_URL;

if (!pooled || !direct) {
  throw new Error(
    "TEST_DATABASE_URL and TEST_DIRECT_URL are missing — server tests wipe their database, so they " +
      "only run on the Neon `test` branch. Add both to server/.env (docs/env-setup.md §8)."
  );
}
if (pooled === process.env.DATABASE_URL || direct === process.env.DIRECT_URL) {
  throw new Error(
    "TEST_DATABASE_URL / TEST_DIRECT_URL point at the same database as DATABASE_URL / DIRECT_URL — " +
      "tests would wipe it. They must be the Neon `test` branch's own URLs."
  );
}

// Files a test writes go under test/ in the bucket — never dev/ or prod/.
process.env.STORAGE_PREFIX = "test";

process.env.DATABASE_URL = pooled;
process.env.DIRECT_URL = direct;

// Tests never send an email (they read EmailLog), and the seeded super-admin
// is always the documented fallback, whatever the owner's .env says.
process.env.EMAIL_MODE = "log";
process.env.EMAIL_ASSETS_URL = "";
process.env.SMTP_BACKUPS = "";
// The AI pool of a test is the made-up one in helpers/ai.ts, never a developer's keys;
// keys added "from the app" are sealed with this.
process.env.GEMINI_API_KEYS = "";
process.env.GEMINI_API_KEY = "";
process.env.GROQ_API_KEYS = "";
// The contact form's Google Sheet: a test never reaches the owner's real Sheet, whatever the .env holds.
process.env.CONTACT_SHEET_ID = "";
process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "";
process.env.GOOGLE_SERVICE_ACCOUNT_KEY = "";
process.env.KEYS_SECRET = "test-keys-secret-0123456789-abcdefghij";
delete process.env.SUPERADMIN_EMAIL;
delete process.env.SUPERADMIN_NAME;
export const TEST_CRON_SECRET = "test-cron-secret-0123456789";
process.env.CRON_SECRET = TEST_CRON_SECRET;

// The hidden gate's passphrase for the tests (never a real one). Cost 4 keeps
// the bcrypt comparison fast; the value is base64-encoded like `bun run gate:hash` prints it.
import bcrypt from "bcryptjs";

export const TEST_GATE_PASSPHRASE = "test gate passphrase 42!";
process.env.SUPERADMIN_PASSPHRASE_HASH = Buffer.from(bcrypt.hashSync(TEST_GATE_PASSPHRASE, 4), "utf8").toString("base64");
