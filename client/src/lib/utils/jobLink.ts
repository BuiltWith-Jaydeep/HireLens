// A job's public address, as it can be pasted anywhere. The app uses hash
// URLs, so the link is built from this page's own address.

import { toast } from "../../stores/uiStore";

export function publicJobUrl(jobId: string): string {
  return `${window.location.origin}${window.location.pathname}#/jobs/${encodeURIComponent(jobId)}`;
}

/** Ctrl+K's "Copy job link" (phases.md B13a). */
export function copyJobLink(jobId: string): void {
  const url = publicJobUrl(jobId);
  const failed = () => toast.error("Couldn't copy the link", "Open the public posting and copy its address instead.");
  if (!navigator.clipboard) return void failed();
  navigator.clipboard
    .writeText(url)
    .then(() => toast.success("Link copied", "Anyone with the link can see the posting."))
    .catch(failed);
}
