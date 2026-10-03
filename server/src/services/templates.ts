// Pipeline templates — the PipelineTemplate table (phases.md B8), ported from
// the mock's templates.ts.
//
//   global   rows: offered to every company (any field of work); managed by
//            the HireLens super-admin; exactly one is the default.
//   company  rows: saved by a company's admin or recruiters from a pipeline
//            they built; visible only inside that company. The creator or the
//            company's admin may edit or delete one.
//
// The super-admin never sees a company's rows: to them another company's
// template is the same 404 as a missing one — and so it is to every company.
import { buildPipeline, validatePipeline } from "@shared/pipeline.js";
import type { PipelineTemplate } from "@shared/types/index.js";
import {
  COMPANY_TEMPLATE_LIMIT,
  TEMPLATE_DESCRIPTION_MAX,
  TEMPLATE_NAME_MAX,
  type TemplateBody,
} from "@shared/validation/platform.js";
import type { PipelineTemplate as TemplateRow } from "../generated/prisma/client.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import type { Actor } from "../middleware/requireAuth.js";
import { companyIdOf } from "./views.js";

const toApiTemplate = (t: TemplateRow): PipelineTemplate => ({
  id: t.id,
  name: t.name,
  description: t.description,
  stages: t.stages,
  examStages: t.examStages,
  scope: enums.templateScope.fromDb(t.scope),
  companyId: t.companyId,
  createdById: t.createdById,
  isDefault: t.isDefault,
  createdAt: t.createdAt.toISOString(),
});

const isSuper = (actor: Actor) => actor.role === "superadmin";

/** The templates the actor may use: every global one, plus their company's. */
const visibleTo = (actor: Actor) =>
  isSuper(actor)
    ? { scope: "global" as const }
    : { OR: [{ scope: "global" as const }, { scope: "company" as const, companyId: companyIdOf(actor) }] };

const nameTaken = (name: string) => new HttpError(409, `A template called "${name}" already exists.`, "Pick a different name.");
const templateNotFound = () => new HttpError(404, "We couldn't find that template.", "Refresh the list.");

/** GET /api/templates — global first (the default first), then the company's. */
export async function listTemplates(actor: Actor): Promise<PipelineTemplate[]> {
  const rows = await prisma.pipelineTemplate.findMany({
    where: visibleTo(actor),
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
  });
  const rank = (t: TemplateRow) => (t.scope === "global" ? (t.isDefault ? 0 : 1) : 2);
  return rows.sort((a, b) => rank(a) - rank(b)).map(toApiTemplate);
}

/** The rules of the template form, with the messages the UI shows. */
async function cleanTemplate(actor: Actor, input: TemplateBody, exceptId?: string) {
  const name = input.name;
  if (name.length < 2 || name.length > TEMPLATE_NAME_MAX) {
    throw new HttpError(400, `Name the template in 2–${TEMPLATE_NAME_MAX} characters.`, "Fix the name and save again.");
  }
  if (input.description.length > TEMPLATE_DESCRIPTION_MAX) {
    throw new HttpError(400, `Keep the description under ${TEMPLATE_DESCRIPTION_MAX} characters.`, "Shorten it and save again.");
  }
  // Among the names the actor can see: a company may not reuse a global name,
  // while a global one may share its name with a company's (which the
  // super-admin never sees).
  const same = await prisma.pipelineTemplate.findFirst({
    where: { AND: [visibleTo(actor), { nameKey: name.toLowerCase() }, ...(exceptId ? [{ id: { not: exceptId } }] : [])] },
    select: { id: true },
  });
  if (same) throw nameTaken(name);

  const examStages = input.examStages ?? [];
  const issues = validatePipeline(buildPipeline(input.stages, examStages));
  if (issues.length) {
    throw new HttpError(400, `The stages aren't valid: ${issues[0]!.message}`, "Fix the pipeline first.");
  }
  return {
    name,
    nameKey: name.toLowerCase(),
    description: input.description,
    stages: input.stages,
    examStages: examStages.filter((n) => input.stages.slice(1, -1).includes(n)),
  };
}

/** Two saves of one name at the same moment: the database lets one through. */
function nameRace(err: unknown, name: string): never {
  if ((err as { code?: string }).code === "P2002") throw nameTaken(name);
  throw err;
}

/** POST /api/templates — a company template (admin / recruiter) or a global
 *  one (super-admin). */
export async function createTemplate(actor: Actor, input: TemplateBody): Promise<PipelineTemplate> {
  const clean = await cleanTemplate(actor, input);
  const companyId = isSuper(actor) ? null : companyIdOf(actor);
  const id = newId("template");
  try {
    const row = await prisma.$transaction(async (tx) => {
      if (companyId && (await tx.pipelineTemplate.count({ where: { scope: "company", companyId } })) >= COMPANY_TEMPLATE_LIMIT) {
        throw new HttpError(
          409,
          `Your company already has ${COMPANY_TEMPLATE_LIMIT} saved templates.`,
          "Delete one you no longer use, then save this one."
        );
      }
      const created = await tx.pipelineTemplate.create({
        data: { id, ...clean, scope: companyId ? "company" : "global", companyId, createdById: actor.id },
      });
      await audit(tx, actor.user, {
        companyId,
        action: "template.created",
        targetType: "template",
        targetId: id,
        summary: `Saved the pipeline template "${clean.name}".`,
      });
      return created;
    });
    return toApiTemplate(row);
  } catch (err) {
    nameRace(err, clean.name);
  }
}

/** The template, if the actor may change it. */
async function editable(actor: Actor, id: string): Promise<TemplateRow> {
  const t = await prisma.pipelineTemplate.findUnique({ where: { id } });
  if (!t) throw templateNotFound();
  if (t.scope === "company" && (isSuper(actor) || t.companyId !== actor.companyId)) throw templateNotFound();
  const allowed = t.scope === "global" ? isSuper(actor) : actor.role === "admin" || t.createdById === actor.id;
  if (!allowed) {
    throw new HttpError(403, "You can't change this template.", "Only its creator or your company's admin can.");
  }
  return t;
}

/** PATCH /api/templates/:id */
export async function updateTemplate(actor: Actor, id: string, input: TemplateBody): Promise<PipelineTemplate> {
  const t = await editable(actor, id);
  const clean = await cleanTemplate(actor, input, id);
  try {
    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.pipelineTemplate.updateMany({ where: { id }, data: clean });
      if (updated.count !== 1) throw templateNotFound(); // deleted meanwhile
      await audit(tx, actor.user, {
        companyId: t.companyId,
        action: "template.updated",
        targetType: "template",
        targetId: id,
        summary: `Updated the pipeline template "${clean.name}".`,
      });
      return tx.pipelineTemplate.findUniqueOrThrow({ where: { id } });
    });
    return toApiTemplate(row);
  } catch (err) {
    nameRace(err, clean.name);
  }
}

/** DELETE /api/templates/:id — jobs built from it keep their own stages. */
export async function deleteTemplate(actor: Actor, id: string): Promise<void> {
  const t = await editable(actor, id);
  if (t.isDefault) {
    throw new HttpError(409, "The default template can't be deleted.", "It's where every new job starts.");
  }
  await prisma.$transaction(async (tx) => {
    const gone = await tx.pipelineTemplate.deleteMany({ where: { id, isDefault: false } });
    if (gone.count !== 1) throw templateNotFound(); // deleted meanwhile
    await audit(tx, actor.user, {
      companyId: t.companyId,
      action: "template.deleted",
      targetType: "template",
      targetId: id,
      summary: `Deleted the pipeline template "${t.name}".`,
    });
  });
}
