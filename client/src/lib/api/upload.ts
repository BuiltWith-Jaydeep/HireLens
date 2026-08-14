// Resume upload: client-side validation + a real progress simulation.
//
// rules.md Rule 12 requires a PROGRESS BAR (not a bare spinner) for uploads,
// because we know how far along we are. In the backend phase this becomes a
// presigned-URL PUT straight to Cloudflare R2 with an XHR progress event —
// the callback signature below is already shaped for that swap.

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB (pages-and-dataflow.md §7)
export const ACCEPTED_RESUME_TYPES = ["application/pdf"];
export const ACCEPTED_RESUME_EXT = [".pdf"];

export interface FileValidationResult {
  ok: boolean;
  /** Human-readable reason, ready to render inline (rules.md Rule 9). */
  error?: string;
}

/**
 * Validate BEFORE any upload starts, so the user learns immediately
 * (pages-and-dataflow.md §7: "File validation before upload").
 */
export function validateResume(file: File): FileValidationResult {
  const name = file.name.toLowerCase();
  const extOk = ACCEPTED_RESUME_EXT.some((e) => name.endsWith(e));
  const typeOk = ACCEPTED_RESUME_TYPES.includes(file.type) || extOk;

  if (!typeOk) {
    return {
      ok: false,
      error: "That file isn't a PDF. Please upload your resume as a PDF file.",
    };
  }
  if (file.size > MAX_RESUME_BYTES) {
    const mb = (file.size / 1024 / 1024).toFixed(1);
    return {
      ok: false,
      error: `That file is ${mb} MB — please upload a PDF under 5 MB.`,
    };
  }
  if (file.size === 0) {
    return {
      ok: false,
      error: "That file appears to be empty. Please choose another PDF.",
    };
  }
  return { ok: true };
}

/**
 * Simulate an upload, reporting 0→100 progress.
 * @param onProgress called with an integer percentage
 */
export function uploadResume(
  file: File,
  onProgress: (percent: number) => void,
  signal?: AbortSignal
): Promise<{ fileName: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    let percent = 0;

    const tick = () => {
      if (signal?.aborted) {
        clearInterval(timer);
        reject(new Error("Upload cancelled."));
        return;
      }
      // Ease out as it approaches 100 so it feels like a real transfer.
      const step = percent < 70 ? 8 + Math.random() * 10 : 3 + Math.random() * 4;
      percent = Math.min(100, percent + step);
      onProgress(Math.round(percent));

      if (percent >= 100) {
        clearInterval(timer);
        // Small settle delay so the user actually sees 100%.
        setTimeout(
          () => resolve({ fileName: file.name, sizeBytes: file.size }),
          220
        );
      }
    };

    const timer = setInterval(tick, 130);
  });
}
