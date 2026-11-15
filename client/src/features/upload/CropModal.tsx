// BUG-002: the crop step shown after a logo/photo is picked (and compressed,
// if it needed to be) — pan and pinch/scroll-zoom to frame it, then "Use this
// crop" kicks off the real upload, or "Choose a different file" reopens the
// picker. Stored square either way; the photo additionally shows a round
// guide so the person can see how it will appear as an avatar.
//
// Built on the shared Modal (focus trap, Esc, focus return, role colour —
// BUG-010) rather than a hand-rolled overlay.

import { useCallback, useEffect, useState } from "react";
import Cropper, { type Area, type Point } from "react-easy-crop";
import { Button, Modal } from "../../components/ui";

interface CropModalProps {
  file: File;
  /** A round guide for the photo; the logo stays square. */
  round?: boolean;
  onCancel: () => void;
  onChooseDifferent: () => void;
  onCropped: (area: Area) => void;
}

export function CropModal({ file, round, onCancel, onChooseDifferent, onCropped }: CropModalProps) {
  const [imageUrl] = useState(() => URL.createObjectURL(file));
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => () => URL.revokeObjectURL(imageUrl), [imageUrl]);

  const onComplete = useCallback((_: Area, areaPixels: Area) => setArea(areaPixels), []);

  return (
    <Modal
      open
      onClose={onCancel}
      title={`Frame your ${round ? "photo" : "logo"}`}
      description="Drag to reposition, scroll or pinch to zoom."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onChooseDifferent}>
            Choose a different file
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => area && onCropped(area)} disabled={!area}>
            Use this crop
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="relative h-64 w-full overflow-hidden r-md bg-shade-3">
          <Cropper
            image={imageUrl}
            crop={crop}
            zoom={zoom}
            aspect={1}
            cropShape={round ? "round" : "rect"}
            showGrid={!round}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onComplete}
            onMediaLoaded={(m) => setNatural({ width: m.naturalWidth, height: m.naturalHeight })}
          />
        </div>

        {natural && (
          <p className="text-xs text-[var(--ink-muted)]">
            {file.name} · {natural.width} × {natural.height} · {file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`}
          </p>
        )}

        <input
          type="range"
          aria-label="Zoom"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="hl-range"
          style={{ "--fill": `${((zoom - 1) / 2) * 100}%` } as React.CSSProperties}
        />
      </div>
    </Modal>
  );
}
