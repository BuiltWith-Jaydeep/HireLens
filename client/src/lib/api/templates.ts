// Pipeline templates — the PipelineTemplate table.
//
//   global   rows: offered to every company (any field of work); managed by
//            the HireLens super-admin; exactly one is the default.
//   company  rows: saved by a company's admin or recruiters from a pipeline
//            they built; visible only inside that company (at most 20). The
//            creator or the company's admin may edit or delete one.
//
// On the server since phases.md B8 (server/src/services/templates.ts): the
// actor is the session cookie's user.

import type { PipelineTemplate, PipelineTemplateInput } from "@shared/types";
import { http } from "./http";

export { COMPANY_TEMPLATE_LIMIT, TEMPLATE_DESCRIPTION_MAX, TEMPLATE_NAME_MAX } from "@shared/validation/platform";

/** GET /api/templates — global first (default first), then the company's. */
export async function getPipelineTemplates(): Promise<PipelineTemplate[]> {
  return http.get<PipelineTemplate[]>("/templates");
}

/** POST /api/templates — a company template (admin/recruiter) or a global one
 *  (super-admin). */
export async function createPipelineTemplate(input: PipelineTemplateInput): Promise<PipelineTemplate> {
  return http.post<PipelineTemplate>("/templates", input);
}

/** PATCH /api/templates/:id */
export async function updatePipelineTemplate(id: string, input: PipelineTemplateInput): Promise<PipelineTemplate> {
  return http.patch<PipelineTemplate>(`/templates/${encodeURIComponent(id)}`, input);
}

/** DELETE /api/templates/:id — jobs built from it keep their own stages. */
export async function deletePipelineTemplate(id: string): Promise<void> {
  await http.delete<void>(`/templates/${encodeURIComponent(id)}`);
}
