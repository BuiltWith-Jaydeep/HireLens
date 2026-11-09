// Super-admin industries — 👑 (/super/industries). The Industry table that
// every signup dropdown reads. HireLens is for companies of ANY field, so the
// list grows here, never in code. Hiding an industry keeps it on companies
// that use it but stops offering it at signup.

import { useState } from "react";
import { Badge, Button, Card, EmptyState, Modal, PageHeader, SkeletonRows, StateWrapper, TextField, humanizeError } from "../../components/ui";
import { PlusIcon, TagIcon } from "../../components/ui/icons";
import { useAddIndustry, useAllIndustries, useUpdateIndustry } from "../../hooks/usePlatform";
import { useUndoable } from "../../hooks/useUndoable";
import { toast } from "../../stores/uiStore";
import type { Industry } from "@shared/types";

export default function SuperIndustries() {
  const industries = useAllIndustries();
  const add = useAddIndustry();
  const update = useUpdateIndustry();
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<Industry | null>(null);

  const [addError, setAddError] = useState<string | null>(null);
  const onAdd = async () => {
    // Rule 7.1: the button stays clickable; say what is missing and go there.
    if (name.trim().length < 2) {
      setAddError("Enter at least 2 letters, like Pet care.");
      document.getElementById("new-industry")?.focus();
      return;
    }
    setAddError(null);
    try {
      const row = await add.mutateAsync(name);
      toast.success("Industry added", `"${row.name}" is now offered at signup.`);
      setName("");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  // Hide / Offer again is shown at once and saved after a 5 s Undo window.
  const undo = useUndoable<boolean>();
  const toggle = (i: Industry) => {
    // A second click while it waits is the same as Undo.
    if (undo.isWaiting(i.id)) {
      undo.cancel(i.id);
      return;
    }
    const next = !i.active;
    undo.schedule(i.id, {
      value: next,
      title: next ? "Offered at signup again" : "Hidden from signup",
      description: `"${i.name}" — saved in 5 seconds.`,
      commit: () => update.mutateAsync({ industryId: i.id, input: { active: next } }),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Industries" description="The industry list offered when a company or recruiter signs up. Companies can also type their own with Other." />
      <Card>
        <form noValidate
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void onAdd();
          }}
        >
          <div className="flex-1">
            <TextField
              id="new-industry"
              label="New industry"
              placeholder="e.g. Pet care"
              value={name}
              maxLength={60}
              error={addError ?? undefined}
              onChange={(e) => {
                setName(e.target.value);
                if (addError && e.target.value.trim().length >= 2) setAddError(null);
              }}
            />
          </div>
          <Button type="submit" leftIcon={<PlusIcon size={16} />} loading={add.isPending}>
            Add industry
          </Button>
        </form>
      </Card>
      <StateWrapper
        isLoading={industries.isLoading}
        isError={industries.isError}
        error={industries.error}
        data={industries.data}
        onRetry={() => industries.refetch()}
        loading={<SkeletonRows count={6} />}
        empty={<EmptyState icon={<TagIcon size={24} />} title="No industries yet" description="Add the first one above." />}
      >
        {(rows) => (
          <Card className="p-0">
            <ul className="divide-y divide-[var(--glass-border-soft)]">
              {rows.map((row) => {
                const i = { ...row, active: undo.valueOf(row.id) ?? row.active };
                return (
                <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="flex-1 text-sm text-[var(--ink)]">{i.name}</span>
                  <Badge size="sm" color={i.active ? "var(--success)" : "var(--ink-muted)"}>
                    {i.active ? "Offered" : "Hidden"}
                  </Badge>
                  <Button size="sm" variant="ghost" onClick={() => setRenaming(i)}>
                    Rename
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => toggle(row)}>
                    {i.active ? "Hide" : "Offer again"}
                  </Button>
                </li>
                );
              })}
            </ul>
          </Card>
        )}
      </StateWrapper>
      {renaming && <RenameModal industry={renaming} onClose={() => setRenaming(null)} />}
    </div>
  );
}

function RenameModal({ industry, onClose }: { industry: Industry; onClose: () => void }) {
  const update = useUpdateIndustry();
  const [name, setName] = useState(industry.name);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (name.trim().length < 2) {
      setError("Enter at least 2 letters.");
      return;
    }
    try {
      await update.mutateAsync({ industryId: industry.id, input: { name } });
      toast.success("Industry renamed", `Companies in it now show "${name.trim()}".`);
      onClose();
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Rename "${industry.name}"`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={name.trim() === industry.name} loading={update.isPending}>
            Save
          </Button>
        </>
      }
    >
      <TextField label="Industry name" value={name} maxLength={60} error={error ?? undefined} onChange={(e) => setName(e.target.value)} />
    </Modal>
  );
}
