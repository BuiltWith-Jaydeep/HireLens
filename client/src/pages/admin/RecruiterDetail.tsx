// Admin · Recruiter detail — 🛡️ (UML 3.2.6).
//
// Everything the admin can do to one recruiter account: edit details, reset
// the password (a new temporary one, shown once), disable / enable, and
// delete (reassigning their active jobs first). None of these notify anyone
// except the recruiter who receives reassigned jobs. Their jobs are listed
// with capacity so the admin sees the whole picture.

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAllJobs } from "../../hooks/useJobs";
import {
  useRecruiter,
  useRecruiters,
  useResetRecruiterPassword,
  useSetUserStatus,
} from "../../hooks/useUsers";
import { useUndoable } from "../../hooks/useUndoable";
import { toast } from "../../stores/uiStore";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CapacityMeter,
  ConfirmModal,
  EmptyState,
  JobStatusBadge,
  Section,
  Skeleton,
  SkeletonRows,
  StateWrapper,
  humanizeError,
} from "../../components/ui";
import {
  ArrowLeftIcon,
  BanIcon,
  BriefcaseIcon,
  BuildingIcon,
  KeyIcon,
  MailIcon,
  PencilIcon,
  PhoneIcon,
  TrashIcon,
  UserCheckIcon,
  UsersIcon,
} from "../../components/ui/icons";
import { RecruiterFormModal } from "../../features/admin/RecruiterFormModal";
import { TempPasswordModal } from "../../features/admin/TempPasswordModal";
import { DeleteRecruiterModal } from "../../features/admin/DeleteRecruiterModal";
import { ReassignJobsField } from "../../features/admin/ReassignJobsField";
import { formatDate, formatPhone, timeAgo } from "../../lib/utils/format";
import type { RecruiterSummary } from "../../lib/api";
import { USER_STATUS_COLOR, USER_STATUS_LABEL, type UserStatus } from "@shared/types";

type Dialog = "edit" | "reset" | "status" | "delete" | null;

export default function RecruiterDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const recruiter = useRecruiter(id);

  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/admin/recruiters"
        className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--ink-2)] no-underline transition-colors hover:text-[var(--ink)]"
      >
        <ArrowLeftIcon size={16} aria-hidden />
        All recruiters
      </Link>

      <StateWrapper
        isLoading={recruiter.isLoading}
        isError={recruiter.isError}
        error={recruiter.error}
        data={recruiter.data}
        isEmpty={() => false}
        onRetry={() => recruiter.refetch()}
        loading={
          <Card className="flex flex-col gap-4">
            <Skeleton className="h-12 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </Card>
        }
        empty={
          <EmptyState
            icon={<UsersIcon size={24} />}
            title="Recruiter not found"
            action={{ label: "Back to recruiters", onClick: () => navigate("/admin/recruiters") }}
          />
        }
      >
        {(r) => <Detail r={r} />}
      </StateWrapper>
    </div>
  );
}

