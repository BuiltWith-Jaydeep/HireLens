// Super-admin profile — 👑 (/super/profile). Read-only: who is signed in. The
// super-admin has no password to change here, and every other setting has its
// own page.

import { Link } from "react-router-dom";
import { Avatar, Card, PageHeader } from "../../components/ui";
import { ArrowRightIcon } from "../../components/ui/icons";
import { formatDate } from "../../lib/utils/format";
import { useSessionStore } from "../../stores/sessionStore";
import { ROLE_LABEL } from "@shared/types";

export default function SuperProfile() {
  const user = useSessionStore((s) => s.user);
  if (!user) return null;
  const rows: { label: string; value: string }[] = [
    { label: "Name", value: user.name },
    { label: "Email", value: user.email },
    { label: "Role", value: ROLE_LABEL[user.role] },
    { label: "Email verified", value: user.emailVerifiedAt ? formatDate(user.emailVerifiedAt) : "—" },
    { label: "Account created", value: user.createdAt ? formatDate(user.createdAt) : "—" },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Your profile" description="Who is signed in to the HireLens platform." />
      <Card className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <Avatar name={user.name} size="lg" />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold text-[var(--ink)]">{user.name}</p>
            <p className="truncate text-sm text-[var(--ink-2)]">{ROLE_LABEL[user.role]}</p>
          </div>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.label} className="glass-subtle rounded-xl px-4 py-3">
              <dt className="text-xs font-medium text-[var(--ink-muted)]">{r.label}</dt>
              <dd className="mt-0.5 break-words text-sm font-medium text-[var(--ink)]">{r.value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-[var(--ink-2)]">
          There is no password to change on this account. Everything you did is listed in the{" "}
          <Link to="/super/audit" className="inline-flex items-center gap-1 font-medium text-[var(--role)] no-underline hover:underline">
            Audit log <ArrowRightIcon size={14} aria-hidden />
          </Link>
          .
        </p>
      </Card>
    </div>
  );
}
