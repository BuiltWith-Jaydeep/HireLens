// Who is asking, and may they? (phases.md §1 rule 3, B5)
//
// The actor comes ONLY from the session cookie. The cookie proves an id and a
// tokenVersion; everything else — role, company, status — is read from the
// database on every request, so disabling a user, deleting them, resetting
// their password or disabling their company bites on their very next call.
//
// Every refusal here is a denial: nothing below "fails open".
import type { RequestHandler, Response } from "express";
import type { Role } from "@shared/types/index.js";
import { companyIsDisabled, findUserById, type UserWithCompany } from "../lib/accounts.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { sessionFromRequest } from "../lib/session.js";

/** The signed-in user of this request, as the routes use them. */
export interface Actor {
  id: string;
  role: Role;
  /** Null for candidates and the super-admin. */
  companyId: string | null;
  user: UserWithCompany;
}

/** One answer for every reason a session isn't good — it says nothing about why. */
const signedOut = () => new HttpError(401, "Please sign in to continue.", "Sign in and try again.");
const forbidden = () => new HttpError(403, "You don't have access to this.", "Go back to your dashboard.");
const notFound = () => new HttpError(404, "We couldn't find what you were looking for.");

export const requireAuth: RequestHandler = async (req, res, next) => {
  const claims = sessionFromRequest(req);
  if (!claims) throw signedOut();
  const user = await findUserById(claims.sub);
  if (
    !user ||
    user.deletedAt ||
    user.tokenVersion !== claims.tv ||
    user.status !== "active" ||
    companyIsDisabled(user)
  ) {
    throw signedOut();
  }
  const actor: Actor = { id: user.id, role: enums.role.fromDb(user.role), companyId: user.companyId, user };
  res.locals.actor = actor;
  next();
};

/**
 * For routes a guest may call too (an upload during signup): attaches the
 * actor when the session is good, and carries on as a guest when it isn't.
 */
export const optionalAuth: RequestHandler = async (req, res, next) => {
  const claims = sessionFromRequest(req);
  const user = claims ? await findUserById(claims.sub) : null;
  if (
    claims &&
    user &&
    !user.deletedAt &&
    user.tokenVersion === claims.tv &&
    user.status === "active" &&
    !companyIsDisabled(user)
  ) {
    const actor: Actor = { id: user.id, role: enums.role.fromDb(user.role), companyId: user.companyId, user };
    res.locals.actor = actor;
  }
  next();
};

/** The signed-in user, or null for a guest (after `optionalAuth`). */
export function actorOrNull(res: Response): Actor | null {
  return (res.locals.actor as Actor | undefined) ?? null;
}

/** The actor `requireAuth` attached. Throws 401 if a route forgot the guard. */
export function actorOf(res: Response): Actor {
  const actor = res.locals.actor as Actor | undefined;
  if (!actor) throw signedOut();
  return actor;
}

/** Signed in AND one of these roles (403 otherwise). */
export function requireRole(...roles: Role[]): RequestHandler[] {
  return [
    requireAuth,
    (_req, res, next) => {
      if (!roles.includes(actorOf(res).role)) throw forbidden();
      next();
    },
  ];
}

const inActiveCompany: RequestHandler = (_req, res, next) => {
  const { user } = actorOf(res);
  if (!user.company || user.company.status !== "active") throw forbidden();
  next();
};

/** A recruiter or admin of an ACTIVE company (templates, company reads). */
export const requireCompanyMember: RequestHandler[] = [...requireRole("admin", "recruiter"), inActiveCompany];

/** The admin of an ACTIVE company — every /api/admin/* route. */
export const requireCompanyAdmin: RequestHandler[] = [...requireRole("admin"), inActiveCompany];

/** The HireLens super-admin — every /api/super/* route. */
export const requireSuperAdmin: RequestHandler[] = requireRole("superadmin");

/** These roles inside an ACTIVE company, or the super-admin (who has none). */
const companyRolesOrSuperAdmin = (...roles: Role[]): RequestHandler[] => [
  ...requireRole(...roles, "superadmin"),
  (req, res, next) => (actorOf(res).role === "superadmin" ? next() : inActiveCompany(req, res, next)),
];

/** /api/templates — a company's admin and recruiters (their company's and the
 *  global templates) and the super-admin (the global ones). */
export const requireCompanyMemberOrSuperAdmin: RequestHandler[] = companyRolesOrSuperAdmin("admin", "recruiter");

/** /api/audit — a company's admin (own company) and the super-admin (all). */
export const requireCompanyAdminOrSuperAdmin: RequestHandler[] = companyRolesOrSuperAdmin("admin");

/**
 * Company scope (phases.md §1 rule 4): a company-owned row must belong to the
 * ACTOR's company. Another company's row answers the same 404 as a missing
 * one, so its existence never leaks. `resourceCompanyId` comes from the row
 * that was loaded — never from the request's body, query or URL.
 */
export function assertSameCompany(actor: Actor, resourceCompanyId: string | null | undefined): void {
  if (!actor.companyId || !resourceCompanyId || actor.companyId !== resourceCompanyId) throw notFound();
}