function Detail({ r }: { r: RecruiterSummary }) {
  const navigate = useNavigate();
  const jobs = useAllJobs({ ownerId: r.id });
  const all = useRecruiters();
  const reset = useResetRecruiterPassword();
  const setStatus = useSetUserStatus();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [target, setTarget] = useState("");
  const [password, setPassword] = useState<string | null>(null);

  // Disable / enable is shown at once and saved after a 5 s Undo window.
  const undo = useUndoable<UserStatus>();
  const shownStatus = undo.valueOf(r.id) ?? r.status;
  const disabled = shownStatus === "disabled";
  // Disabling needs a new owner for every job that isn't closed — published,
  // closing AND drafts — so nothing is left with someone who can't log in.
  const activeJobs = r.jobCounts.published + r.jobCounts.closing + r.jobCounts.draft;
  const needsReassign = !disabled && activeJobs > 0;

  const onReset = async () => {
    try {
      const res = await reset.mutateAsync(r.id);
      setDialog(null);
      setPassword(res.temporaryPassword);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  const onToggleStatus = () => {
    const next: UserStatus = disabled ? "active" : "disabled";
    const reassignToId = needsReassign ? target : undefined;
    const receiver = all.data?.find((x) => x.id === target);
    setDialog(null);
    setTarget("");
    undo.schedule(r.id, {
      value: next,
      title: disabled ? "Recruiter enabled" : "Recruiter disabled",
      description: disabled
        ? `${r.name} can log in again — saved in 5 seconds.`
        : reassignToId && receiver
          ? `${r.name} can't log in, and their ${activeJobs} job${activeJobs === 1 ? "" : "s"} move to ${receiver.name} — saved in 5 seconds.`
          : `${r.name} can't log in — saved in 5 seconds.`,
      commit: () => setStatus.mutateAsync({ id: r.id, status: next, reassignToId }),
    });
  };

  return (
    <>
      <Card className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={r.name} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">{r.name}</h1>
              <Badge color={USER_STATUS_COLOR[shownStatus]}>{USER_STATUS_LABEL[shownStatus]}</Badge>
            </div>
            <p className="mt-1 text-sm text-[var(--ink-2)]">
              {[r.designation, r.company].filter(Boolean).join(" · ") || "Company profile not set yet"}
            </p>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">Recruiter since {formatDate(r.createdAt)}</p>
          </div>
        </div>

        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <Info icon={<MailIcon size={15} />} label="Email" value={r.email} />
          <Info icon={<PhoneIcon size={15} />} label="Mobile" value={r.phone ? formatPhone(r.phone) : "Not provided"} />
          <Info icon={<BuildingIcon size={15} />} label="Company" value={r.company ?? "Not provided"} />
        </dl>

        {r.status === "invited" && (
          <p className="glass-subtle p-3 text-xs text-[var(--ink-2)]">
            <strong>Invited:</strong> they haven't logged in with their temporary password yet.
          </p>
        )}

        <div className="flex flex-wrap gap-2 border-t border-[var(--glass-border-soft)] pt-4">
          <Button variant="secondary" leftIcon={<PencilIcon size={15} />} onClick={() => setDialog("edit")}>
            Edit details
          </Button>
          <Button variant="secondary" leftIcon={<KeyIcon size={15} />} onClick={() => setDialog("reset")}>
            Reset password
          </Button>
          <Button
            variant="secondary"
            leftIcon={disabled ? <UserCheckIcon size={15} /> : <BanIcon size={15} />}
            onClick={() => setDialog("status")}
          >
            {disabled ? "Enable account" : "Disable account"}
          </Button>
          <Button variant="ghost" leftIcon={<TrashIcon size={15} />} onClick={() => setDialog("delete")}>
            Delete
          </Button>
        </div>
      </Card>

      <Section
        title="Their jobs"
        description={`${r.jobCounts.published} published · ${r.jobCounts.closing} awaiting close · ${r.jobCounts.draft} draft · ${r.jobCounts.closed} closed`}
      >
        <StateWrapper
          isLoading={jobs.isLoading}
          isError={jobs.isError}
          error={jobs.error}
          data={jobs.data}
          onRetry={() => jobs.refetch()}
          loading={<SkeletonRows count={3} />}
          empty={
            <EmptyState
              icon={<BriefcaseIcon size={24} />}
              title="No jobs yet"
              description={`Jobs ${r.name.split(" ")[0]} posts will show up here.`}
            />
          }
        >
          {(rows) => (
            <div className="flex flex-col gap-3">
              {rows.map((j) => (
                <Link
                  key={j.id}
                  to={`/admin/jobs/${j.id}`}
                  className="glass glass-hover flex flex-wrap items-center gap-4 p-4 no-underline"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">{j.title}</p>
                    <p className="truncate text-xs text-[var(--ink-muted)]">
                      {j.applicants} applicant{j.applicants === 1 ? "" : "s"} · {j.pipeline.length} stages · posted{" "}
                      {timeAgo(j.createdAt)}
                    </p>
                  </div>
                  <CapacityMeter confirmed={j.capacity.confirmed} vacancies={j.capacity.vacancies} compact className="w-40" />
                  <JobStatusBadge status={j.status} size="sm" />
                </Link>
              ))}
            </div>
          )}
        </StateWrapper>
      </Section>

      {dialog === "edit" && <RecruiterFormModal recruiter={r} onClose={() => setDialog(null)} />}

      <ConfirmModal
        open={dialog === "reset"}
        onClose={() => setDialog(null)}
        onConfirm={onReset}
        title={`Reset ${r.name}'s password?`}
        description="Their current password stops working. You'll see a new temporary password once, to share with them."
        confirmLabel="Reset password"
        loading={reset.isPending}
      />

      <ConfirmModal
        open={dialog === "status"}
        onClose={() => {
          setDialog(null);
          setTarget("");
        }}
        onConfirm={onToggleStatus}
        title={disabled ? `Enable ${r.name}?` : `Disable ${r.name}?`}
        description={
          disabled
            ? "They'll be able to log in and manage their jobs again."
            : needsReassign
              ? `They won't be able to log in. They own ${activeJobs} open or draft job${activeJobs === 1 ? "" : "s"}, which must first move to another active recruiter of your company so nothing is left without an owner.`
              : "They won't be able to log in until you enable the account again."
        }
        confirmLabel={disabled ? "Enable account" : needsReassign ? "Reassign & disable" : "Disable account"}
        destructive={!disabled}
        confirmDisabled={needsReassign && !target}
      >
        {needsReassign && (
          <ReassignJobsField
            recruiter={r}
            others={all.data ?? []}
            value={target}
            onChange={setTarget}
            what="open and draft jobs"
          />
        )}
      </ConfirmModal>

      {dialog === "delete" && (
        <DeleteRecruiterModal
          recruiter={r}
          others={all.data ?? []}
          onClose={() => setDialog(null)}
          onDeleted={() => navigate("/admin/recruiters")}
        />
      )}

      {password && (
        <TempPasswordModal
          title="New temporary password"
          name={r.name}
          email={r.email}
          password={password}
          onClose={() => setPassword(null)}
        />
      )}
    </>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="glass-subtle flex min-w-0 items-start gap-2.5 rounded-xl p-3">
      <span className="mt-0.5 shrink-0" style={{ color: "var(--role)" }} aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-[var(--ink-muted)]">{label}</dt>
        <dd className="truncate text-[var(--ink)]">{value}</dd>
      </div>
    </div>
  );
}
