// Super-admin AI usage — 👑 (/super/ai). How much AI the platform used today,
// which keys are working (by position — a key itself never leaves the server),
// what is waiting for the nightly retry, and the two limits that keep the keys
// from being drained. Counts only: no resume, score or candidate is shown.
//
// B15b: keys can be added, switched off and removed here. A key is typed once,
// goes to the server and never comes back — the list shows its last 4 characters.
//
// Search by meaning (B13b) has its own block: its own model, budget, counters
// and limits — a search can never use up what scoring needs.

import { useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  PageHeader,
  Progress,
  Section,
  SelectField,
  SkeletonTiles,
  StatTile,
  StateWrapper,
  TextField,
  humanizeError,
} from "../../components/ui";
import { ClockIcon, FileTextIcon, PlusIcon, SearchIcon, SparklesIcon, UsersIcon, WarningIcon } from "../../components/ui/icons";
import {
  useAddAiKey,
  useAiUsage,
  useRemoveAiKey,
  useSwitchAiKey,
  useUpdateAiSearchSettings,
  useUpdateAiSettings,
} from "../../hooks/usePlatform";
import { formatDateTime } from "../../lib/utils/format";
import { scrollToSection } from "../../lib/utils/scroll";
import { toast } from "../../stores/uiStore";
import { AI_DAILY_CALLS_MAX, AI_LOW_BUDGET_SHARE, AI_RESUME_FILES_MAX, aiKeyAddSchema, aiSettingsSchema } from "@shared/validation/platform";
import { AI_DAILY_EMBEDS_MAX, AI_SEARCHES_PER_HOUR_MAX, aiSearchSettingsSchema } from "@shared/validation/search";
import type { AiFeature, AiKeyInfo, AiProvider, AiSearchSettings, AiSearchUsage, AiSettings, AiUsage } from "@shared/types";

const FEATURE_LABEL: Record<AiFeature, string> = {
  match: "Match scores (at apply)",
  general: "Resume scores",
  vision: "Scanned PDFs read",
};
const PROVIDER_LABEL: Record<AiProvider, string> = { gemini: "Google Gemini", groq: "Groq (backup)" };

export default function SuperAiUsage() {
  const usage = useAiUsage();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="AI usage"
        description="Resume and match scoring across the platform. You see counts and each key's last 4 characters — never a whole key, a resume or a candidate."
      />
      <StateWrapper
        isLoading={usage.isLoading}
        isError={usage.isError}
        error={usage.error}
        data={usage.data}
        isEmpty={() => false}
        onRetry={() => usage.refetch()}
        loading={<SkeletonTiles count={4} />}
        empty={<EmptyState icon={<SparklesIcon size={24} />} title="Nothing yet" description="Usage appears once a resume is analyzed." />}
      >
        {(u) => <Usage u={u} />}
      </StateWrapper>
    </div>
  );
}

