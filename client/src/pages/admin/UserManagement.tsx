// User Management — 🛡️ Admin (pages-and-dataflow.md §15, Scenario E).
//
// The admin's COMPANY: its admin and recruiters, plus the candidates who
// applied to its jobs — nobody from any other company. Search, filter by
// role/status, disable or re-enable a recruiter (UML: Disable User / Enable
// User). Candidates' accounts belong to them, so they're read-only here;
// the admin's own account can't be disabled here either. Recruiter rows open
// the recruiter's management page. Pending recruiter signups are approved
// under Recruiters → Access requests.

import { Select } from "../../components/ui/Select";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useRecruiters, useSetUserStatus, useUsers } from "../../hooks/useUsers";
import { useUndoable } from "../../hooks/useUndoable";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmModal,
  DataTable,
  EmptyState,
  NoResultsState,
  PageHeader,
  SkeletonTable,
  StateWrapper,
  type Column,
} from "../../components/ui";
import { SearchIcon, UserPlusIcon, UsersIcon } from "../../components/ui/icons";
import { RecruiterFormModal } from "../../features/admin/RecruiterFormModal";
import { TempPasswordModal } from "../../features/admin/TempPasswordModal";
import { ReassignJobsField } from "../../features/admin/ReassignJobsField";
import { formatDate } from "../../lib/utils/format";
import {
  ROLE_LABEL,
  USER_STATUS_COLOR,
  USER_STATUS_LABEL,
  type Role,
  type User,
  type UserStatus,
} from "@shared/types";

const ROLE_COLOR: Record<Role, string> = {
  candidate: "var(--role-candidate)",
  recruiter: "var(--role-recruiter)",
  admin: "var(--role-admin)",
  superadmin: "var(--role-superadmin)",
};

