// The signed-in person fixes their own details on the Account page (BUG batch
// 2026-10-18, owner: "nothing typed should be lost, and people can correct it").
//
//   candidate → first name + surname (the middle name stays on the profile)
//   admin     → full name, mobile, designation
//
// Recruiters' details stay with their company's admin (S12). Both answers are a
// fresh session body so the name in the top bar changes at once.
import type { AdminDetailsValues, CandidateNameValues } from "@shared/validation/formSchemas.js";
import { indianMobile } from "@shared/validation/fieldRules.js";
import { findUserById, sessionBody, type SessionBody } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import type { Actor } from "../middleware/requireAuth.js";

const gone = () => new HttpError(401, "Please sign in to continue.", "Sign in and try again.");

/** PATCH /api/me/name — no audit row: the audit log never holds candidate data (owner decision). */
export async function updateCandidateName(actor: Actor, input: CandidateNameValues): Promise<SessionBody> {
  await prisma.user.update({
    where: { id: actor.id },
    data: { firstName: input.firstName, surname: input.surname, name: `${input.firstName} ${input.surname}` },
  });
  const user = await findUserById(actor.id);
  if (!user) throw gone();
  return sessionBody(user);
}

/** PATCH /api/me/details — the admin's own row, audited for their company. */
export async function updateAdminDetails(actor: Actor, input: AdminDetailsValues): Promise<SessionBody> {
  const before = await findUserById(actor.id);
  if (!before) throw gone();
  const phone = indianMobile(input.phone);
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id: actor.id }, data: { name: input.name, phone, designation: input.designation || null } });
    await audit(tx, user, {
      companyId: user.companyId,
      action: "user.details-updated",
      targetType: "user",
      targetId: user.id,
      summary: before.name === user.name ? `${user.name} updated their own details.` : `${before.name} changed their name to ${user.name}.`,
    });
  });
  const user = await findUserById(actor.id);
  if (!user) throw gone();
  return sessionBody(user);
}
