// Super-admin industries — 👑 (/super/industries). The Industry table that
// every signup dropdown reads. HireLens is for companies of ANY field, so the
// list grows here, never in code. Hiding an industry keeps it on companies
// that use it but stops offering it at signup.

import { useState } from "react";
import { Badge, Button, Card, EmptyState, Modal, PageHeader, SkeletonRows, StateWrapper, TextField, humanizeError } from "../../components/ui";
import { PlusIcon, TagIcon } from "../../components/ui/icons";
import { useAddIndustry, useAllIndustries, useUpdateIndustry } from "../../hooks/usePlatform";
import { toast } from "../../stores/uiStore";
import type { Industry } from "@shared/types";

export default function SuperIndustries() {
  const industries = useAllIndustries();
  const add = useAddIndustry();
  const update = useUpdateIndustry();
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<Industry | null>(null);

  const onAdd = async () => {
    try {
      const row = await add.mutateAsync(name);
      toast.success("Industry added", `"${row.name}" is now offered at signup.`);
      setName("");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  const toggle = async (i: Industry) => {
    try {
      await update.mutateAsync({ industryId: i.id, input: { active: !i.active } });
      toast.success(i.active ? "Hidden from signup" : "Offered again", `"${i.name}"`);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Industries" description="The industry list offered when a company or recruiter signs up. Companies can also type their own with Other." />
      <Card>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void onAdd();
          }}
        >
          <div className="flex-1">
            <TextField label="New industry" placeholder="e.g. Pet care" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </div>
          <Button type="submit" leftIcon={<PlusIcon size={15} />} disabled={name.trim().length < 2} loading={add.isPending}>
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
              {rows.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="flex-1 text-sm text-[var(--ink)]">{i.name}</span>
                  <Badge size="sm" color={i.active ? "var(--success)" : "var(--ink-muted)"}>
                    {i.active ? "Offered" : "Hidden"}
                  </Badge>
                  <Button size="sm" variant="ghost" onClick={() => setRenaming(i)}>
                    Rename
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => void toggle(i)} disabled={update.isPending}>
                    {i.active ? "Hide" : "Offer again"}
                  </Button>
                </li>
              ))}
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
          <Button onClick={save} disabled={name.trim().length < 2 || name.trim() === industry.name} loading={update.isPending}>
            Save
          </Button>
        </>
      }
    >
      <TextField label="Industry name" value={name} maxLength={60} error={error ?? undefined} onChange={(e) => setName(e.target.value)} />
    </Modal>
  );
}
