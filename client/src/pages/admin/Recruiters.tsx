// Admin · Recruiters — 🛡️ (UML 3.2.6 Manage Recruiter Accounts).
//
// The hiring team at a glance: status, job load and capacity alerts per
// recruiter. Creating a recruiter happens here (the ONLY recruiter-creation
// path); edit, reset password, disable/enable and delete live on each
// recruiter's detail page.

import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useRecruiters } from "../../hooks/useUsers";
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  NoResultsState,
  PageHeader,
  SkeletonGrid,
  StateWrapper,
} from "../../components/ui";
import { SearchIcon, UserPlusIcon, UsersIcon } from "../../components/ui/icons";
import { RecruiterFormModal } from "../../features/admin/RecruiterFormModal";
import { TempPasswordModal } from "../../features/admin/TempPasswordModal";
import type { RecruiterSummary } from "../../lib/api";
import { USER_STATUS_COLOR, USER_STATUS_LABEL, type User, type UserStatus } from "../../types";

export default function Recruiters() {
  const navigate = useNavigate();
  const recruiters = useRecruiters();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<UserStatus | "all">("all");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ user: User; password: string } | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (recruiters.data ?? [])
      .filter((r) => (status === "all" ? true : r.status === status))
      .filter((r) =>
        needle ? `${r.name} ${r.email} ${r.company ?? ""}`.toLowerCase().includes(needle) : true
      );
  }, [recruiters.data, q, status]);

  const filtered = q.trim() !== "" || status !== "all";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Recruiters"
        description="Your hiring team — their accounts, job load and hiring progress."
        action={
          <Button onClick={() => setCreating(true)} leftIcon={<UserPlusIcon size={16} />}>
            Create recruiter
          </Button>
        }
      />

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon
            size={17}
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
          />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, email or company"
            aria-label="Search recruiters"
            className="hl-input pl-10"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as UserStatus | "all")}
          aria-label="Filter by status"
          className="hl-select sm:w-44"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="invited">Invited</option>
          <option value="disabled">Disabled</option>
        </select>
      </Card>

      <StateWrapper
        isLoading={recruiters.isLoading}
        isError={recruiters.isError}
        error={recruiters.error}
        data={rows}
        onRetry={() => recruiters.refetch()}
        loading={<SkeletonGrid count={6} />}
        empty={
          filtered ? (
            <NoResultsState
              query={q || USER_STATUS_LABEL[status as UserStatus]}
              onClear={() => {
                setQ("");
                setStatus("all");
              }}
            />
          ) : (
            <EmptyState
              icon={<UsersIcon size={24} />}
              title="No recruiters yet"
              description="Create your first recruiter account to start building your hiring team."
              action={{ label: "Create recruiter", onClick: () => setCreating(true) }}
            />
          )
        }
      >
        {(list) => (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((r) => (
              <RecruiterCard key={r.id} r={r} onOpen={() => navigate(`/admin/recruiters/${r.id}`)} />
            ))}
          </div>
        )}
      </StateWrapper>

      {creating && (
        <RecruiterFormModal
          onClose={() => setCreating(false)}
          onCreated={(user, password) => {
            setCreating(false);
            setCreated({ user, password });
          }}
        />
      )}
      {created && (
        <TempPasswordModal
          title="Recruiter account created"
          name={created.user.name}
          email={created.user.email}
          password={created.password}
          onClose={() => setCreated(null)}
        />
      )}
    </div>
  );
}

function RecruiterCard({ r, onOpen }: { r: RecruiterSummary; onOpen: () => void }) {
  const active = r.jobCounts.published + r.jobCounts.closing;
  return (
    <Card interactive className="flex cursor-pointer flex-col gap-4" onClick={onOpen}>
      <div className="flex items-start gap-3">
        <Avatar name={r.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-[var(--ink)]">{r.name}</p>
          <p className="truncate text-xs text-[var(--ink-muted)]">{r.email}</p>
          <p className="truncate text-xs text-[var(--ink-2)]">
            {[r.designation, r.company].filter(Boolean).join(" · ") || "Company profile not set"}
          </p>
        </div>
        <Badge color={USER_STATUS_COLOR[r.status]} size="sm">
          {USER_STATUS_LABEL[r.status]}
        </Badge>
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Active jobs" value={active} />
        <Stat label="Applicants" value={r.applicants} />
        <Stat label="At capacity" value={r.atCapacity} tone={r.atCapacity ? "var(--warning)" : undefined} />
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-[var(--ink-muted)]">
          {r.jobCounts.closing > 0
            ? `${r.jobCounts.closing} awaiting your close`
            : `${r.jobCounts.draft} draft · ${r.jobCounts.closed} closed`}
        </span>
        <Button
          size="sm"
          variant="secondary"
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
        >
          Manage
        </Button>
      </div>
    </Card>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="glass-subtle flex flex-col-reverse rounded-xl px-2 py-2">
      <dt className="text-[11px] text-[var(--ink-muted)]">{label}</dt>
      <dd className="text-lg font-bold tabular-nums" style={{ color: tone ?? "var(--ink)" }}>
        {value}
      </dd>
    </div>
  );
}
