// An invited recruiter's first login (signup-and-approval-flow.md §5): the
// login answered `setup-account` with a 30-minute ticket and emailed a code;
// here the code proves the email and their own password replaces the
// temporary one. Ported from the mock's completeAccountSetup / resendSetupCode.
import bcrypt from "bcryptjs";
import type { SetupInput } from "@shared/validation/auth.js";
import { passwordProblem } from "@shared/validation/auth.js";
import { companyIsDisabled, findUserById, type UserWithCompany } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { checkCode, issueCode, resendSeconds, useCode } from "../lib/codes.js";
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { hashPassword } from "../lib/password.js";
import { setupTicketId } from "./login.js";

const expired = () =>
  new HttpError(400, "This setup link has expired.", "Log in again with your temporary password to get a new code.");

/** The invited user a live ticket belongs to. The actor of both setup routes
 *  comes from here — never from an id or email in the request. */
async function ticketUser(token: string): Promise<UserWithCompany> {
  const ticket = await prisma.setupTicket.findUnique({ where: { id: setupTicketId(token) } });
  if (!ticket || ticket.expiresAt.getTime() < Date.now()) throw expired();
  const user = await findUserById(ticket.userId);
  if (!user || user.deletedAt || user.status !== "invited") throw expired();
  if (companyIsDisabled(user)) {
    throw new HttpError(
      403,
      `${user.company!.name}'s HireLens account is disabled, so its team can't log in.`,
      "Your company's admin can contact HireLens support.",
      "company-disabled"
    );
  }
  return user;
}

/** POST /api/auth/setup/resend */
export async function resendSetupCode(token: string): Promise<{ resendIn: number }> {
  await issueCode(await ticketUser(token), "account-setup");
  return { resendIn: await resendSeconds() };
}

/** POST /api/auth/setup — returns the now-active user to sign in. */
export async function completeSetup(input: SetupInput): Promise<UserWithCompany> {
  const user = await ticketUser(input.ticket);

  const problem = passwordProblem(input.password);
  if (problem) throw new HttpError(400, `That password is too weak. ${problem}`, "Choose a stronger password.");
  if (user.passwordHash && (await bcrypt.compare(input.password, user.passwordHash))) {
    throw new HttpError(400, "Choose a new password — not the temporary one.", "Pick something only you know.");
  }

  const codeId = await checkCode(user, "account-setup", input.code);
  const passwordHash = await hashPassword(input.password);

  // All or nothing: the code is used up, the account becomes active with its
  // own password, every ticket is gone, and the audit row is written — or none of it.
  await prisma.$transaction(async (tx) => {
    if (!(await useCode(tx, codeId))) {
      throw new HttpError(400, "There's no active code for this email.", "Ask for a new code.");
    }
    const changed = await tx.user.updateMany({
      where: { id: user.id, status: "invited", deletedAt: null },
      data: {
        passwordHash,
        status: "active",
        emailVerifiedAt: new Date(),
        tempPasswordIssuedAt: null,
        // Anything issued before the password changed stops working.
        tokenVersion: { increment: 1 },
      },
    });
    if (changed.count !== 1) throw expired();
    await tx.setupTicket.deleteMany({ where: { userId: user.id } });
    await audit(tx, user, {
      companyId: user.companyId,
      action: "user.setup-completed",
      targetType: "user",
      targetId: user.id,
      summary: `${user.name} verified ${user.email} and set their own password.`,
    });
  });

  const active = await findUserById(user.id);
  if (!active) throw expired();
  return active;
}
