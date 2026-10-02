// GET /api/me/account-status — "is this session's account still allowed in?"
// The client asks on page load and on every route change, and signs the user
// out with a plain reason for anything but "active" (RoleRoute).
//
// Unlike requireAuth (one 401 for everything), this route names WHY, so the
// person is told "your account was disabled" rather than a bare "session
// ended". It only ever describes the caller's own account: the id comes from
// their genuinely signed cookie.
import type { UserStatus } from "@shared/types/index.js";
import { companyIsDisabled, findUserById } from "../lib/accounts.js";
import { enums } from "../lib/enums.js";
import type { SessionClaims } from "../lib/session.js";

export type AccountStatus = UserStatus | "deleted" | "missing" | "company-disabled";

/** `null` = the session itself is no longer valid (the caller answers 401). */
export async function accountStatus(claims: SessionClaims): Promise<AccountStatus | null> {
  const user = await findUserById(claims.sub);
  if (!user) return "missing";
  if (user.deletedAt) return "deleted";
  if (companyIsDisabled(user)) return "company-disabled";
  if (user.status !== "active") return enums.userStatus.fromDb(user.status);
  // Active, but this cookie was issued before a logout / password change.
  if (user.tokenVersion !== claims.tv) return null;
  return "active";
}