export default function UserManagement() {
  const navigate = useNavigate();
  const users = useUsers();
  const setStatus = useSetUserStatus();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "all">("all");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "all">("all");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ user: User; password: string } | null>(null);
  const [toggling, setToggling] = useState<User | null>(null);
  const [target, setTarget] = useState("");
  const recruiters = useRecruiters();
  // Disabling a recruiter who owns active jobs needs a new owner for them.
  const togglingRecruiter =
    toggling?.role === "recruiter" ? recruiters.data?.find((r) => r.id === toggling.id) : undefined;
  const activeJobs = togglingRecruiter
    ? togglingRecruiter.jobCounts.published + togglingRecruiter.jobCounts.closing + togglingRecruiter.jobCounts.draft
    : 0;
  const needsReassign = toggling?.status !== "disabled" && activeJobs > 0;
  const closeToggle = () => {
    setToggling(null);
    setTarget("");
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users.data ?? [])
      .filter((u) => (roleFilter === "all" ? true : u.role === roleFilter))
      .filter((u) => (statusFilter === "all" ? true : u.status === statusFilter))
      .filter((u) => (q ? `${u.name} ${u.email}`.toLowerCase().includes(q) : true));
  }, [users.data, search, roleFilter, statusFilter]);

  // Disable / enable is shown at once and saved after a 5 s Undo window.
  const undo = useUndoable<UserStatus>();
  const onToggle = () => {
    if (!toggling) return;
    const person = toggling;
    const enable = person.status === "disabled";
    const next: UserStatus = enable ? "active" : "disabled";
    const reassignToId = needsReassign ? target : undefined;
    const receiver = recruiters.data?.find((r) => r.id === target);
    closeToggle();
    undo.schedule(person.id, {
      value: next,
      title: enable ? `${person.name} is enabled` : `${person.name} is disabled`,
      description: enable
        ? "They can log in again — saved in 5 seconds."
        : reassignToId && receiver
          ? `They can no longer log in, and their active jobs move to ${receiver.name} — saved in 5 seconds.`
          : "They can no longer log in — saved in 5 seconds.",
      commit: () => setStatus.mutateAsync({ id: person.id, status: next, reassignToId }),
    });
  };

  // What the screen shows while a change waits out its Undo window.
  const view = filtered.map((u) => ({ ...u, status: undo.valueOf(u.id) ?? u.status }));

  const columns: Column<User>[] = [
    {
      key: "user",
      header: "User",
      hideOnCard: true,
      cell: (u) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={u.name} size="sm" />
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--ink)]">{u.name}</p>
            <p className="truncate text-xs text-[var(--ink-muted)]">{u.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      cell: (u) => (
        <Badge color={ROLE_COLOR[u.role]} size="sm">
          {ROLE_LABEL[u.role]}
        </Badge>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (u) => (
        <Badge color={USER_STATUS_COLOR[u.status]} size="sm">
          {USER_STATUS_LABEL[u.status]}
        </Badge>
      ),
    },
    {
      key: "created",
      header: "Joined",
      cell: (u) => <span className="whitespace-nowrap text-[var(--ink-2)]">{formatDate(u.createdAt)}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (u) =>
        u.role === "admin" ? (
          <span className="text-xs text-[var(--ink-muted)]">Company admin</span>
        ) : u.role === "candidate" ? (
          <span className="text-xs text-[var(--ink-muted)]">Applied to your jobs</span>
        ) : u.status === "pending" ? (
          <Button size="sm" variant="secondary" onClick={() => navigate("/admin/recruiters?tab=requests")}>
            Review request
          </Button>
        ) : (
          <div className="flex flex-wrap justify-end gap-2" onClick={(e) => e.stopPropagation()}>
            {u.role === "recruiter" && (
              <Button size="sm" variant="secondary" onClick={() => navigate(`/admin/recruiters/${u.id}`)}>
                Manage
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setToggling(u)}>
              {u.status === "disabled" ? "Enable" : "Disable"}
            </Button>
          </div>
        ),
    },
  ];

  const hasFilter = search.trim() !== "" || roleFilter !== "all" || statusFilter !== "all";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="User management"
        description="Your company's team and the candidates who applied to your jobs."
        action={
          <Button onClick={() => setCreating(true)} leftIcon={<UserPlusIcon size={16} />}>
            Create recruiter
          </Button>
        }
      />

      {/* Explains the access model so the rule is visible in the UI itself. */}
      <Card variant="subtle" className="flex items-start gap-3 text-sm text-[var(--ink-2)]">
        <span className="mt-0.5 shrink-0" style={{ color: "var(--role)" }} aria-hidden>
          <UsersIcon size={20} />
        </span>
        <p>
          You see only your company. Recruiters join by signing up (you approve
          them under Recruiters → Access requests) or when you create their account.
          Candidates own their accounts, so you can't disable them — reject their
          application on the job's board instead. A disabled recruiter can't log in.
        </p>
      </Card>

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon
            size={16}
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or email"
            aria-label="Search users"
            className="hl-input pl-10"
          />
        </div>
        <Select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as Role | "all")}
          aria-label="Filter by role"
          className="hl-select sm:w-40"
        >
          <option value="all">All roles</option>
          <option value="candidate">Candidates</option>
          <option value="recruiter">Recruiters</option>
          <option value="admin">Company admin</option>
        </Select>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as UserStatus | "all")}
          aria-label="Filter by status"
          className="hl-select sm:w-40"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="invited">Invited</option>
          <option value="pending">Pending approval</option>
          <option value="disabled">Disabled</option>
        </Select>
      </Card>

      <StateWrapper
        isLoading={users.isLoading}
        isError={users.isError}
        error={users.error}
        data={view}
        onRetry={() => users.refetch()}
        loading={<SkeletonTable rows={6} />}
        empty={
          hasFilter ? (
            <NoResultsState
              query={search || "this filter"}
              onClear={() => {
                setSearch("");
                setRoleFilter("all");
                setStatusFilter("all");
              }}
            />
          ) : (
            <EmptyState
              icon={<UsersIcon size={24} />}
              title="No users yet"
              description="Create your first recruiter account to start building your hiring team."
              action={{ label: "Create recruiter", onClick: () => setCreating(true) }}
            />
          )
        }
      >
        {(rows) => (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(u) => u.id}
            caption="All HireLens users"
            cardTitle={(u) => (
              <div className="flex items-center gap-2.5">
                <Avatar name={u.name} size="sm" />
                <div className="min-w-0">
                  <p className="truncate">{u.name}</p>
                  <p className="truncate text-xs font-normal text-[var(--ink-muted)]">{u.email}</p>
                </div>
              </div>
            )}
          />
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

      <ConfirmModal
        open={Boolean(toggling)}
        onClose={closeToggle}
        onConfirm={onToggle}
        title={toggling?.status === "disabled" ? `Enable ${toggling?.name}?` : `Disable ${toggling?.name}?`}
        description={
          toggling?.status === "disabled"
            ? "They'll be able to log in again."
            : needsReassign
              ? `They won't be able to log in. They own ${activeJobs} open or draft job${activeJobs === 1 ? "" : "s"}, which must first move to another active recruiter of your company so nothing is left without an owner.`
              : "They won't be able to log in until you enable the account again."
        }
        confirmLabel={toggling?.status === "disabled" ? "Enable" : needsReassign ? "Reassign & disable" : "Disable"}
        destructive={toggling?.status !== "disabled"}
        // A recruiter's job counts must be known before we can say whether
        // their jobs need a new owner.
        confirmDisabled={
          (toggling?.role === "recruiter" && toggling.status !== "disabled" && !togglingRecruiter) ||
          (needsReassign && !target)
        }
      >
        {needsReassign && togglingRecruiter && (
          <ReassignJobsField
            recruiter={togglingRecruiter}
            others={recruiters.data ?? []}
            value={target}
            onChange={setTarget}
            what="open and draft jobs"
          />
        )}
      </ConfirmModal>
    </div>
  );
}
