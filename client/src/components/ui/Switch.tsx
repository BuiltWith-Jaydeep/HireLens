// An on/off switch. Name it with `aria-label` or `aria-labelledby`; the area
// that answers a tap is a little larger than the track (rules.md Rule 14).

import { playCue } from "../../lib/sound";

export function Switch({
  checked,
  onChange,
  disabled,
  id,
  ...aria
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => {
        playCue(checked ? "toggleOff" : "toggleOn");
        onChange(!checked);
      }}
      className="relative h-7 w-12 shrink-0 rounded-full border border-[var(--glass-border-soft)] transition-colors before:absolute before:-inset-2 before:content-[''] disabled:opacity-60"
      style={{ background: checked ? "var(--role)" : "var(--switch-off)" }}
      {...aria}
    >
      {/* The knob slides on a transform and stretches 12% while pressed (motion.css .hl-knob). */}
      <span aria-hidden className="hl-knob absolute left-[0.125rem] top-0.5 h-[1.375rem] rounded-full bg-surface-solid elev-1" />
    </button>
  );
}
