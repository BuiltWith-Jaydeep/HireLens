// Admin · Recruiters — 🛡️ (UML 3.2.6 Manage Recruiter Accounts).
//
// Two tabs:
//   Team             the company's recruiters: status, job load, capacity
//                    alerts. "Create recruiter" adds one directly (temporary
//                    password); edit, reset password, disable/enable and
//                    delete live on each recruiter's detail page.
//   Access requests  recruiters who signed up and asked to join THIS company
//                    (email already verified). Approve, or reject with a
//                    reason; the flags help spot someone posing as a colleague.

import { Select } from "../../components/ui/Select";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useRecruiters } from "../../hooks/useUsers";
import { useApproveRecruiterRequest, useRecruiterRequests, useRejectRecruiterRequest } from "../../hooks/usePlatform";
import { RequestCard } from "../../features/access/RequestCard";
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
import { InboxIcon, SearchIcon, UserPlusIcon, UsersIcon } from "../../components/ui/icons";
import { cn } from "../../lib/utils";
import { RecruiterFormModal } from "../../features/admin/RecruiterFormModal";
import { TempPasswordModal } from "../../features/admin/TempPasswordModal";
import type { RecruiterSummary } from "../../lib/api";
import { USER_STATUS_COLOR, USER_STATUS_LABEL, type User, type UserStatus } from "@shared/types";

export default function Recruiters() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "requests" ? "requests" : "team";
  const requests = useRecruiterRequests();
  // Ctrl+K's "Add recruiter" lands here with ?new=1 (B13a): the dialog opens once.
  const [creating, setCreating] = useState(() => params.get("new") === "1");
  useEffect(() => {
    if (params.get("new") !== "1") return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("new");
        return next;
      },
      { replace: true }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [created, setCreated] = useState<{ user: User; password: string } | null>(null);
  const pending = requests.data?.length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Recruiters"
        description="Your hiring team, their job load, and who is asking to join."
        action={
          <Button onClick={() => setCreating(true)} leftIcon={<UserPlusIcon size={16} />}>
            Create recruiter
          </Button>
        }
      />

      <div role="tablist" aria-label="Recruiter views" className="flex gap-1 self-start r-md border border-[var(--glass-border-soft)] bg-wash-2 p-1">
        {(
          [
            ["team", "Team", <UsersIcon key="i" size={16} />],
            ["requests", `Access requests${pending ? ` (${pending})` : ""}`, <InboxIcon key="i" size={16} />],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setParams(id === "team" ? {} : { tab: id }, { replace: true })}
            className={cn(
              "hl-press inline-flex items-center gap-2 r-sm px-3 py-2 text-sm font-medium",
              tab === id ? "bg-[var(--role)] text-ink-invert elev-1" : "text-[var(--ink-2)] hover:bg-wash-4"
            )}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      {tab === "team" ? <TeamTab onCreate={() => setCreating(true)} /> : <RequestsTab />}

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

function RequestsTab() {
  const requests = useRecruiterRequests();
  const approve = useApproveRecruiterRequest();
  const reject = useRejectRecruiterRequest();
  return (
    <StateWrapper
      isLoading={requests.isLoading}
      isError={requests.isError}
      error={requests.error}
      data={requests.data}
      onRetry={() => requests.refetch()}
      loading={<SkeletonGrid count={2} />}
      empty={
        <EmptyState
          icon={<InboxIcon size={24} />}
          title="No one is waiting"
          description="When a recruiter signs up for your company and verifies their email, their request appears here for you to approve or reject."
        />
      }
    >
      {(list) => (
        <div className="grid gap-4 xl:grid-cols-2">
          {list.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              busy={approve.isPending || reject.isPending}
              onApprove={(id) => approve.mutateAsync(id)}
              onReject={(id, reason) => reject.mutateAsync({ id, reason })}
            />
          ))}
        </div>
      )}
    </StateWrapper>
  );
}

function TeamTab({ onCreate }: { onCreate: () => void }) {
  const navigate = useNavigate();
  const recruiters = useRecruiters();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<UserStatus | "all">("all");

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
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon
            size={16}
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
        <Select
          value={status}
          onChange={(e) => setStatus(e.target.value as UserStatus | "all")}
          aria-label="Filter by status"
          className="hl-select sm:w-44"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="invited">Invited</option>
          <option value="disabled">Disabled</option>
        </Select>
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
              description="Create a recruiter account, or share the recruiter signup page with your team and approve their requests."
              action={{ label: "Create recruiter", onClick: onCreate }}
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
          {[
            r.jobCounts.closing > 0 ? `${r.jobCounts.closing} awaiting your close` : null,
            `${r.jobCounts.draft} draft`,
            `${r.jobCounts.closed} closed`,
          ]
            .filter(Boolean)
            .join(" · ")}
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
    <div className="glass-subtle flex flex-col-reverse r-md px-2 py-2">
      <dt className="text-micro text-[var(--ink-muted)]">{label}</dt>
      <dd className="text-lg font-bold tabular-nums" style={{ color: tone ?? "var(--ink)" }}>
        {value}
      </dd>
    </div>
  );
}
