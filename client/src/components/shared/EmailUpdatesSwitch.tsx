// "Email me about updates" (phases.md B15) — one switch per account, on the
// candidate's profile, the admin's company profile and the recruiter's
// notifications page. Off = the hiring-event emails stop; the in-app notices,
// codes and account emails are not affected.

import type { Role } from "@shared/types";
import { useEmailUpdates, useSetEmailUpdates } from "../../hooks/useEmailUpdates";
import { useSessionStore } from "../../stores/sessionStore";
import { useUndoable } from "../../hooks/useUndoable";
import { Card, Skeleton, Switch } from "../ui";

const KEY = "email-updates";

const WHAT: Partial<Record<Role, string>> = {
  candidate: "When an application is received and when you are selected.",
  recruiter: "When your company's admin closes one of your jobs, with the closing report.",
  admin: "When a recruiter asks to close a job, when a job's seats are filled, and the closing report.",
};

export function EmailUpdatesSwitch() {
  const user = useSessionStore((s) => s.user);
  const query = useEmailUpdates(user?.id);
  const save = useSetEmailUpdates(user?.id ?? "");
  const undo = useUndoable<boolean>();
  if (!user || !WHAT[user.role]) return null;

  const on = undo.valueOf(KEY) ?? query.data?.enabled ?? true;
  const paused = query.data?.paused ?? false;
  // Shown at once, saved after a 5 s Undo window.
  const toggle = () => {
    if (undo.isWaiting(KEY)) {
      undo.cancel(KEY);
      return;
    }
    const next = !on;
    undo.schedule(KEY, {
      value: next,
      title: next ? "Email updates are on" : "Email updates are off",
      description: next ? `We'll write to ${user.email} — saved in 5 seconds.` : "You'll still see every update in the app — saved in 5 seconds.",
      commit: () => save.mutateAsync(next),
    });
  };

  return (
    <Card className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 flex-1">
        <p id="email-updates-label" className="font-semibold text-[var(--ink)]">
          Email me about updates
        </p>
        <p id="email-updates-hint" className="mt-1 text-sm text-[var(--ink-muted)]">
          {WHAT[user.role]} Sent to {user.email}. Codes and account emails are always sent.
        </p>
        {paused && (
          <p role="status" className="mt-1 text-sm font-medium text-[var(--ink-2)]">
            HireLens has paused update emails for now. You still get every update in the app, and your choice here is kept.
          </p>
        )}
        {query.isError && (
          <p role="alert" className="mt-1 text-sm text-[var(--danger)]">
            We couldn't load this setting. Refresh the page to try again.
          </p>
        )}
      </div>
      {query.isLoading ? (
        <Skeleton className="h-7 w-12 rounded-full" />
      ) : (
        <Switch checked={on} onChange={toggle} disabled={query.isError} aria-labelledby="email-updates-label" aria-describedby="email-updates-hint" />
      )}
    </Card>
  );
}
