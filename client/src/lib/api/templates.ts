// Pipeline templates — the PipelineTemplate table.
//
//   global   rows: offered to every company (any field of work); managed by
//            the HireLens super-admin; exactly one is the default.
//   company  rows: saved by a company's admin or recruiters from a pipeline
//            they built; visible only inside that company. The creator or the
//            company's admin may edit or delete one.

import type { PipelineTemplate, PipelineTemplateInput } from "@shared/types";
import { buildPipeline, validatePipeline } from "@shared/pipeline";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { audit } from "./internal";
import { db } from "./store";

export const TEMPLATE_NAME_MAX = 40;
export const TEMPLATE_DESCRIPTION_MAX = 120;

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
export async function getPipelineTemplates(userId: string): Promise<PipelineTemplate[]> {
  await latency(160, 320);
  maybeFail("load the pipeline templates", "Retry in a moment.");
  const u = actor(userId);
  const rank = (t: PipelineTemplate) => (t.scope === "global" ? (t.isDefault ? 0 : 1) : 2);
  return clone(visibleTo(u).sort((a, b) => rank(a) - rank(b)));
}

function validate(input: PipelineTemplateInput, pool: PipelineTemplate[], exceptId?: string) {
  const name = input.name.trim();
  if (name.length < 2 || name.length > TEMPLATE_NAME_MAX) {
    throw new ApiError(`Name the template in 2–${TEMPLATE_NAME_MAX} characters.`, 400, "Fix the name and save again.");
  }
  if (input.description.trim().length > TEMPLATE_DESCRIPTION_MAX) {
    throw new ApiError(`Keep the description under ${TEMPLATE_DESCRIPTION_MAX} characters.`, 400, "Shorten it and save again.");
  }
  if (pool.some((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase())) {
    throw new ApiError(`A template called "${name}" already exists.`, 409, "Pick a different name.");
  }
  const stages = input.stages.map((s) => s.trim());
  const issues = validatePipeline(buildPipeline(stages, input.examStages ?? []));
  if (issues.length) {
    throw new ApiError(`The stages aren't valid: ${issues[0].message}`, 400, "Fix the pipeline first.");
  }
  return {
    name,
    description: input.description.trim(),
    stages,
    examStages: (input.examStages ?? []).filter((n) => stages.slice(1, -1).includes(n)),
  };
}

/** POST /api/templates — a company template (admin/recruiter) or a global one
 *  (super-admin). */
export async function createPipelineTemplate(userId: string, input: PipelineTemplateInput): Promise<PipelineTemplate> {
  await latency(320, 600);
  maybeFail("save this template", "Your pipeline wasn't changed — try again.");
  const u = actor(userId);
  const clean = validate(input, visibleTo(u));
  const row: PipelineTemplate = {
    id: nextId("tpl"),
    ...clean,
    scope: u.role === "superadmin" ? "global" : "company",
    companyId: u.role === "superadmin" ? null : (u.companyId ?? null),
    createdById: u.id,
    createdAt: new Date().toISOString(),
  };
  db.templates.push(row);
  audit(u, { companyId: row.companyId, action: "template.created", targetType: "template", targetId: row.id, summary: `Saved the pipeline template "${row.name}".` });
  return clone(row);
}

function editable(userId: string, id: string) {
  const u = actor(userId);
  const t = db.templates.find((x) => x.id === id);
  const allowed =
    t &&
    (t.scope === "global"
      ? u.role === "superadmin"
      : u.companyId === t.companyId && (u.role === "admin" || t.createdById === u.id));
  if (!t || !allowed) {
    throw new ApiError("You can't change this template.", 403, "Only its creator or your company's admin can.");
  }
  return { u, t };
}

/** PATCH /api/templates/:id */
export async function updatePipelineTemplate(userId: string, id: string, input: PipelineTemplateInput): Promise<PipelineTemplate> {
  await latency(320, 600);
  maybeFail("save this template", "Try again in a moment.");
  const { u, t } = editable(userId, id);
  Object.assign(t, validate(input, visibleTo(u), id));
  audit(u, { companyId: t.companyId, action: "template.updated", targetType: "template", targetId: t.id, summary: `Updated the pipeline template "${t.name}".` });
  return clone(t);
}

/** DELETE /api/templates/:id — jobs built from it keep their own stages. */
export async function deletePipelineTemplate(userId: string, id: string): Promise<void> {
  await latency(320, 600);
  maybeFail("delete this template", "Try again in a moment.");
  const { u, t } = editable(userId, id);
  if (t.isDefault) {
    throw new ApiError("The default template can't be deleted.", 409, "It's where every new job starts.");
  }
  db.templates = db.templates.filter((x) => x.id !== id);
  audit(u, { companyId: t.companyId, action: "template.deleted", targetType: "template", targetId: t.id, summary: `Deleted the pipeline template "${t.name}".` });
}
