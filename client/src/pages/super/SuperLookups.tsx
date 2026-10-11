// Super-admin matching lists — 👑 (/super/lookups, phases.md B17). The three
// lists that company matching and the reviewer's flags read from the database:
// shared website hosts, words ignored in company names, free email providers.
//
// Every company stores keys worked out from the first two, so the server
// recomputes them on each edit and refuses one that would make two companies
// look like the same company.

import { useState } from "react";
import { Button, Card, ConfirmModal, EmptyState, PageHeader, SkeletonRows, StateWrapper, TextField, humanizeError } from "../../components/ui";
import { ListChecksIcon, PlusIcon, XIcon } from "../../components/ui/icons";
import { useAddLookup, useLookups, useRemoveLookup } from "../../hooks/usePlatform";
import { useUndoable } from "../../hooks/useUndoable";
import { toast } from "../../stores/uiStore";
import type { LookupList } from "@shared/types";

const LISTS: { list: LookupList; title: string; what: string; field: string; placeholder: string; rekeys: boolean }[] = [
  {
    list: "sharedHosts",
    title: "Shared website hosts",
    what: "Sites where anyone can make a page (Google Sites, Wix…). A company on one of them is matched by its own page address and its request is flagged for the reviewer.",
    field: "New shared host",
    placeholder: "e.g. bigcartel.com",
    rekeys: true,
  },
  {
    list: "nameStopwords",
    title: "Words ignored in company names",
    what: "Dropped before two company names are compared, so “Acme Pvt Ltd” and “Acme” are the same name.",
    field: "New ignored word",
    placeholder: "e.g. holdings",
    rekeys: true,
  },
  {
    list: "freeEmailDomains",
    title: "Free email providers",
    what: "A signup from one of these gets the “free email address” flag on the reviewer's screen. It is only a flag: nobody is refused for it.",
    field: "New email provider",
    placeholder: "e.g. fastmail.com",
    rekeys: false,
  },
];

const companies = (n: number) => `${n} compan${n === 1 ? "y was" : "ies were"} updated to match.`;

export default function SuperLookups() {
  const lookups = useLookups();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Matching lists"
        description="The lists behind company matching and the reviewer's flags. A change applies to every company at once."
      />
      <StateWrapper
        isLoading={lookups.isLoading}
        isError={lookups.isError}
        error={lookups.error}
        data={lookups.data}
        onRetry={() => lookups.refetch()}
        loading={<SkeletonRows count={6} />}
        empty={<EmptyState icon={<ListChecksIcon size={24} />} title="No lists yet" description="Run the base seed to create them." />}
      >
        {(data) => (
          <>
            {LISTS.map((spec) => (
              <ListCard key={spec.list} spec={spec} values={data[spec.list]} />
            ))}
          </>
        )}
      </StateWrapper>
    </div>
  );
}

function ListCard({ spec, values }: { spec: (typeof LISTS)[number]; values: string[] }) {
  const add = useAddLookup();
  const remove = useRemoveLookup();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  // A removal is shown at once and saved after a 5 s Undo window.
  const undo = useUndoable();
  const shown = values.filter((v) => !undo.isWaiting(`${spec.list}:${v}`));

  const onAdd = async () => {
    if (!value.trim()) {
      setError("Type a value first.");
      return;
    }
    setError(null);
    try {
      const done = await add.mutateAsync({ list: spec.list, value });
      toast.success("Added", done.companiesUpdated ? companies(done.companiesUpdated) : `“${value.trim().toLowerCase()}” is in the list now.`);
      setValue("");
    } catch (err) {
      // A clash names the two companies: keep it next to the field, not in a toast that fades.
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
    }
  };

  const onRemove = () => {
    const v = removing;
    setRemoving(null);
    if (!v) return;
    undo.schedule(`${spec.list}:${v}`, {
      value: true,
      title: `Removed “${v}”`,
      description: "Saved in 5 seconds.",
      commit: async () => {
        const done = await remove.mutateAsync({ list: spec.list, value: v });
        toast.success("Removed", done.companiesUpdated ? companies(done.companiesUpdated) : `“${v}” is no longer in the list.`);
      },
    });
  };

  return (
    <Card>
      <h2 className="text-base font-semibold text-[var(--ink)]">
        {spec.title} <span className="font-normal text-[var(--ink-muted)]">· {shown.length}</span>
      </h2>
      <p className="mt-1 text-sm text-[var(--ink-2)]">{spec.what}</p>
      <form
        noValidate
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          void onAdd();
        }}
      >
        <div className="flex-1">
          <TextField
            label={spec.field}
            placeholder={spec.placeholder}
            value={value}
            maxLength={120}
            error={error ?? undefined}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
          />
        </div>
        <div className="sm:pt-[1.625rem]">
          <Button type="submit" leftIcon={<PlusIcon size={15} />} loading={add.isPending}>
            Add
          </Button>
        </div>
      </form>
      {shown.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Nothing in this list yet. Add the first value above.</p>
      ) : (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label={spec.title}>
          {shown.map((v) => (
            <li
              key={v}
              className="flex items-center rounded-full border border-[var(--glass-border-soft)] bg-white/50 pl-3 text-sm text-[var(--ink)]"
            >
              {v}
              <button
                type="button"
                onClick={() => setRemoving(v)}
                aria-label={`Remove ${v}`}
                title={`Remove ${v}`}
                className="grid h-8 w-8 place-items-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-white/70 hover:text-[var(--danger)]"
              >
                <XIcon size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmModal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={onRemove}
        title={`Remove “${removing ?? ""}”?`}
        description={
          spec.rekeys
            ? "Every company is matched again without it. If two companies would then look like the same one, nothing is changed and you are told which."
            : "New signups from this provider will no longer get the “free email address” flag."
        }
        confirmLabel="Remove"
        destructive
      />
    </Card>
  );
}
