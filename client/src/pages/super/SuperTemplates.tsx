// Super-admin pipeline templates — 👑 (/super/templates). The GLOBAL rows
// of the PipelineTemplate table, offered to every company whatever its field
// (shops, cafes, trades, creative work, IT…). Companies add their own
// templates from the job form; those stay inside the company.

import { useUndoable } from "../../hooks/useUndoable";
import { useState } from "react";
import { useFormDraft } from "../../hooks/useFormDraft";
import { Badge, Button, Card, ConfirmModal, DraftNotice, EmptyState, Modal, PageHeader, SkeletonGrid, StateWrapper, TextField, humanizeError } from "../../components/ui";
import { PencilIcon, PlusIcon, TemplateIcon, TrashIcon } from "../../components/ui/icons";
import { PipelinePreview } from "../../features/jobs/PipelineBuilder";
import { useCreateTemplate, useDeleteTemplate, usePipelineTemplates, useUpdateTemplate } from "../../hooks/usePlatform";
import { MAX_STAGES, MIN_STAGES, pipelineFromTemplate } from "@shared/pipeline";
import { TEMPLATE_DESCRIPTION_MAX, TEMPLATE_NAME_MAX } from "../../lib/api";
import { toast } from "../../stores/uiStore";
import type { PipelineTemplate } from "@shared/types";

export default function SuperTemplates() {
  const templates = usePipelineTemplates();
  const remove = useDeleteTemplate();
  const [editing, setEditing] = useState<PipelineTemplate | "new" | null>(null);
  const [deleting, setDeleting] = useState<PipelineTemplate | null>(null);

  // A delete is shown at once and saved after a 5 s Undo window.
  const undo = useUndoable();
  const onDelete = () => {
    const t = deleting;
    setDeleting(null);
    if (!t) return;
    undo.schedule(t.id, {
      value: true,
      title: `Deleted "${t.name}"`,
      description: "Saved in 5 seconds. Jobs already built from it keep their stages.",
      commit: () => remove.mutateAsync(t.id),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Pipeline templates"
        description="Starting points every company can pick when posting a job. Companies can still change every stage."
        action={
          <Button leftIcon={<PlusIcon size={16} />} onClick={() => setEditing("new")}>
            New template
          </Button>
        }
      />
      <StateWrapper
        isLoading={templates.isLoading}
        isError={templates.isError}
        error={templates.error}
        data={templates.data}
        onRetry={() => templates.refetch()}
        loading={<SkeletonGrid count={4} />}
        empty={<EmptyState icon={<TemplateIcon size={24} />} title="No templates" description="Create the first one." action={{ label: "New template", onClick: () => setEditing("new") }} />}
      >
        {(rows) => (
          <div className="grid gap-4 lg:grid-cols-2">
            {rows.filter((t) => !undo.isWaiting(t.id)).map((t) => (
              <Card key={t.id} className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[var(--ink)]">{t.name}</p>
                    <p className="text-xs text-[var(--ink-muted)]">{t.description}</p>
                  </div>
                  {t.isDefault && (
                    <Badge size="sm" color="var(--role)">
                      Default
                    </Badge>
                  )}
                </div>
                <PipelinePreview stages={pipelineFromTemplate(t)} />
                {t.examStages?.length ? <p className="text-xs text-[var(--ink-muted)]">Exam stages: {t.examStages.join(", ")}</p> : null}
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" leftIcon={<PencilIcon size={16} />} onClick={() => setEditing(t)}>
                    Edit
                  </Button>
                  {!t.isDefault && (
                    <Button size="sm" variant="ghost" leftIcon={<TrashIcon size={16} />} onClick={() => setDeleting(t)}>
                      Delete
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </StateWrapper>
      {editing && <TemplateModal template={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmModal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        destructive
        title={`Delete "${deleting?.name ?? ""}"?`}
        description="Companies won't be offered it any more. Jobs already built from it keep their own stages."
        confirmLabel="Delete template"
      />
    </div>
  );
}

function TemplateModal({ template, onClose }: { template: PipelineTemplate | null; onClose: () => void }) {
  const create = useCreateTemplate();
  const update = useUpdateTemplate();
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [stagesText, setStagesText] = useState((template?.stages ?? ["Applied", "Interview", "Selected"]).join("\n"));
  const [exams, setExams] = useState<string[]>(template?.examStages ?? []);
  const [error, setError] = useState<string | null>(null);
  const draft = useFormDraft({
    key: `super-template:${template?.id ?? "new"}`,
    value: { name, description, stagesText, exams },
    dirty:
      name !== (template?.name ?? "") ||
      description !== (template?.description ?? "") ||
      stagesText !== (template?.stages ?? ["Applied", "Interview", "Selected"]).join("\n") ||
      exams.join("|") !== (template?.examStages ?? []).join("|"),
    apply: (d) => {
      setName(d.name);
      setDescription(d.description);
      setStagesText(d.stagesText);
      setExams(d.exams);
    },
    reset: () => {
      setName(template?.name ?? "");
      setDescription(template?.description ?? "");
      setStagesText((template?.stages ?? ["Applied", "Interview", "Selected"]).join("\n"));
      setExams(template?.examStages ?? []);
    },
  });
  const close = () => {
    draft.clear();
    onClose();
  };

  const stages = stagesText.split("\n").map((s) => s.trim()).filter(Boolean);
  const middle = stages.slice(1, -1);
  const valid = name.trim().length >= 2 && stages.length >= MIN_STAGES && stages.length <= MAX_STAGES;

  const save = async () => {
    setError(null);
    const input = { name, description, stages, examStages: exams.filter((e) => middle.includes(e)) };
    try {
      if (template) await update.mutateAsync({ id: template.id, input });
      else await create.mutateAsync(input);
      toast.success(template ? "Template saved" : "Template created", `"${name.trim()}" is offered to every company.`);
      close();
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
    }
  };

  return (
    <Modal
      open
      onClose={close}
      size="md"
      title={template ? `Edit "${template.name}"` : "New template"}
      description="One stage per line. The first line is where candidates start (Applied); the last is the hiring stage."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!valid} loading={create.isPending || update.isPending}>
            Save template
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <DraftNotice draft={draft} className="" />
        <TextField label="Name" required value={name} maxLength={TEMPLATE_NAME_MAX} onChange={(e) => setName(e.target.value)} />
        <TextField label="Description" value={description} maxLength={TEMPLATE_DESCRIPTION_MAX} onChange={(e) => setDescription(e.target.value)} />
        <label className="flex flex-col gap-1.5 text-sm font-medium text-[var(--ink)]">
          Stages ({stages.length}/{MAX_STAGES})
          <textarea className="hl-textarea font-mono text-sm" rows={Math.min(10, Math.max(4, stages.length + 1))} value={stagesText} onChange={(e) => setStagesText(e.target.value)} />
        </label>
        {middle.length > 0 && (
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-medium text-[var(--ink)]">Exam stages</legend>
            {middle.map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm text-[var(--ink-2)]">
                <input
                  type="checkbox"
                  checked={exams.includes(m)}
                  onChange={(e) => setExams((x) => (e.target.checked ? [...x, m] : x.filter((y) => y !== m)))}
                  className="h-4 w-4 cursor-pointer rounded"
                  style={{ accentColor: "var(--role)" }}
                />
                {m}
              </label>
            ))}
          </fieldset>
        )}
        {stages.length >= MIN_STAGES && <PipelinePreview stages={pipelineFromTemplate({ stages, examStages: exams })} />}
        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
