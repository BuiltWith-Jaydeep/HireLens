// "Restored your unsaved changes · Discard" (Phase 3). Shown by a form whose
// useFormDraft put a saved draft back; Discard forgets it and resets the form.

import type { FormDraft } from "../../hooks/useFormDraft";
import { Banner } from "./Banner";
import { Button } from "./Button";

export function DraftNotice({ draft, className = "mb-4" }: { draft: FormDraft; className?: string }) {
  if (!draft.restored) return null;
  return (
    <div className={className}>
    <Banner
      tone="info"
      action={
        <Button size="sm" variant="secondary" onClick={draft.discard}>
          Discard
        </Button>
      }
    >
      Restored your unsaved changes.
    </Banner>
    </div>
  );
}
