// The company logo drop zone of the company signup (design: signup-company.html, B6/BUG-002):
// empty → drag-over → optimising / uploading / checking → done, or refused with the reason.
// The file itself goes through useImageUpload (crop, compress, presigned upload, server check).

import { useRef, useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import { AlertIcon, BuildingIcon, TrashIcon, UploadIcon } from "../../../components/ui/icons";
import type { UploadPhase } from "../../upload/UploadProgress";
import { FieldMsg } from "./NightWizard";
import { playCue } from "../../../lib/sound";

const HELP = "PNG, JPG or WebP · up to 1 MB";

interface Props {
  accept: string;
  /** The uploaded logo (from this visit or a restored draft), if any. */
  logo: { name: string; thumbnailUrl?: string | null } | null;
  phase: UploadPhase | null;
  percent: number;
  error: string | null;
  onFile: (file: File) => void;
  onRemove: () => void;
}

export function LogoDrop({ accept, logo, phase, percent, error, onFile, onRemove }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  const busy = phase !== null && phase !== "done";
  const open = () => {
    if (!busy) input.current?.click();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
      e.preventDefault();
      open();
    }
  };
  const drag = {
    onDragEnter: (e: DragEvent) => {
      e.preventDefault();
      if (depth.current++ === 0 && !busy) setOver(true);
    },
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDragLeave: () => {
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      depth.current = 0;
      setOver(false);
      const file = e.dataTransfer.files[0];
      if (file && !busy) {
        playCue("drop");
        onFile(file);
      }
    },
  };

  const label = phase === "optimising" ? "Optimising your logo…" : phase === "checking" ? "Checking your logo…" : `Uploading… ${Math.round(percent)}%`;
  const pct = phase === "checking" ? 99 : phase === "optimising" ? 0 : Math.min(99, percent);
  const state = busy ? "busy" : over ? "over" : logo ? "done" : "empty";

  return (
    <div className={`hl-lfield${error ? " is-invalid" : ""}`}>
      <span className="hl-label" id="co-logo-label">
        Company logo <span className="hl-opt">(optional)</span>
      </span>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hl-sr-only"
        tabIndex={-1}
        aria-labelledby="co-logo-label"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      <div
        className={`hl-drop${state === "over" ? " is-over" : state === "done" ? " is-done" : ""}`}
        role="button"
        tabIndex={0}
        aria-describedby="co-logo-help"
        aria-label={logo ? `Company logo: ${logo.name}. Press to replace it` : "Choose a company logo"}
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest("[data-remove]")) open();
        }}
        onKeyDown={onKey}
        {...drag}
      >
        <span className="hl-drop__ico">
          {busy ? (
            <span className="hl-spinner" aria-hidden />
          ) : logo?.thumbnailUrl ? (
            <img src={logo.thumbnailUrl} alt="Logo preview" />
          ) : error ? (
            <AlertIcon size={20} aria-hidden />
          ) : logo ? (
            <BuildingIcon size={20} aria-hidden />
          ) : (
            <UploadIcon size={20} aria-hidden />
          )}
        </span>
        <span className="hl-drop__text" id="co-logo-help" aria-live="polite">
          {busy ? (
            <>
              <b>Your logo</b>
              <span>{label}</span>
            </>
          ) : state === "over" ? (
            <>
              <b>Drop it to upload</b>
              <span>{HELP}</span>
            </>
          ) : logo ? (
            <>
              <b>{logo.name}</b>
              <span>Ready · we keep a sharp 512 px copy</span>
            </>
          ) : (
            <>
              <b>Drop your logo here</b>
              <span>{HELP}</span>
            </>
          )}
        </span>
        {busy ? (
          <div className="hl-bar" style={{ flexBasis: "100%" }} aria-hidden>
            <i style={{ width: `${pct}%` }} />
          </div>
        ) : (
          <span className="hl-drop__end">
            <button type="button" className="hl-btn hl-btn--ghost" onClick={open}>
              {logo ? "Replace" : error ? "Choose another" : "Choose file"}
            </button>
            {logo ? (
              <button type="button" className="hl-link hl-link--quiet" data-remove onClick={onRemove}>
                <TrashIcon size={16} aria-hidden /> Remove
              </button>
            ) : null}
          </span>
        )}
      </div>
      <FieldMsg id="co-logo-err" message={error ?? undefined} />
    </div>
  );
}
