// Account — /app/account, /recruiter/account, /admin/account (phases.md B17).
// Who you are signed in as, and the one thing every role can change here:
// their own password. The super-admin has no page: it has no password (the
// hidden gate's passphrase lives in the server's environment).

import { useMemo, useRef, useState } from "react";
import { Button, Card, PageHeader, TextField, humanizeError } from "../../components/ui";
import { LockIcon } from "../../components/ui/icons";
import { changePassword, passwordProblem } from "../../lib/api";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import type { Role } from "@shared/types";

const ROLE_LABEL: Record<Role, string> = {
  candidate: "Candidate",
  recruiter: "Recruiter",
  admin: "Company admin",
  superadmin: "Platform",
};

const RULES = [
  { label: "8+ characters", test: (v: string) => v.length >= 8 },
  { label: "a number", test: (v: string) => /[0-9]/.test(v) },
  { label: "a symbol", test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

type FieldName = "current" | "next" | "confirm";

export default function AccountPage() {
  const user = useSessionStore((s) => s.user);
  const signIn = useSessionStore((s) => s.signIn);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  const rules = useMemo(() => RULES.map((r) => ({ ...r, ok: r.test(next) })), [next]);

  if (!user) return null;

  /** Show the problems and put the cursor in the first field that has one (rules.md 7.1). */
  const fail = (found: Partial<Record<FieldName, string>>) => {
    setErrors(found);
    const first = (["current", "next", "confirm"] as const).find((name) => found[name]);
    if (first) ({ current: currentRef, next: nextRef, confirm: confirmRef })[first].current?.focus();
  };

  const save = async () => {
    if (busy) return;
    const found: Partial<Record<FieldName, string>> = {};
    if (!current) found.current = "Enter the password you log in with today.";
    const problem = passwordProblem(next);
    if (problem) found.next = problem;
    else if (next === current) found.next = "Choose a password that is different from your current one.";
    if (confirm !== next) found.confirm = "The two passwords don't match.";
    if (Object.keys(found).length > 0) return fail(found);

    setErrors({});
    setBusy(true);
    try {
      // The server answers with a new session for this browser only.
      signIn(await changePassword({ currentPassword: current, newPassword: next }));
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Password changed", "You're still signed in here. Every other device was signed out.");
    } catch (err) {
      const { message, action } = humanizeError(err);
      const text = action ? `${message} ${action}` : message;
      fail(/current password|wrong tries/i.test(message) ? { current: text } : { next: text });
    } finally {
      setBusy(false);
    }
  };

  const type = show ? "text" : "password";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Account" description="Your sign-in details and your password." />

      <Card>
        <h2 className="text-base font-semibold text-[var(--ink)]">Signed in as</h2>
        <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          {[
            ["Name", user.name],
            ["Email", user.email],
            ["Role", ROLE_LABEL[user.role]],
            ...(user.company ? [["Company", user.company]] : []),
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-medium text-[var(--ink-muted)]">{label}</dt>
              <dd className="break-words text-[var(--ink)]">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-[var(--ink-muted)]">
          {user.role === "candidate"
            ? "Your name and contact details are on Profile & resume."
            : user.role === "recruiter"
              ? "Your company's admin changes your name and email."
              : "Your company's details are on Company profile."}
        </p>
      </Card>

      <Card>
        <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--ink)]">
          <LockIcon size={16} /> Change password
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-2)]">
          You stay signed in on this device. Every other device is signed out.
        </p>
        <form
          noValidate
          className="mt-4 flex max-w-md flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <TextField
            ref={currentRef}
            label="Current password"
            type={type}
            autoComplete="current-password"
            value={current}
            maxLength={200}
            error={errors.current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <div>
            <TextField
              ref={nextRef}
              label="New password"
              type={type}
              autoComplete="new-password"
              value={next}
              maxLength={200}
              error={errors.next}
              onChange={(e) => setNext(e.target.value)}
            />
            <ul className="mt-1 flex flex-wrap gap-3 text-xs" aria-label="Password rules">
              {rules.map((r) => (
                <li key={r.label} style={{ color: r.ok ? "var(--success)" : "var(--ink-muted)" }}>
                  {r.ok ? "✓" : "○"} {r.label}
                </li>
              ))}
            </ul>
          </div>
          <TextField
            ref={confirmRef}
            label="Confirm new password"
            type={type}
            autoComplete="new-password"
            value={confirm}
            maxLength={200}
            error={errors.confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          <label className="flex min-h-[2.25rem] cursor-pointer items-center gap-2 text-sm text-[var(--ink-2)]">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4" />
            Show passwords
          </label>
          <div>
            <Button type="submit" loading={busy}>
              Change password
            </Button>
          </div>
        </form>
        <p className="mt-4 text-xs text-[var(--ink-muted)]">
          Forgot your current password? Sign out and use “Forgot Password?” on the login page.
        </p>
      </Card>
    </div>
  );
}
