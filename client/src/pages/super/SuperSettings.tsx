// Super-admin timers — 👑 (/super/settings, phases.md B17). The eight
// PlatformSetting values behind email codes, signup expiry and the hidden
// gate. The AI limits are not here: they are set on /super/ai, so each number
// is edited in one place only.

import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, EmptyState, PageHeader, SkeletonRows, StateWrapper, TextField, humanizeError } from "../../components/ui";
import { ClockIcon } from "../../components/ui/icons";
import { useTimerSettings, useUpdateTimerSettings } from "../../hooks/usePlatform";
import { toast } from "../../stores/uiStore";
import { TIMER_SETTING_KEYS, type TimerSettingKey, type TimerSettings } from "@shared/types";
import { TIMER_LIMITS, timerRange } from "@shared/validation/platform";

const GROUPS: { title: string; keys: TimerSettingKey[] }[] = [
  { title: "Email codes", keys: ["otpTtlMinutes", "otpResendSeconds", "otpMaxAttempts"] },
  { title: "Signups and requests", keys: ["unverifiedTtlHours", "pendingTtlDays", "rejectCooldownHours"] },
  { title: "The hidden gate", keys: ["superadminMaxAttempts", "superadminLockMinutes"] },
];

export default function SuperSettings() {
  const settings = useTimerSettings();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Timers" description="How long codes, signups and requests last. A change applies from the next request on." />
      <StateWrapper
        isLoading={settings.isLoading}
        isError={settings.isError}
        error={settings.error}
        data={settings.data}
        onRetry={() => settings.refetch()}
        loading={<SkeletonRows count={8} />}
        empty={<EmptyState icon={<ClockIcon size={24} />} title="No timers" description="Run the base seed to create them." />}
      >
        {(data) => <TimersForm saved={data} />}
      </StateWrapper>
      <p className="text-sm text-[var(--ink-2)]">
        The AI limits (calls a day, resume files a day, searches) are set on{" "}
        <Link to="/super/ai" className="font-medium text-[var(--role)] underline-offset-2 hover:underline">
          AI usage
        </Link>
        .
      </p>
    </div>
  );
}

type Typed = Record<TimerSettingKey, string>;

const asText = (saved: TimerSettings): Typed =>
  Object.fromEntries(TIMER_SETTING_KEYS.map((key) => [key, String(saved[key])])) as Typed;

/** The problem with one typed value, or null. Same limits as the server. */
function problemOf(key: TimerSettingKey, typed: string): string | null {
  const { min, max } = TIMER_LIMITS[key];
  const text = typed.trim();
  if (!/^\d+$/.test(text)) return "Enter a whole number.";
  const n = Number(text);
  return n < min || n > max ? timerRange(key) : null;
}

function TimersForm({ saved }: { saved: TimerSettings }) {
  const update = useUpdateTimerSettings();
  const [typed, setTyped] = useState<Typed>(() => asText(saved));
  const [touched, setTouched] = useState(false);
  const inputs = useRef<Partial<Record<TimerSettingKey, HTMLInputElement | null>>>({});

  const dirty = TIMER_SETTING_KEYS.some((key) => typed[key].trim() !== String(saved[key]));

  const save = async () => {
    setTouched(true);
    const firstBad = TIMER_SETTING_KEYS.find((key) => problemOf(key, typed[key]));
    if (firstBad) {
      inputs.current[firstBad]?.focus();
      return;
    }
    if (!dirty) {
      toast.info("Nothing to save", "The timers already have these values.");
      return;
    }
    try {
      const next = Object.fromEntries(TIMER_SETTING_KEYS.map((key) => [key, Number(typed[key].trim())])) as unknown as TimerSettings;
      const done = await update.mutateAsync(next);
      setTyped(asText(done));
      setTouched(false);
      toast.success("Timers saved", "They apply from the next request on.");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {GROUPS.map((group) => (
        <Card key={group.title}>
          <h2 className="text-base font-semibold text-[var(--ink)]">{group.title}</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {group.keys.map((key) => {
              const { label, unit, min, max } = TIMER_LIMITS[key];
              return (
                <TextField
                  key={key}
                  ref={(el) => {
                    inputs.current[key] = el;
                  }}
                  label={`${label} (${unit})`}
                  inputMode="numeric"
                  value={typed[key]}
                  maxLength={6}
                  hint={`${min} to ${max.toLocaleString("en-IN")} ${unit}`}
                  error={touched ? (problemOf(key, typed[key]) ?? undefined) : undefined}
                  onChange={(e) => {
                    setTouched(true);
                    setTyped((t) => ({ ...t, [key]: e.target.value }));
                  }}
                />
              );
            })}
          </div>
        </Card>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={update.isPending}>
          Save timers
        </Button>
        {dirty && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setTyped(asText(saved));
              setTouched(false);
            }}
          >
            Undo changes
          </Button>
        )}
      </div>
    </form>
  );
}
