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
import { countTry, GATE_IP_RULE, limitKey, lockedUntil, refund } from "../lib/rateLimit.js";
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

/**
 * Count one try on the single gate row BEFORE the passphrase is compared
 * (audit GE-003): tries sent at the same instant are each counted first, so
 * only as many as the limit allows are ever compared. `counted` is false when
 * the gate is already locked; `justLocked` when this try reached the limit.
 */
async function countAttempt(maxAttempts: number, lockMinutes: number): Promise<{ counted: boolean; justLocked: boolean }> {
  const now = new Date();
  const lockUntil = new Date(now.getTime() + lockMinutes * 60_000);
  // One statement: both expressions read the row's OLD failure count.
  const rows = await prisma.$queryRaw<{ locked: boolean }[]>`
    UPDATE "SuperadminGate" SET
      "lockedUntil" = CASE WHEN "failures" + 1 >= ${maxAttempts}::int THEN ${lockUntil}::timestamptz ELSE "lockedUntil" END,
      "failures" = CASE WHEN "failures" + 1 >= ${maxAttempts}::int THEN 0 ELSE "failures" + 1 END,
      "updatedAt" = ${now}::timestamptz
    WHERE "id" = 1 AND ("lockedUntil" IS NULL OR "lockedUntil" <= ${now}::timestamptz)
    RETURNING ("failures" = 0) AS "locked"`;
  if (rows[0]) return { counted: true, justLocked: rows[0].locked === true };
  // No row updated: locked, or the row is missing (then, as before, only the
  // per-address rule applies — a missing row must not shut the owner out).
  const exists = await prisma.superadminGate.findUnique({ where: { id: 1 }, select: { id: true } });
  return { counted: !exists, justLocked: false };
}

export async function unlockSuperadmin(passphrase: unknown, ip: string, turnstileToken?: unknown): Promise<UserWithCompany> {
  const ipKey = limitKey.gateIp(ip);
  if (await lockedUntil([ipKey])) throw nope();
  // A person, before anything is counted (B18): three wrong tries shut the gate
  // for everyone, so a script that could post here without a token could keep
  // the super-admin out for good. Refused with the gate's one silent answer.
  if (!(await isHuman(turnstileToken, ip))) throw nope();

  // Counted before it is compared: a locked gate (or address) turns the try away
  // here, with nothing left counted, and no bcrypt runs.
  const settings = await getSettings();
  if (!(await countTry(ipKey, GATE_IP_RULE)).counted) throw nope();
  const attempt = await countAttempt(settings.superadminMaxAttempts, settings.superadminLockMinutes);
  if (!attempt.counted) {
    await refund(ipKey, GATE_IP_RULE);
    throw nope();
  }

  // Always one full bcrypt comparison — also when no hash is configured or the
  // body is malformed — so the answer's timing says nothing.
  const typed = typeof passphrase === "string" && passphrase.length > 0 && passphrase.length <= 200 ? passphrase : null;
  const hash = typed === null ? null : config.superadminPassphraseHash;
  const matches = await verifyPassword(typed ?? "", hash);
  const user = matches ? await activeSuperadmin() : null;

  if (!user) {
    const { justLocked } = attempt;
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

  // The right passphrase is not a wrong try: the address's count goes back too.
  await refund(ipKey, GATE_IP_RULE);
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
