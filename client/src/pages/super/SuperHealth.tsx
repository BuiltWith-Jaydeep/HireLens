// Super-admin health check — 👑 (/super/health). Once a week the server asks
// every AI key one tiny question and logs in to every mail account without
// sending; "Run check now" does the same at once. Every check leaves a notice;
// an email goes out only from the weekly run and only when half or fewer of
// the Gemini keys or of the mail accounts are working. A key is shown by its
// last 4 characters only.

import { Badge, Button, Card, EmptyState, PageHeader, Section, SkeletonTiles, StatTile, StateWrapper, humanizeError } from "../../components/ui";
import { ActivityIcon, MailIcon, SparklesIcon, WarningIcon } from "../../components/ui/icons";
import { useHealth, useRunHealthCheck } from "../../hooks/usePlatform";
import { formatDateTime } from "../../lib/utils/format";
import { scrollToSection } from "../../lib/utils/scroll";
import { toast } from "../../stores/uiStore";
import type { HealthReport, HealthStatus } from "@shared/types";

type State = HealthReport["ai"][number]["state"] | HealthReport["mail"][number]["state"];
const STATE_LABEL: Record<State, string> = { working: "Working", "used-up": "Used up", broken: "Broken", off: "Off", paused: "Paused" };
const STATE_TONE: Record<State, string> = {
  working: "var(--success)",
  "used-up": "var(--warning)",
  broken: "var(--danger)",
  off: "var(--ink-muted)",
  paused: "var(--ink-muted)",
};
const PROVIDER_LABEL = { gemini: "Google Gemini", groq: "Groq (backup)" } as const;

export default function SuperHealth() {
  const health = useHealth();
  const run = useRunHealthCheck();

  const onRun = async () => {
    try {
      const status = await run.mutateAsync();
      const r = status.report;
      const bad = r ? r.ai.filter((k) => k.state === "broken").length + r.mail.filter((m) => m.state === "broken").length : 0;
      if (bad > 0) toast.error(`${bad} need${bad === 1 ? "s" : ""} your attention`, "See the result below.");
      else toast.success("Check finished", "Nothing is broken.");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Health check"
        description="Every AI key and every mail account, tested. It runs by itself once a week; you can run it whenever you like."
        action={
          <Button leftIcon={<ActivityIcon size={15} />} loading={run.isPending} onClick={() => void onRun()}>
            Run check now
          </Button>
        }
      />
      <StateWrapper
        isLoading={health.isLoading}
        isError={health.isError}
        error={health.error}
        data={health.data}
        isEmpty={(s) => s.report === null}
        onRetry={() => health.refetch()}
        loading={<SkeletonTiles count={3} />}
        empty={<EmptyState icon={<ActivityIcon size={24} />} title="No check has run yet" description="Press “Run check now”. The first weekly check runs with the next daily sweep." />}
      >
        {(s) => <Result s={s} report={s.report!} />}
      </StateWrapper>
    </div>
  );
}

function Result({ s, report }: { s: HealthStatus; report: HealthReport }) {
  const gemini = report.ai.filter((k) => k.provider === "gemini" && k.state !== "off");
  const groq = report.ai.filter((k) => k.provider === "groq" && k.state !== "off");
  const accounts = report.mail.filter((m) => m.state !== "paused");
  const working = (rows: { state: string }[]) => rows.filter((r) => r.state === "working").length;
  const tone = (rows: { state: string }[], shortage = false) =>
    shortage ? "var(--danger)" : working(rows) === rows.length ? "var(--success)" : "var(--warning)";

  return (
    <>
      {(report.shortage.ai || report.shortage.mail) && (
        <Card className="flex items-start gap-3" role="status">
          <span className="mt-0.5 shrink-0" style={{ color: "var(--danger)" }}>
            <WarningIcon size={18} aria-hidden />
          </span>
          <p className="text-sm text-[var(--ink)]">
            Too few are working: half or fewer of the {report.shortage.ai && report.shortage.mail ? "Gemini keys and of the mail accounts" : report.shortage.ai ? "Gemini keys" : "mail accounts"}.{" "}
            {report.emailed ? "This was also emailed to you." : report.by === "manual" ? "A check you run yourself never sends an email." : ""}
          </p>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Gemini keys working" onClick={() => scrollToSection("health-ai")} value={`${working(gemini)} / ${gemini.length}`} icon={<SparklesIcon size={20} />} tone={tone(gemini, report.shortage.ai)} />
        <StatTile label="Groq keys working" onClick={() => scrollToSection("health-ai")} value={`${working(groq)} / ${groq.length}`} hint="The backup" icon={<SparklesIcon size={20} />} tone={tone(groq)} />
        <StatTile label="Mail accounts working" onClick={() => scrollToSection("health-mail")} value={`${working(accounts)} / ${accounts.length}`} icon={<MailIcon size={20} />} tone={tone(accounts, report.shortage.mail)} />
      </div>

      <p className="text-sm text-[var(--ink-muted)]">
        Last check: {formatDateTime(report.ranAt)} ({report.by === "auto" ? "the weekly run" : "run by you"}).{" "}
        {s.nextAutoAt ? `The next weekly check is due ${formatDateTime(s.nextAutoAt)} and runs with that day's sweep.` : "The first weekly check runs with the next daily sweep."}
      </p>

      <Section
        id="health-ai"
        title="AI keys"
        description="Working: it answered. Used up: its quota is spent and comes back by itself. Broken: the provider refused it — replace it on the AI usage page."
      >
        {report.ai.length === 0 ? (
          <EmptyState icon={<SparklesIcon size={24} />} title="No keys" description="Add a key on the AI usage page." />
        ) : (
          <Card className="p-0">
            <ul className="divide-y divide-[var(--glass-border-soft)]">
              {report.ai.map((k, i) => (
                <li key={k.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="w-14 text-sm font-semibold tabular-nums text-[var(--ink)]">Key {i + 1}</span>
                  <span className="min-w-0 flex-1 text-sm text-[var(--ink-2)]">
                    {PROVIDER_LABEL[k.provider]} · ends in <span className="font-mono">{k.last4}</span>
                    <span className="block text-xs text-[var(--ink-muted)]">
                      {k.detail}
                      {k.state !== "off" ? ` · ${k.ms} ms` : ""} · {k.source === "env" ? "set on the server" : "added in the app"}
                    </span>
                  </span>
                  <Badge size="sm" color={STATE_TONE[k.state]}>
                    {STATE_LABEL[k.state]}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>

      <Section id="health-mail" title="Mail accounts" description="Each account is logged in to; no email is sent by the check.">
        {report.mail.length === 0 ? (
          <EmptyState icon={<MailIcon size={24} />} title="No sending account" description="Set SMTP_USER and SMTP_PASS in the server's environment." />
        ) : (
          <Card className="p-0">
            <ul className="divide-y divide-[var(--glass-border-soft)]">
              {report.mail.map((m) => (
                <li key={m.address} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1 text-sm text-[var(--ink-2)]">
                    <span className="block truncate font-semibold text-[var(--ink)]">{m.address}</span>
                    <span className="block text-xs text-[var(--ink-muted)]">{m.detail}</span>
                  </span>
                  <Badge size="sm" color={STATE_TONE[m.state]}>
                    {STATE_LABEL[m.state]}
                  </Badge>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>
    </>
  );
}
