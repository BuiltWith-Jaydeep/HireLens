// Super-admin email usage — 👑 (/super/email). What each sending account sent,
// what failed and why, and what is waiting for another try. Counts, account
// addresses and error reasons only: never a recipient, a subject or a text —
// most emails go to candidates, and the super-admin never sees candidate data.

import { Badge, Button, Card, EmptyState, PageHeader, Progress, Section, SkeletonTiles, StatTile, StateWrapper, humanizeError } from "../../components/ui";
import { CheckCircleIcon, ClockIcon, MailIcon, SendIcon, UndoIcon, WarningIcon } from "../../components/ui/icons";
import { useEmailUsage, usePauseMailAccount, useRetryEmails } from "../../hooks/usePlatform";
import { formatDateTime } from "../../lib/utils/format";
import { toast } from "../../stores/uiStore";
import type { EmailUsage } from "@shared/types";

const kindLabel = (kind: string) => kind.replace(/-/g, " ");

export default function SuperEmail() {
  const usage = useEmailUsage();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Email usage"
        description="Every email HireLens sends. You see counts, the sending accounts and why an email failed — never who it was for or what it said."
      />
      <StateWrapper
        isLoading={usage.isLoading}
        isError={usage.isError}
        error={usage.error}
        data={usage.data}
        isEmpty={() => false}
        onRetry={() => usage.refetch()}
        loading={<SkeletonTiles count={4} />}
        empty={<EmptyState icon={<MailIcon size={24} />} title="Nothing yet" description="Emails appear once one is sent." />}
      >
        {(u) => <Usage u={u} />}
      </StateWrapper>
    </div>
  );
}

