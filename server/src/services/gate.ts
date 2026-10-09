// POST /api/auth/superadmin — the hidden gate (signup-and-approval-flow.md §11).
// The passphrase is compared with a bcrypt hash from the server's environment;
// it is never stored, logged or sent back. Every refusal is the SAME answer —
// wrong passphrase, locked gate, no hash configured, too many tries — so the
// page can stay silent. After `superadminMaxAttempts` wrong tries the gate
// stays shut for `superadminLockMinutes`, even for the right passphrase; the
// counter is one row in Postgres, so it survives restarts and cold starts.
import { findUserById, type UserWithCompany } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { config } from "../config.js";
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { verifyPassword } from "../lib/password.js";
import { GATE_IP_RULE, limitKey, lockedUntil, recordFailure } from "../lib/rateLimit.js";
import { getSettings } from "../lib/settings.js";
import { isHuman } from "../lib/turnstile.js";

const GATE_TARGET = "superadmin-gate";

const nope = () => new HttpError(401, "Not available.");

async function activeSuperadmin(): Promise<UserWithCompany | null> {
  const row = await prisma.user.findFirst({
    where: { role: "superadmin", status: "active", deletedAt: null },
    select: { id: true },
  });
  return row ? findUserById(row.id) : null;
}

/** Count one wrong try on the single gate row; true when it just locked. */
async function countFailure(maxAttempts: number, lockMinutes: number): Promise<boolean> {
  const now = new Date();
  const lockUntil = new Date(now.getTime() + lockMinutes * 60_000);
  // One statement: both expressions read the row's OLD failure count.
  const rows = await prisma.$queryRaw<{ locked: boolean }[]>`
    UPDATE "SuperadminGate" SET
      "lockedUntil" = CASE WHEN "failures" + 1 >= ${maxAttempts}::int THEN ${lockUntil}::timestamptz ELSE "lockedUntil" END,
      "failures" = CASE WHEN "failures" + 1 >= ${maxAttempts}::int THEN 0 ELSE "failures" + 1 END,
      "updatedAt" = ${now}::timestamptz
    WHERE "id" = 1
    RETURNING ("failures" = 0) AS "locked"`;
  return rows[0]?.locked === true;
}

export async function unlockSuperadmin(passphrase: unknown, ip: string, turnstileToken?: unknown): Promise<UserWithCompany> {
  const ipKey = limitKey.gateIp(ip);
  if (await lockedUntil([ipKey])) throw nope();
  // A person, before anything is counted (B18): three wrong tries shut the gate
  // for everyone, so a script that could post here without a token could keep
  // the super-admin out for good. Refused with the gate's one silent answer.
  if (!(await isHuman(turnstileToken, ip))) throw nope();

  const gate = await prisma.superadminGate.findUnique({ where: { id: 1 } });
  if (gate?.lockedUntil && gate.lockedUntil.getTime() > Date.now()) throw nope();

  // Always one full bcrypt comparison — also when no hash is configured or the
  // body is malformed — so the answer's timing says nothing.
  const typed = typeof passphrase === "string" && passphrase.length > 0 && passphrase.length <= 200 ? passphrase : null;
  const hash = typed === null ? null : config.superadminPassphraseHash;
  const matches = await verifyPassword(typed ?? "", hash);
  const user = matches ? await activeSuperadmin() : null;

  if (!user) {
    const settings = await getSettings();
    const justLocked = await countFailure(settings.superadminMaxAttempts, settings.superadminLockMinutes);
    await recordFailure(ipKey, GATE_IP_RULE);
    await audit(prisma, null, {
      companyId: null,
      action: "superadmin.login-failed",
      targetType: "session",
      targetId: GATE_TARGET,
      summary: "A wrong passphrase was entered at the super-admin gate.",
    });
    if (justLocked) {
      await audit(prisma, null, {
        companyId: null,
        action: "superadmin.gate-locked",
        targetType: "session",
        targetId: GATE_TARGET,
        summary: `The super-admin gate was locked for ${settings.superadminLockMinutes} minutes after ${settings.superadminMaxAttempts} wrong passphrases.`,
      });
    }
    throw nope();
  }

  await prisma.$transaction(async (tx) => {
    await tx.superadminGate.updateMany({ where: { id: 1 }, data: { failures: 0, lockedUntil: null } });
    await audit(tx, user, {
      companyId: null,
      action: "superadmin.login",
      targetType: "session",
      targetId: user.id,
      summary: "Opened the super-admin panel.",
    });
  });
  return user;
}
