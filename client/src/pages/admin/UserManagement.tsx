// User Management — 🛡️ Admin (pages-and-dataflow.md §15, Scenario E).
//
// ACCESS-CONTROL CRITICAL: this is the ONE place a Recruiter account is
// created. Candidates self-register; the Admin is seeded in the database.
// There is deliberately no "create admin" affordance here.
//
// NOTE ON THE EXISTING BUILD: this project also ships a public
// /signup/recruiter wizard that predates this page. The documentation treats
// admin-created recruiters as the canonical path, which is what this screen
// implements.

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useCreateRecruiter, useUsers } from "../../hooks/useUsers";
import { toast } from "../../stores/uiStore";
import {
  Avatar,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Modal,
  NoResultsState,
  PageHeader,
  SkeletonRows,
  StateWrapper,
  TextField,
  humanizeError,
  type Column,
} from "../../components/ui";
import { SearchIcon, UserPlusIcon, UsersIcon } from "../../components/ui/icons";
import {
  createRecruiterSchema,
  type CreateRecruiterValues,
} from "../../lib/validation/formSchemas";
import { formatDate } from "../../lib/utils/format";
import { ROLE_LABEL, type Role, type User } from "../../types";

const ROLE_COLOR: Record<Role, string> = {
  candidate: "var(--role-candidate)",
  recruiter: "var(--role-recruiter)",
  admin: "var(--role-admin)",
};

const STATUS_COLOR: Record<User["status"], string> = {
  active: "var(--success)",
  invited: "var(--warning)",
  disabled: "var(--ink-muted)",
};

export default function UserManagement() {
  const users = useUsers();
  const createRecruiter = useCreateRecruiter();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "all">("all");
  const [createOpen, setCreateOpen] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isValid },
  } = useForm<CreateRecruiterValues>({
    resolver: zodResolver(createRecruiterSchema),
    mode: "onChange",
    defaultValues: { name: "", email: "" },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users.data ?? [])
      .filter((u) => (roleFilter === "all" ? true : u.role === roleFilter))
      .filter((u) =>
        q ? `${u.name} ${u.email}`.toLowerCase().includes(q) : true
      );
  }, [users.data, search, roleFilter]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      const created = await createRecruiter.mutateAsync(values);
      toast.success(
        "Recruiter account created",
        `${created.name} has been invited and can now log in as a recruiter.`
      );
      reset();
      setCreateOpen(false);
    } catch (err) {
      const { message, action } = humanizeError(err);
      // A duplicate email belongs next to the field, not in a toast (Rule 6).
      if (message.toLowerCase().includes("email")) {
        setError("email", { message });
      } else {
        toast.error(message, action);
      }
    }
  });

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
        <Badge color={STATUS_COLOR[u.status]} size="sm">
          {u.status.charAt(0).toUpperCase() + u.status.slice(1)}
        </Badge>
      ),
    },
    {
      key: "created",
      header: "Joined",
      align: "right",
      cell: (u) => (
        <span className="whitespace-nowrap text-[var(--ink-2)]">
          {formatDate(u.createdAt)}
        </span>
      ),
    },
  ];

  const hasFilter = search.trim() !== "" || roleFilter !== "all";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="User management"
        description="Everyone with access to HireLens. Recruiter accounts are created here."
        action={
          <Button
            onClick={() => setCreateOpen(true)}
            leftIcon={<UserPlusIcon size={16} />}
          >
            Create recruiter
          </Button>
        }
      />

      {/* Explains the access model so the rule is visible in the UI itself. */}
      <Card
        variant="subtle"
        className="flex items-start gap-3 text-sm text-[var(--ink-2)]"
      >
        <span
          className="mt-0.5 shrink-0"
          style={{ color: "var(--role)" }}
          aria-hidden
        >
          <UsersIcon size={18} />
        </span>
        <p>
          Candidates create their own accounts by signing up. Recruiter accounts
          can only be created here by an admin, and admin accounts are
          provisioned directly during setup.
        </p>
      </Card>

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon
            size={17}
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
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as Role | "all")}
          aria-label="Filter by role"
          className="hl-select sm:w-44"
        >
          <option value="all">All roles</option>
          <option value="candidate">Candidates</option>
          <option value="recruiter">Recruiters</option>
          <option value="admin">Admins</option>
        </select>
      </Card>

      <StateWrapper
        isLoading={users.isLoading}
        isError={users.isError}
        error={users.error}
        data={filtered}
        onRetry={() => users.refetch()}
        loading={<SkeletonRows count={6} />}
        empty={
          hasFilter ? (
            <NoResultsState
              query={search || roleFilter}
              onClear={() => {
                setSearch("");
                setRoleFilter("all");
              }}
            />
          ) : (
            <EmptyState
              icon={<UsersIcon size={24} />}
              title="No users yet"
              description="Create your first recruiter account to start building your hiring team."
              action={{
                label: "Create recruiter",
                onClick: () => setCreateOpen(true),
              }}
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
                  <p className="truncate text-xs font-normal text-[var(--ink-muted)]">
                    {u.email}
                  </p>
                </div>
              </div>
            )}
          />
        )}
      </StateWrapper>

      {/* ---- Create Recruiter modal ---- */}
      <Modal
        open={createOpen}
        onClose={() => {
          reset();
          setCreateOpen(false);
        }}
        title="Create a recruiter account"
        description="They'll be able to post jobs and manage their own pipeline."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                reset();
                setCreateOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={onSubmit}
              disabled={!isValid}
              loading={createRecruiter.isPending}
            >
              Create account
            </Button>
          </>
        }
      >
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <TextField
            label="Full name"
            required
            placeholder="e.g. Rajesh Nair"
            error={errors.name?.message}
            {...register("name")}
          />
          <TextField
            label="Work email"
            required
            type="email"
            placeholder="name@company.com"
            error={errors.email?.message}
            hint="They'll receive an invite to set their password."
            {...register("email")}
          />
          <p className="text-xs text-[var(--ink-muted)]">
            The role is set to <strong>Recruiter</strong> automatically — roles
            are never chosen from a dropdown.
          </p>
        </form>
      </Modal>
    </div>
  );
}
