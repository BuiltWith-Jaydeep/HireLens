// "Email me about updates" (phases.md B15) — one switch per account, on the
// candidate's profile, the admin's company profile and the recruiter's
// notifications page. Off = the hiring-event emails stop; the in-app notices,
// codes and account emails are not affected.

import type { Role } from "@shared/types";
import { useEmailUpdates, useSetEmailUpdates } from "../../hooks/useEmailUpdates";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import { Card, Skeleton, humanizeError } from "../ui";

const WHAT: Partial<Record<Role, string>> = {
  candidate: "When an application is received and when you are selected.",
  recruiter: "When your company's admin closes one of your jobs, with the closing report.",
  admin: "When a recruiter asks to close a job, when a job's seats are filled, and the closing report.",
};

export function EmailUpdatesSwitch() {
  const user = useSessionStore((s) => s.user);
  const query = useEmailUpdates(user?.id);
  const save = useSetEmailUpdates(user?.id ?? "");
  if (!user || !WHAT[user.role]) return null;

  const on = query.data?.enabled ?? true;
  const toggle = () =>
    save.mutate(!on, {
      onSuccess: (now) =>
        toast.success(now.enabled ? "Email updates are on" : "Email updates are off", now.enabled ? `We'll write to ${user.email}.` : "You'll still see every update in the app."),
      onError: (err) => {
        const { message, action } = humanizeError(err);
        toast.error(message, action);
      },
    });

  return (
    <Card className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 flex-1">
        <p id="email-updates-label" className="font-semibold text-[var(--ink)]">
          Email me about updates
        </p>
        <p id="email-updates-hint" className="mt-1 text-sm text-[var(--ink-muted)]">
          {WHAT[user.role]} Sent to {user.email}. Codes and account emails are always sent.
        </p>
        {query.isError && (
          <p role="alert" className="mt-1 text-sm text-[var(--danger)]">
            We couldn't load this setting. Refresh the page to try again.
          </p>
        )}
      </div>
      {query.isLoading ? (
        <Skeleton className="h-7 w-12 rounded-full" />
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="email-updates-label"
          aria-describedby="email-updates-hint"
          disabled={query.isError || save.isPending}
          onClick={toggle}
          className="relative h-7 w-12 shrink-0 rounded-full border border-[var(--glass-border-soft)] transition-colors disabled:opacity-60"
          style={{ background: on ? "var(--role)" : "rgba(15,23,42,0.18)" }}
        >
          <span
            className="absolute top-0.5 h-[1.375rem] w-[1.375rem] rounded-full bg-white shadow transition-[left]"
            style={{ left: on ? "1.4rem" : "0.125rem" }}
          />
        </button>
      )}
    </Card>
  );
}
