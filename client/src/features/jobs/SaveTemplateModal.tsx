// "Save as a company template" — turns the stages a recruiter (or admin)
// built into a reusable template that only their company sees. Stored in the
// PipelineTemplate table; the job itself is unaffected.

import { useState } from "react";
import { Button, DraftNotice, Modal, TextAreaField, TextField, humanizeError } from "../../components/ui";
import { useFormDraft } from "../../hooks/useFormDraft";
import { useCreateTemplate } from "../../hooks/usePlatform";
import { TEMPLATE_DESCRIPTION_MAX, TEMPLATE_NAME_MAX } from "../../lib/api";
import { isExam, sorted } from "@shared/pipeline";
import { toast } from "../../stores/uiStore";
import type { PipelineStage } from "@shared/types";
import { PipelinePreview } from "./PipelineBuilder";

export function SaveTemplateModal({ pipeline, onClose }: { pipeline: PipelineStage[]; onClose: () => void }) {
  const create = useCreateTemplate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const draft = useFormDraft({
    key: "save-template",
    value: { name, description },
    dirty: name.trim() !== "" || description.trim() !== "",
    apply: (d) => {
      setName(d.name);
      setDescription(d.description);
    },
    reset: () => {
      setName("");
      setDescription("");
    },
  });
  const close = () => {
    draft.clear();
    onClose();
  };

  const valid = name.trim().length >= 2 && name.trim().length <= TEMPLATE_NAME_MAX && description.length <= TEMPLATE_DESCRIPTION_MAX;

  const save = async () => {
    setError(null);
    const stages = sorted(pipeline);
    try {
      const t = await create.mutateAsync({
        name,
        description,
        stages: stages.map((s) => s.name.trim()),
        examStages: stages.filter(isExam).map((s) => s.name.trim()),
      });
      toast.success("Template saved", `"${t.name}" is now in your company's templates.`);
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
      title="Save as a company template"
      description="Everyone at your company can start a job from it. Exam settings aren't copied — each job sets its own."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!valid} loading={create.isPending}>
            Save template
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <DraftNotice draft={draft} className="" />
        <PipelinePreview stages={pipeline} />
        <TextField
          label="Template name"
          required
          value={name}
          maxLength={TEMPLATE_NAME_MAX}
          count={{ value: name.length, max: TEMPLATE_NAME_MAX }}
          placeholder="e.g. Store staff hiring"
          onChange={(e) => setName(e.target.value)}
        />
        <TextAreaField
          label="Short description"
          rows={2}
          value={description}
          count={{ value: description.length, max: TEMPLATE_DESCRIPTION_MAX }}
          placeholder="When should your team use it?"
          onChange={(e) => setDescription(e.target.value)}
        />
        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
