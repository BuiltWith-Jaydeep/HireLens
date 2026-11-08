// What every screen shows next to a stored resume: Preview (opens the PDF in
// a new tab), Download, and the badge of a resume that was kept despite a
// warning ("Scanned — text unreadable", "May not be a resume"…).
//
// The file is reached through GET /api/files/<key>: the server checks who is
// asking and answers with a link that works for a minute.

import { useState } from "react";
import { Badge, Button, humanizeError } from "../../components/ui";
import { DownloadIcon, EyeIcon } from "../../components/ui/icons";
import { openStoredFile } from "../../lib/api";
import { toast } from "../../stores/uiStore";
import { RESUME_WARNING_LABEL } from "@shared/validation/upload";
import type { ResumeFile } from "@shared/types";

export function ResumeWarningBadge({ resume }: { resume: Pick<ResumeFile, "warning"> }) {
  if (!resume.warning) return null;
  return (
    <Badge color="var(--warning)" size="sm" title="The upload checks had a doubt about this file; the candidate chose to keep it.">
      {RESUME_WARNING_LABEL[resume.warning]}
    </Badge>
  );
}

export function ResumeActions({ resume }: { resume: Pick<ResumeFile, "key" | "fileName"> }) {
  const [busy, setBusy] = useState<"preview" | "download" | null>(null);

  const open = async (download: boolean) => {
    setBusy(download ? "download" : "preview");
    try {
      await openStoredFile(resume.key, { download });
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="secondary"
        leftIcon={<EyeIcon size={16} />}
        loading={busy === "preview"}
        disabled={busy !== null}
        onClick={() => void open(false)}
        aria-label={`Preview ${resume.fileName}`}
      >
        Preview
      </Button>
      <Button
        size="sm"
        variant="secondary"
        leftIcon={<DownloadIcon size={16} />}
        loading={busy === "download"}
        disabled={busy !== null}
        onClick={() => void open(true)}
        aria-label={`Download ${resume.fileName}`}
      >
        Download
      </Button>
    </div>
  );
}