function Usage({ u }: { u: AiUsage }) {
  const cap = u.settings.aiDailyCalls;
  const used = Math.min(100, (u.calls / cap) * 100);
  const low = u.calls >= cap * AI_LOW_BUDGET_SHARE;
  const full = u.calls >= cap;
  const working = u.keys.filter((k) => k.state === "working").length;
  const inUse = u.keys.filter((k) => k.state !== "off").length;
  const waiting = u.waiting.applications + u.waiting.resumes;
  const peak = Math.max(1, ...u.history.map((d) => d.calls));

  return (
    <>
      {inUse === 0 ? (
        <Notice tone="var(--danger)">No AI key is in use, so nothing is being scored. Add one under Keys.</Notice>
      ) : working === 0 ? (
        <Notice tone="var(--danger)">Every key is resting, so nothing can be scored right now. Scores are filled in by the nightly retry.</Notice>
      ) : full ? (
        <Notice tone="var(--danger)">Today's limit is used up. New resumes and applications are saved without a score and scored by the nightly retry.</Notice>
      ) : low ? (
        <Notice tone="var(--warning)">
          Over {Math.round(AI_LOW_BUDGET_SHARE * 100)}% of today's limit is used. Only match scores still run; resume scores wait for the nightly retry.
        </Notice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="AI calls today" onClick={() => scrollToSection("ai-today")} value={u.calls} hint={`of ${cap.toLocaleString("en-IN")} allowed`} icon={<SparklesIcon size={20} />} />
        <StatTile
          label="Keys working" onClick={() => scrollToSection("ai-keys")}
          value={`${working} / ${inUse}`}
          hint={working === inUse ? "All keys are answering" : "The others are resting"}
          icon={<UsersIcon size={20} />}
          tone={working === inUse ? "var(--success)" : "var(--warning)"}
        />
        <StatTile
          label="Failed today" onClick={() => scrollToSection("ai-week")}
          value={u.failures}
          hint="Requests no key could answer"
          icon={<WarningIcon size={20} />}
          tone={u.failures ? "var(--warning)" : "var(--success)"}
        />
        <StatTile
          label="Waiting for a score" onClick={() => scrollToSection("ai-today")}
          value={waiting}
          hint={`${u.waiting.applications} application${u.waiting.applications === 1 ? "" : "s"}, ${u.waiting.resumes} resume${u.waiting.resumes === 1 ? "" : "s"}`}
          icon={<ClockIcon size={20} />}
          tone={waiting ? "var(--info)" : "var(--success)"}
        />
      </div>

      <Section id="ai-today" title="Today" description={`India time, ${u.day}. The count starts again at midnight.`}>
        <Card className="flex flex-col gap-4">
          <Progress value={used} label="Share of today's limit used" />
          <ul className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(FEATURE_LABEL) as AiFeature[]).map((f) => (
              <li key={f} className="glass-subtle flex items-center justify-between gap-3 rounded-xl px-4 py-3">
                <span className="text-sm text-[var(--ink-2)]">{FEATURE_LABEL[f]}</span>
                <span className="text-lg font-bold tabular-nums text-[var(--ink)]">{u.byFeature[f]}</span>
              </li>
            ))}
          </ul>
        </Card>
      </Section>

      <Section id="ai-week" title="Last 7 days" description="AI calls per day.">
        <Card>
          <ul className="flex h-40 items-end gap-2" aria-label="AI calls per day">
            {u.history.map((d) => (
              <li key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${d.calls} calls, ${d.failures} failed`}>
                <span className="text-xs font-semibold tabular-nums text-[var(--ink)]">{d.calls}</span>
                <span
                  className="w-full max-w-12 rounded-t-lg"
                  style={{ height: `${Math.max(2, (d.calls / peak) * 100)}%`, background: "var(--role)", opacity: d.day === u.day ? 1 : 0.55 }}
                  aria-hidden
                />
                <span className="truncate text-[11px] text-[var(--ink-muted)]">{d.label}</span>
              </li>
            ))}
          </ul>
        </Card>
      </Section>

      <Keys u={u} />

      {/* Saved values changed (another tab, or after a save): start the form from them again. */}
      <LimitsForm key={`${u.settings.aiDailyCalls}-${u.settings.aiResumeFilesPerDay}`} settings={u.settings} />

      <SmartSearch s={u.search} />
    </>
  );
}

/** Search by meaning: its own budget, shown apart from scoring's. */
function SmartSearch({ s }: { s: AiSearchUsage }) {
  const cap = s.settings.aiDailyEmbeds;
  const used = Math.min(100, (s.calls / cap) * 100);
  const low = s.calls >= cap * AI_LOW_BUDGET_SHARE;
  const full = s.calls >= cap;

  return (
    <>
      <Section
        id="ai-search"
        title="Smart search"
        description={`Search by meaning uses the Gemini keys with its own model (${s.model}) and its own daily budget — it never spends the scoring budget above, and a key resting for search still scores.`}
      >
        {s.keys.total === 0 ? (
          <Notice tone="var(--danger)">No Gemini key is set on the server, so every search is by words.</Notice>
        ) : s.keys.working === 0 ? (
          <Notice tone="var(--danger)">Every key is resting for search, so searches are by words right now. Scoring is not affected.</Notice>
        ) : full ? (
          <Notice tone="var(--danger)">Today's search budget is used up. Searches are by words; new jobs and resumes are read by the nightly run.</Notice>
        ) : low ? (
          <Notice tone="var(--warning)">
            Over {Math.round(AI_LOW_BUDGET_SHARE * 100)}% of today's search budget is used. Typed searches are by words; new jobs and resumes are still read.
          </Notice>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Search calls today" onClick={() => scrollToSection("ai-search")} value={s.calls} hint={`of ${cap.toLocaleString("en-IN")} allowed`} icon={<SearchIcon size={20} />} />
          <StatTile
            label="Keys working for search" onClick={() => scrollToSection("ai-keys")}
            value={`${s.keys.working} / ${s.keys.total}`}
            hint={s.keys.working === s.keys.total ? "All Gemini keys are answering" : "The others are resting"}
            icon={<UsersIcon size={20} />}
            tone={s.keys.working === s.keys.total ? "var(--success)" : "var(--warning)"}
          />
          <StatTile
            label="Failed today" onClick={() => scrollToSection("ai-search")}
            value={s.failures}
            hint="Requests no key could answer"
            icon={<WarningIcon size={20} />}
            tone={s.failures ? "var(--warning)" : "var(--success)"}
          />
          <StatTile
            label="Waiting to be read" onClick={() => scrollToSection("ai-search")}
            value={s.waiting}
            hint="Jobs and resumes the nightly run will read"
            icon={<ClockIcon size={20} />}
            tone={s.waiting ? "var(--info)" : "var(--success)"}
          />
        </div>

        <Card className="flex flex-col gap-4">
          <Progress value={used} label="Share of today's search budget used" />
          <ul className="grid gap-3 sm:grid-cols-2">
            <li className="glass-subtle flex items-center justify-between gap-3 rounded-xl px-4 py-3">
              <span className="text-sm text-[var(--ink-2)]">Searches people typed</span>
              <span className="text-lg font-bold tabular-nums text-[var(--ink)]">{s.byUse.search}</span>
            </li>
            <li className="glass-subtle flex items-center justify-between gap-3 rounded-xl px-4 py-3">
              <span className="text-sm text-[var(--ink-2)]">Jobs and resumes read</span>
              <span className="text-lg font-bold tabular-nums text-[var(--ink)]">{s.byUse.store}</span>
            </li>
          </ul>
        </Card>
      </Section>

      <SearchLimitsForm key={`${s.settings.aiDailyEmbeds}-${s.settings.aiSearchesPerHour}`} settings={s.settings} />
    </>
  );
}

const STATE_LABEL: Record<AiKeyInfo["state"], string> = { working: "Working", resting: "Resting", off: "Off" };
const STATE_TONE: Record<AiKeyInfo["state"], string> = { working: "var(--success)", resting: "var(--warning)", off: "var(--ink-muted)" };

/** The key pool: what each key did today, and adding, switching off and removing keys. */
function Keys({ u }: { u: AiUsage }) {
  const switchKey = useSwitchAiKey();
  const removeKey = useRemoveAiKey();
  const [removing, setRemoving] = useState<AiKeyInfo | null>(null);

  const run = async (work: Promise<unknown>, done: string) => {
    try {
      await work;
      toast.success(done);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <Section
      id="ai-keys"
      title="Keys"
      description="In the order they are tried. A key rests after Google or Groq refuses it, then comes back by itself. The backup is asked only when no Gemini key can answer."
    >
      {u.keys.length === 0 ? (
        <EmptyState icon={<SparklesIcon size={24} />} title="No keys" description="Add a key below, or set GEMINI_API_KEYS in the server's environment." />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-[var(--glass-border-soft)]">
            {u.keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
                <span className="w-14 text-sm font-semibold tabular-nums text-[var(--ink)]">Key {k.position}</span>
                <span className="min-w-0 flex-1 text-sm text-[var(--ink-2)]">
                  {PROVIDER_LABEL[k.provider]} · {u.models[k.provider]}
                  <span className="block text-xs text-[var(--ink-muted)]">
                    ends in <span className="font-mono">{k.last4}</span> · {k.source === "env" ? "set on the server" : "added here"} · {k.calls} asked today
                    {k.failures > 0 ? `, ${k.failures} not answered` : ""}
                    {k.state === "resting" && k.until ? ` · resting until ${formatDateTime(k.until)}` : ""}
                  </span>
                </span>
                <Badge size="sm" color={STATE_TONE[k.state]}>
                  {STATE_LABEL[k.state]}
                </Badge>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={switchKey.isPending}
                  aria-label={`${k.state === "off" ? "Switch on" : "Switch off"} key ending in ${k.last4}`}
                  onClick={() => void run(switchKey.mutateAsync({ id: k.id, disabled: k.state !== "off" }), k.state === "off" ? "Key switched on" : "Key switched off")}
                >
                  {k.state === "off" ? "Switch on" : "Switch off"}
                </Button>
                {k.source === "app" && (
                  <Button size="sm" variant="ghost" aria-label={`Remove key ending in ${k.last4}`} onClick={() => setRemoving(k)}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <AddKeyForm canAdd={u.canAddKeys} />

      <ConfirmModal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const key = removing;
          setRemoving(null);
          if (key) void run(removeKey.mutateAsync(key.id), "Key removed");
        }}
        title="Remove this key?"
        description={removing ? `The ${PROVIDER_LABEL[removing.provider]} key ending in ${removing.last4} is deleted from HireLens and is no longer asked. To use it again you paste it again.` : ""}
        confirmLabel="Remove key"
        destructive
      />
    </Section>
  );
}

function AddKeyForm({ canAdd }: { canAdd: boolean }) {
  const add = useAddAiKey();
  const [provider, setProvider] = useState<AiProvider>("gemini");
  const [key, setKey] = useState("");
  const checked = aiKeyAddSchema.safeParse({ provider, key });
  const error = key.trim() && !checked.success ? checked.error.issues[0]?.message : undefined;

  if (!canAdd) {
    return (
      <Notice tone="var(--info)">
        Keys can't be added from here yet: the server has no KEYS_SECRET. Set it in the server's environment, or add keys to GEMINI_API_KEYS / GROQ_API_KEYS there.
      </Notice>
    );
  }

  const onAdd = async () => {
    if (!checked.success) return;
    try {
      await add.mutateAsync(checked.data);
      setKey("");
      toast.success("Key added", "It was checked and joins the pool now.");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <Card>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void onAdd();
        }}
        noValidate
      >
        <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
          <SelectField
            label="Provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as AiProvider)}
            options={[
              { value: "gemini", label: "Google Gemini" },
              { value: "groq", label: "Groq (backup)" },
            ]}
          />
          <TextField
            label="New key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            error={error}
            hint="It is checked once, stored encrypted and never shown again. It is saved for this site only — a key added on your own computer is not on the live site."
          />
        </div>
        <div>
          <Button type="submit" leftIcon={<PlusIcon size={15} />} disabled={!checked.success} loading={add.isPending}>
            Add key
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Notice({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <Card className="flex items-start gap-3" role="status">
      <span className="mt-0.5 shrink-0" style={{ color: tone }}>
        <WarningIcon size={18} aria-hidden />
      </span>
      <p className="text-sm text-[var(--ink)]">{children}</p>
    </Card>
  );
}

function LimitsForm({ settings }: { settings: AiSettings }) {
  const save = useUpdateAiSettings();
  const [daily, setDaily] = useState(String(settings.aiDailyCalls));
  const [files, setFiles] = useState(String(settings.aiResumeFilesPerDay));

  const input = { aiDailyCalls: Number(daily), aiResumeFilesPerDay: Number(files) };
  const checked = aiSettingsSchema.safeParse(daily.trim() && files.trim() ? input : {});
  const errorOf = (field: keyof AiSettings) =>
    checked.success ? undefined : checked.error.issues.find((i) => i.path[0] === field)?.message;
  const changed = input.aiDailyCalls !== settings.aiDailyCalls || input.aiResumeFilesPerDay !== settings.aiResumeFilesPerDay;

  const onSave = async () => {
    if (!checked.success) return;
    try {
      await save.mutateAsync(checked.data);
      toast.success("Limits saved", "They apply to the next AI request.");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <Section title="Limits" description="These keep the keys from being drained. A request over a limit is never refused — it is saved without a score and scored later.">
      <Card>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void onSave();
          }}
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="AI calls a day, whole platform"
              numeric="int"
              value={daily}
              onChange={(e) => setDaily(e.target.value.replace(/\D/g, ""))}
              error={daily.trim() ? errorOf("aiDailyCalls") : "Enter the daily limit."}
              hint={`1 to ${AI_DAILY_CALLS_MAX.toLocaleString("en-IN")}. Past ${Math.round(AI_LOW_BUDGET_SHARE * 100)}% only match scores run.`}
            />
            <TextField
              label="New resume files a day, per candidate"
              numeric="int"
              value={files}
              onChange={(e) => setFiles(e.target.value.replace(/\D/g, ""))}
              error={files.trim() ? errorOf("aiResumeFilesPerDay") : "Enter the limit."}
              hint={`1 to ${AI_RESUME_FILES_MAX}. The same file again is always free.`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" leftIcon={<FileTextIcon size={15} />} disabled={!checked.success || !changed} loading={save.isPending}>
              Save limits
            </Button>
            {checked.success && !changed && <p className="text-xs text-[var(--ink-muted)]">Change a value to save.</p>}
          </div>
        </form>
      </Card>
    </Section>
  );
}

function SearchLimitsForm({ settings }: { settings: AiSearchSettings }) {
  const save = useUpdateAiSearchSettings();
  const [daily, setDaily] = useState(String(settings.aiDailyEmbeds));
  const [hourly, setHourly] = useState(String(settings.aiSearchesPerHour));

  const input = { aiDailyEmbeds: Number(daily), aiSearchesPerHour: Number(hourly) };
  const checked = aiSearchSettingsSchema.safeParse(daily.trim() && hourly.trim() ? input : {});
  const errorOf = (field: keyof AiSearchSettings) =>
    checked.success ? undefined : checked.error.issues.find((i) => i.path[0] === field)?.message;
  const changed = input.aiDailyEmbeds !== settings.aiDailyEmbeds || input.aiSearchesPerHour !== settings.aiSearchesPerHour;

  const onSave = async () => {
    if (!checked.success) return;
    try {
      await save.mutateAsync(checked.data);
      toast.success("Search limits saved", "They apply to the next search.");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <Section title="Smart search limits" description="A search over a limit is never refused — it is answered by words. A search someone already made is free.">
      <Card>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void onSave();
          }}
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Search calls a day, whole platform"
              numeric="int"
              value={daily}
              onChange={(e) => setDaily(e.target.value.replace(/\D/g, ""))}
              error={daily.trim() ? errorOf("aiDailyEmbeds") : "Enter the daily limit."}
              hint={`1 to ${AI_DAILY_EMBEDS_MAX.toLocaleString("en-IN")}. Past ${Math.round(AI_LOW_BUDGET_SHARE * 100)}% only new jobs and resumes are read.`}
            />
            <TextField
              label="New smart searches an hour, per person"
              numeric="int"
              value={hourly}
              onChange={(e) => setHourly(e.target.value.replace(/\D/g, ""))}
              error={hourly.trim() ? errorOf("aiSearchesPerHour") : "Enter the limit."}
              hint={`1 to ${AI_SEARCHES_PER_HOUR_MAX.toLocaleString("en-IN")}. Repeating a search is always free.`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" leftIcon={<FileTextIcon size={15} />} disabled={!checked.success || !changed} loading={save.isPending}>
              Save search limits
            </Button>
            {checked.success && !changed && <p className="text-xs text-[var(--ink-muted)]">Change a value to save.</p>}
          </div>
        </form>
      </Card>
    </Section>
  );
}
