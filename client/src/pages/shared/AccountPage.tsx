// Account — /app/account, /recruiter/account, /admin/account (phases.md B17).
// Who you are signed in as, their own details (a candidate's name; an admin's
// name, mobile and designation — BUG batch 2026-10-18) and their own password. The super-admin has no page: it has no password (the
// hidden gate's passphrase lives in the server's environment).

import { useMemo, useRef, useState } from "react";
import { Button, Card, PageHeader, SelectField, TextField, humanizeError } from "../../components/ui";
import { LockIcon } from "../../components/ui/icons";
import { SoundCard } from "../../components/shared/SoundCard";
import { changePassword, passwordProblem, updateMyDetails, updateMyName } from "../../lib/api";
import { formatPhone } from "../../lib/utils/format";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import { ADMIN_DESIGNATIONS, type Role, type User } from "@shared/types";
import { adminDetailsSchema, candidateNameSchema } from "@shared/validation/formSchemas";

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
      <PageHeader title="Account & password" />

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
            ? "Change your name below. Your mobile and other details are on Profile & resume."
            : user.role === "recruiter"
              ? "Your company's admin changes your name and email."
              : "Change your own details below. Your company's details are on Company profile."}
        </p>
      </Card>

      {(user.role === "candidate" || user.role === "admin") && <MyDetailsCard user={user} />}

      <SoundCard />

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
            <input
              type="checkbox"
              checked={show}
              onChange={(e) => setShow(e.target.checked)}
              className="h-4 w-4 cursor-pointer rounded"
              style={{ accentColor: "var(--role)" }}
            />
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

type DetailErrors = Partial<Record<"firstName" | "surname" | "name" | "phone" | "designation", string>>;

/** The signed-in person's own details. Errors show on save and re-check as they type (BUG-001 rule). */
function MyDetailsCard({ user }: { user: User }) {
  const signIn = useSessionStore((s) => s.signIn);
  const candidate = user.role === "candidate";
  // Older candidate accounts have only the joined name: split it at the last space.
  const parts = user.name.trim().split(/\s+/);
  const [form, setForm] = useState({
    firstName: user.firstName ?? (parts.length > 1 ? parts.slice(0, -1).join(" ") : user.name),
    surname: user.surname ?? (parts.length > 1 ? parts[parts.length - 1]! : ""),
    name: user.name,
    phone: user.phone ? formatPhone(user.phone) : "",
    designation: user.designation ?? "",
  });
  const [errors, setErrors] = useState<DetailErrors>({});
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const check = (values: typeof form): DetailErrors => {
    const parsed = candidate
      ? candidateNameSchema.safeParse({ firstName: values.firstName, surname: values.surname })
      : adminDetailsSchema.safeParse({ name: values.name, phone: values.phone, designation: values.designation });
    if (parsed.success) return {};
    const found: DetailErrors = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof DetailErrors;
      found[key] ??= issue.message;
    }
    return found;
  };

  const set = (key: keyof typeof form, value: string) => {
    const next = { ...form, [key]: value };
    setForm(next);
    if (tried) setErrors(check(next));
  };

  const save = async () => {
    if (busy) return;
    setTried(true);
    const found = check(form);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) return document.getElementById(`me-${first}`)?.focus();
    setBusy(true);
    try {
      const updated = candidate
        ? await updateMyName({ firstName: form.firstName.trim(), surname: form.surname.trim() })
        : await updateMyDetails({ name: form.name.trim(), phone: form.phone, designation: form.designation });
      signIn(updated);
      toast.success("Details saved", updated.name !== user.name ? "Your name is updated. Older notices keep the name they were written with." : undefined);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-base font-semibold text-[var(--ink)]">Your details</h2>
      <form
        noValidate
        className="mt-4 grid max-w-2xl gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {candidate ? (
          <>
            <TextField id="me-firstName" label="First name" autoComplete="given-name" value={form.firstName} maxLength={80} error={errors.firstName} onChange={(e) => set("firstName", e.target.value)} />
            <TextField id="me-surname" label="Surname" autoComplete="family-name" value={form.surname} maxLength={80} error={errors.surname} onChange={(e) => set("surname", e.target.value)} />
          </>
        ) : (
          <>
            <TextField id="me-name" label="Full name" autoComplete="name" value={form.name} maxLength={80} error={errors.name} onChange={(e) => set("name", e.target.value)} />
            <TextField id="me-phone" label="Mobile number" type="tel" autoComplete="tel" value={form.phone} maxLength={20} error={errors.phone} onChange={(e) => set("phone", e.target.value)} />
            <SelectField
              id="me-designation"
              label="Designation"
              value={form.designation}
              error={errors.designation}
              options={[{ value: "", label: "Choose…" }, ...ADMIN_DESIGNATIONS.map((d) => ({ value: d, label: d }))]}
              onChange={(e) => set("designation", e.target.value)}
            />
          </>
        )}
        <div className="sm:col-span-2">
          <Button type="submit" loading={busy}>
            Save details
          </Button>
        </div>
      </form>
    </Card>
  );
}
