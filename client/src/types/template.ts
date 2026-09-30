// Pipeline templates — rows of the PipelineTemplate table.
//
// Global templates (companyId = null) are managed by the HireLens super-admin
// and offered to every company, whatever its field. A company's admin and
// recruiters can save their own pipelines as company templates, visible only
// inside that company.

export type TemplateScope = "global" | "company";

export interface PipelineTemplate {
  id: string;
  name: string;
  description: string;
  /** Stage names in order, first = Applied, last = the final stage. */
  stages: string[];
  /** Names (from `stages`) that are created as exam stages. */
  examStages?: string[];
  scope: TemplateScope;
  companyId: string | null;
  createdById: string | null;
  /** The template a new job starts from (one global row). */
  isDefault?: boolean;
  createdAt: string;
}

/** What the "Save as template" form sends. */
export interface PipelineTemplateInput {
  name: string;
  description: string;
  stages: string[];
  examStages?: string[];
}
