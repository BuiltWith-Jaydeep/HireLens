// The fake server's pipeline templates: the in-app mock body of
// lib/api/templates.ts, which moved to HTTP in phases.md B8. The MSW handlers
// call these with the fake session's user as the actor; the real rules live in
// server/src/services/templates.ts and are tested there with Supertest.
//
//   global   rows: offered to every company; managed by the super-admin;
//            exactly one is the default.
//   company  rows: saved by a company's admin or recruiters; visible only
//            inside that company. The creator or the company's admin may edit
//            or delete one.

import type { PipelineTemplate, PipelineTemplateInput } from "@shared/types";
import { buildPipeline, validatePipeline } from "@shared/pipeline";
import { COMPANY_TEMPLATE_LIMIT, TEMPLATE_DESCRIPTION_MAX, TEMPLATE_NAME_MAX } from "@shared/validation/platform";
import { ApiError, clone, nextId } from "../../lib/api/client";
import { audit } from "../../lib/api/internal";
import { db } from "../../lib/api/store";

function actor(userId: string) {
  const u = db.users.find((x) => x.id === userId && !x.deletedAt && x.status === "active");
  if (!u || u.role === "candidate") {
    throw new ApiError("You don't have access to pipeline templates.", 403, "Go back to your dashboard.");
  }
  return u;
}

/** The templates a user may use: every global one, plus their company's. */
function visibleTo(user: { role: string; companyId?: string | null }): PipelineTemplate[] {
  return db.templates.filter(
    (t) => t.scope === "global" || (user.role !== "superadmin" && t.companyId === user.companyId)
  );
}

/** GET /api/templates — global first (default first), then the company's. */
export function fakeGetTemplates(userId: string): PipelineTemplate[] {
  const u = actor(userId);
  const rank = (t: PipelineTemplate) => (t.scope === "global" ? (t.isDefault ? 0 : 1) : 2);
  return clone(visibleTo(u).sort((a, b) => rank(a) - rank(b)));
}

function validate(input: PipelineTemplateInput, pool: PipelineTemplate[], exceptId?: string) {
  const name = (input.name ?? "").trim();
  const description = (input.description ?? "").trim();
  if (name.length < 2 || name.length > TEMPLATE_NAME_MAX) {
    throw new ApiError(`Name the template in 2–${TEMPLATE_NAME_MAX} characters.`, 400, "Fix the name and save again.");
  }
  if (description.length > TEMPLATE_DESCRIPTION_MAX) {
    throw new ApiError(`Keep the description under ${TEMPLATE_DESCRIPTION_MAX} characters.`, 400, "Shorten it and save again.");
  }
  if (pool.some((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase())) {
    throw new ApiError(`A template called "${name}" already exists.`, 409, "Pick a different name.");
  }
  const stages = (input.stages ?? []).map((s) => s.trim());
  const issues = validatePipeline(buildPipeline(stages, input.examStages ?? []));
  if (issues.length) {
    throw new ApiError(`The stages aren't valid: ${issues[0].message}`, 400, "Fix the pipeline first.");
  }
  return {
    name,
    description,
    stages,
    examStages: (input.examStages ?? []).filter((n) => stages.slice(1, -1).includes(n)),
  };
}

/** POST /api/templates — a company template (admin/recruiter) or a global one
 *  (super-admin). A company keeps at most COMPANY_TEMPLATE_LIMIT of its own. */
export function fakeCreateTemplate(userId: string, input: PipelineTemplateInput): PipelineTemplate {
  const u = actor(userId);
  const clean = validate(input, visibleTo(u));
  const companyId = u.role === "superadmin" ? null : (u.companyId ?? null);
  if (companyId && db.templates.filter((t) => t.companyId === companyId).length >= COMPANY_TEMPLATE_LIMIT) {
    throw new ApiError(
      `Your company already has ${COMPANY_TEMPLATE_LIMIT} saved templates.`,
      409,
      "Delete one you no longer use, then save this one."
    );
  }
  const row: PipelineTemplate = {
    id: nextId("tpl"),
    ...clean,
    scope: companyId ? "company" : "global",
    companyId,
    createdById: u.id,
    createdAt: new Date().toISOString(),
  };
  db.templates.push(row);
  audit(u, { companyId, action: "template.created", targetType: "template", targetId: row.id, summary: `Saved the pipeline template "${row.name}".` });
  return clone(row);
}

/** Another company's template (and, for the super-admin, any company's) is
 *  the same 404 as a missing one. */
function editable(userId: string, id: string) {
  const u = actor(userId);
  const t = db.templates.find((x) => x.id === id);
  if (!t || (t.scope === "company" && (u.role === "superadmin" || t.companyId !== u.companyId))) {
    throw new ApiError("We couldn't find that template.", 404, "Refresh the list.");
  }
  const allowed = t.scope === "global" ? u.role === "superadmin" : u.role === "admin" || t.createdById === u.id;
  if (!allowed) {
    throw new ApiError("You can't change this template.", 403, "Only its creator or your company's admin can.");
  }
  return { u, t };
}

/** PATCH /api/templates/:id */
export function fakeUpdateTemplate(userId: string, id: string, input: PipelineTemplateInput): PipelineTemplate {
  const { u, t } = editable(userId, id);
  Object.assign(t, validate(input, visibleTo(u), id));
  audit(u, { companyId: t.companyId, action: "template.updated", targetType: "template", targetId: t.id, summary: `Updated the pipeline template "${t.name}".` });
  return clone(t);
}

/** DELETE /api/templates/:id — jobs built from it keep their own stages. */
export function fakeDeleteTemplate(userId: string, id: string): void {
  const { u, t } = editable(userId, id);
  if (t.isDefault) {
    throw new ApiError("The default template can't be deleted.", 409, "It's where every new job starts.");
  }
  db.templates = db.templates.filter((x) => x.id !== id);
  audit(u, { companyId: t.companyId, action: "template.deleted", targetType: "template", targetId: t.id, summary: `Deleted the pipeline template "${t.name}".` });
}
