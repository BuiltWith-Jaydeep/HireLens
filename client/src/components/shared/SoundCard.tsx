// "Sound" on the Account page — the full control for the app's sound language
// (docs/ui-sound-proposal.md). The quick mute lives in the account menu; this is
// where the volume is set too.
//
// The choice is kept on this device (localStorage), not on the server: it is a
// property of where you are sitting, not of your account.

import { MAX_VOLUME, getVolume, playCue, setSoundOn, setVolume, useSoundOn, useSoundVolume } from "../../lib/sound";
import { Card, Switch } from "../ui";
import { VolumeOffIcon, VolumeOnIcon } from "../ui/icons";

export function SoundCard() {
  const on = useSoundOn();
  const volume = useSoundVolume();

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--ink)]">
        {on ? <VolumeOnIcon size={16} /> : <VolumeOffIcon size={16} />} Sound
      </h2>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p id="sound-label" className="font-medium text-[var(--ink)]">
            Interface sounds
          </p>
          <p id="sound-hint" className="mt-1 text-sm text-[var(--ink-muted)]">
            Short, quiet tones for presses, moves and outcomes — and the notification bell. Kept on this
            device, so it does not follow you to another computer.
          </p>
        </div>
        <Switch
          checked={on}
          onChange={(next) => {
            setSoundOn(next);
            // Turning it on is heard at once, so the level is never a surprise.
            if (next) playCue("success");
          }}
          aria-labelledby="sound-label"
          aria-describedby="sound-hint"
        />
      </div>

      {on && (
        <div className="mt-5 max-w-sm">
          <label htmlFor="sound-volume" className="text-sm font-medium text-[var(--ink)]">
            Volume
          </label>
          <input
            id="sound-volume"
            type="range"
            min={5}
            max={MAX_VOLUME * 100}
            step={5}
            value={Math.round(volume * 100)}
            onChange={(e) => setVolume(Number(e.target.value) / 100)}
            // Heard once the slider is let go, not on every step.
            onPointerUp={() => playCue("select")}
            onKeyUp={() => playCue("select")}
            className="mt-2 w-full accent-[var(--role)]"
            aria-describedby="sound-volume-hint"
          />
          <p id="sound-volume-hint" className="mt-1 text-xs text-[var(--ink-muted)]">
            {Math.round((getVolume() / MAX_VOLUME) * 100)}% of the loudest HireLens will go.
          </p>
        </div>
      )}
    </Card>
  );
}