function Usage({ u }: { u: EmailUsage }) {
  const retry = useRetryEmails();
  const pause = usePauseMailAccount();
  const peak = Math.max(1, ...u.history.map((d) => d.sent + d.failed));
  const sending = u.accounts.filter((a) => !a.paused).length;

  const onRetry = async () => {
    try {
      const done = await retry.mutateAsync();
      if (done.tried === 0) toast.success("Nothing to retry", "No email is waiting for another try.");
      else toast.success(`${done.sent} of ${done.tried} sent`, done.sent < done.tried ? "The rest failed again — see the reasons below." : undefined);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  const onPause = async (address: string, paused: boolean) => {
    try {
      await pause.mutateAsync({ address, paused });
      toast.success(paused ? "Account paused" : "Account sending again");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  return (
    <>
      {u.mode === "log" && (
        <Notice>Emails are only recorded on this server (EMAIL_MODE=log): nothing is really sent, so nothing can fail.</Notice>
      )}
      {u.mode === "send" && u.accounts.length > 0 && sending === 0 && (
        <Notice>Every sending account is paused, so no email leaves the server. Emails wait and are tried again when an account is resumed.</Notice>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Sent, last 24 hours" value={u.day.sent} hint={u.day.logged ? `${u.day.logged} only recorded` : "Delivered to the mail server"} icon={<SendIcon size={20} />} tone="var(--success)" />
        <StatTile label="Not sent" value={u.day.failed} hint="Failed or skipped" icon={<WarningIcon size={20} />} tone={u.day.failed ? "var(--warning)" : "var(--success)"} />
        <StatTile label="Waiting for another try" value={u.day.waiting} hint={`Up to ${u.maxTries} tries within a day`} icon={<ClockIcon size={20} />} tone={u.day.waiting ? "var(--info)" : "var(--success)"} />
        <StatTile label="Given up" value={u.day.lost} hint="Codes, and emails out of tries" icon={<WarningIcon size={20} />} tone={u.day.lost ? "var(--danger)" : "var(--success)"} />
      </div>

      <Section
        title="Sending accounts"
        description={`The accounts take turns: each email leaves from the one that sent the fewest in the last 24 hours. Per account a day: hiring updates stop at ${u.budgets.event}, account notices at ${u.budgets.notice}, codes at ${u.budgets.code}.`}
      >
        {u.accounts.length === 0 ? (
          <EmptyState icon={<MailIcon size={24} />} title="No sending account" description="Set SMTP_USER and SMTP_PASS in the server's environment." />
        ) : (
          <Card className="p-0">
            <ul className="divide-y divide-[var(--glass-border-soft)]">
              {u.accounts.map((a) => (
                <li key={a.address} className="flex flex-col gap-2 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--ink)]">{a.address}</span>
                    <span className="text-xs text-[var(--ink-muted)]">
                      {a.sent} sent today · {a.failed} failed · {a.sentWeek} this week
                    </span>
                    <Badge size="sm" color={a.paused ? "var(--ink-muted)" : "var(--success)"}>
                      {a.paused ? "Paused" : "Sending"}
                    </Badge>
                    <Button size="sm" variant="ghost" disabled={pause.isPending} aria-label={`${a.paused ? "Resume" : "Pause"} ${a.address}`} onClick={() => void onPause(a.address, !a.paused)}>
                      {a.paused ? "Resume" : "Pause"}
                    </Button>
                  </div>
                  <Progress value={Math.min(100, (a.sent / u.budgets.code) * 100)} label={`Share of ${a.address}'s day used`} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>

      <Section title="Last 7 days" description="Emails sent per day; the darker cap is what failed.">
        <Card>
          <ul className="flex h-40 items-end gap-2" aria-label="Emails per day">
            {u.history.map((d) => (
              <li key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${d.sent} sent, ${d.failed} failed`}>
                <span className="text-xs font-semibold tabular-nums text-[var(--ink)]">{d.sent}</span>
                {d.failed > 0 && (
                  <span className="w-full max-w-12 rounded-t-lg" style={{ height: `${Math.max(2, (d.failed / peak) * 100)}%`, background: "var(--danger)" }} aria-hidden />
                )}
                <span
                  className={d.failed > 0 ? "w-full max-w-12" : "w-full max-w-12 rounded-t-lg"}
                  style={{ height: `${Math.max(2, (d.sent / peak) * 100)}%`, background: "var(--role)", opacity: 0.7 }}
                  aria-hidden
                />
                <span className="truncate text-[11px] text-[var(--ink-muted)]">{d.label}</span>
              </li>
            ))}
          </ul>
        </Card>
      </Section>

      {u.byKind.length > 0 && (
        <Section title="By kind of email" description="The last 24 hours.">
          <Card className="p-0">
            <ul className="divide-y divide-[var(--glass-border-soft)]">
              {u.byKind.map((k) => (
                <li key={k.kind} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="flex-1 text-sm capitalize text-[var(--ink-2)]">{kindLabel(k.kind)}</span>
                  <span className="text-sm tabular-nums text-[var(--ink)]">{k.sent} sent</span>
                  <span className="w-20 text-right text-sm tabular-nums" style={{ color: k.failed ? "var(--danger)" : "var(--ink-muted)" }}>
                    {k.failed} failed
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </Section>
      )}

      <Section
        title="Emails that were not sent"
        description={`The newest of the last 7 days. A failed email is tried again by itself — with the next email that goes out and once a day — up to ${u.maxTries} times within 24 hours. A code is never sent again: it expires in minutes.`}
        action={
          <Button variant="secondary" leftIcon={<UndoIcon size={15} />} loading={retry.isPending} disabled={u.day.waiting === 0} onClick={() => void onRetry()}>
            Retry now
          </Button>
        }
      >
        {u.failures.length === 0 ? (
          <EmptyState icon={<CheckCircleIcon size={24} />} title="Nothing failed" description="Every email of the last 7 days was sent." />
        ) : (
          <Card className="p-0">
            <ul className="divide-y divide-[var(--glass-border-soft)]">
              {u.failures.map((f) => (
                <li key={f.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold capitalize text-[var(--ink)]">{kindLabel(f.kind)}</span>
                    <span className="block text-xs text-[var(--ink-muted)]">
                      {formatDateTime(f.createdAt)} · {f.sender ? `last tried from ${f.sender}` : "no account tried"} · try {f.tries} of {u.maxTries}
                    </span>
                    <span className="block break-words text-xs text-[var(--ink-2)]">{f.error}</span>
                  </span>
                  <Badge size="sm" color={f.state === "waiting" ? "var(--info)" : "var(--danger)"}>
                    {f.state === "waiting" ? "Will retry" : "Given up"}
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

function Notice({ children }: { children: string }) {
  return (
    <Card className="flex items-start gap-3" role="status">
      <span className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }}>
        <WarningIcon size={18} aria-hidden />
      </span>
      <p className="text-sm text-[var(--ink)]">{children}</p>
    </Card>
  );
}
