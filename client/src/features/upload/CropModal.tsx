// BUG-002: the crop step shown after a logo/photo is picked (and compressed,
// if it needed to be) — pan and pinch/scroll-zoom to frame it, then "Use this
// crop" kicks off the real upload, or "Choose a different file" reopens the
// picker. Stored square either way; the photo additionally shows a round
// guide so the person can see how it will appear as an avatar.

import { useCallback, useState } from "react";
import Cropper, { type Area, type Point } from "react-easy-crop";
import { Button } from "../../components/ui";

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

  const onComplete = useCallback((_: Area, areaPixels: Area) => setArea(areaPixels), []);

  return (
    <div className="hl-app fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="glass-strong hl-pop relative z-10 flex w-full max-w-md flex-col gap-4 rounded-2xl p-5">
        <div>
          <h2 className="text-base font-semibold text-[var(--ink)]">Frame your {round ? "photo" : "logo"}</h2>
          <p className="mt-0.5 text-sm text-[var(--ink-2)]">Drag to reposition, scroll or pinch to zoom.</p>
        </div>

        <div className="relative h-64 w-full overflow-hidden rounded-xl bg-black/80">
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
          />
        </div>

        <input
          type="range"
          aria-label="Zoom"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="w-full accent-[var(--role)]"
        />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onChooseDifferent}>
            Choose a different file
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => area && onCropped(area)} disabled={!area}>
            Use this crop
          </Button>
        </div>
      </div>
    </div>
  );
}
