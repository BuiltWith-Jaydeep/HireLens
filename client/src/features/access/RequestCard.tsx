// One access request as its reviewer sees it — shared by the company admin
// (recruiters asking to join) and the HireLens super-admin (new companies and
// company-detail changes). Flags are evidence for a human, never a decision
// (lib/company/matching.ts).

import { useState } from "react";
import { Avatar, Badge, Button, Card, ConfirmModal, humanizeError } from "../../components/ui";
import {
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  GlobeIcon,
  InfoIcon,
  LinkIcon,
  MailIcon,
  PhoneIcon,
  WarningIcon,
  XIcon,
} from "../../components/ui/icons";
import { toast } from "../../stores/uiStore";
import { firePulse } from "../../lib/pulse";
import { formatDateTime, timeAgo } from "../../lib/utils/format";
import { ACCESS_KIND_LABEL, COMPANY_SIZE_LABEL, MATCHED_BY_LABEL, type AccessRequestView, type CompanySize } from "@shared/types";
import { RejectRequestModal } from "./RejectRequestModal";

interface RequestCardProps {
  request: AccessRequestView;
  onApprove: (id: string) => Promise<unknown>;
  onReject: (id: string, reason: string) => Promise<unknown>;
  busy?: boolean;
}

export function RequestCard({ request: r, onApprove, onReject, busy }: RequestCardProps) {
  const [confirming, setConfirming] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const warnings = r.flags.filter((f) => f.severity === "warning");
  const infos = r.flags.filter((f) => f.severity === "info");

  const approve = async () => {
    try {
      await onApprove(r.id);
      // The server confirmed: one green ring on the card (if the list has not already dropped it).
      firePulse(`request:${r.id}`, 0, "var(--success)");
      toast.success(
        "Approved",
        r.kind === "recruiter-join"
          ? `${r.applicant.name} can now log in as a recruiter.`
          : r.kind === "company-registration"
            ? `${r.companyName} is live and ${r.applicant.name} can log in as its admin.`
            : `${r.companyName}'s new details are live.`
      );
      setConfirming(false);
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  const approveTitle =
    r.kind === "recruiter-join"
      ? `Approve ${r.applicant.name}?`
      : r.kind === "company-registration"
        ? `Approve ${r.companyName}?`
        : `Approve ${r.companyName}'s change?`;

  return (
    <Card className="flex flex-col gap-4" aria-label={`Request from ${r.applicant.name}`} data-pulse-id={`request:${r.id}`}>
      <div className="flex flex-wrap items-start gap-3">
        <Avatar name={r.kind === "recruiter-join" ? r.applicant.name : r.companyName} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[var(--ink)]">
            {r.kind === "recruiter-join" ? r.applicant.name : r.companyName}
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            {r.kind === "recruiter-join"
              ? [r.applicant.designation, `wants to join ${r.companyName}`].filter(Boolean).join(" · ")
              : `${ACCESS_KIND_LABEL[r.kind]} · by ${r.applicant.name}${r.applicant.designation ? ` (${r.applicant.designation})` : ""}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {r.matchedBy && (
            <Badge size="sm" color={r.matchedBy === "website" ? "var(--success)" : "var(--warning)"}>
              {MATCHED_BY_LABEL[r.matchedBy]}
            </Badge>
          )}
          {warnings.length > 0 ? (
            <Badge size="sm" color="var(--warning)">
              {warnings.length} warning{warnings.length === 1 ? "" : "s"}
            </Badge>
          ) : (
            <Badge size="sm" color="var(--success)">
              No warnings
            </Badge>
          )}
        </div>
      </div>

      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <Detail icon={<MailIcon size={16} />} label="Email">
          {r.applicant.email}{" "}
          {r.applicant.emailVerified && (
            <span className="inline-flex items-center gap-1 text-xs text-[var(--success)]">
              <CheckCircleIcon size={12} /> verified
            </span>
          )}
        </Detail>
        {r.applicant.phone && (
          <Detail icon={<PhoneIcon size={16} />} label="Mobile">
            {r.applicant.phone}
          </Detail>
        )}
        {r.kind !== "company-change" && r.submitted && (
          <>
            <Detail icon={<GlobeIcon size={16} />} label={r.kind === "recruiter-join" ? "Website they typed" : "Website"}>
              <ExternalLink href={r.submitted.website} />
            </Detail>
            <Detail icon={<LinkIcon size={16} />} label="LinkedIn">
              <ExternalLink href={r.kind === "recruiter-join" ? (r.applicant.linkedIn ?? r.submitted.linkedInUrl) : r.submitted.linkedInUrl} />
            </Detail>
          </>
        )}
        {r.kind === "recruiter-join" && r.submitted && (
          <Detail label="Company they typed">
            {r.submitted.name}
            {r.submitted.hqCity ? ` · ${r.submitted.hqCity}` : ""}
            {r.submitted.size ? ` · ${COMPANY_SIZE_LABEL[r.submitted.size as CompanySize] ?? r.submitted.size}` : ""}
          </Detail>
        )}
        <Detail icon={<ClockIcon size={16} />} label="Sent">
          {timeAgo(r.verifiedAt ?? r.createdAt)} · expires {formatDateTime(r.expiresAt)}
        </Detail>
      </dl>

      {r.kind === "company-registration" && r.company && (
        <div className="glass-subtle flex flex-col gap-2 r-md p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">Company profile</p>
          <p className="text-[var(--ink)]">
            {r.company.industryName} · {COMPANY_SIZE_LABEL[r.company.size as CompanySize] ?? r.company.size} · {r.company.hqCity}
            {r.company.foundedYear ? ` · founded ${r.company.foundedYear}` : ""}
          </p>
          <p className="text-[var(--ink-2)]">{r.company.about}</p>
        </div>
      )}

      {r.kind === "company-change" && r.changes && (
        <div className="glass-subtle flex flex-col gap-2 r-md p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">Requested change</p>
          {Object.entries(r.changes).map(([field, change]) => (
            <p key={field} className="text-[var(--ink)]">
              <span className="text-[var(--ink-muted)]">{field === "linkedInUrl" ? "LinkedIn" : field === "name" ? "Name" : "Website"}:</span>{" "}
              <del className="text-[var(--ink-muted)]">{change.from}</del> → <strong>{change.to}</strong>
            </p>
          ))}
        </div>
      )}

      {r.flags.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Things to check">
          {[...warnings, ...infos].map((f, i) => (
            <li
              key={`${f.code}-${i}`}
              className="flex items-start gap-2 r-sm px-3 py-2 text-sm"
              style={{ background: f.severity === "warning" ? "color-mix(in srgb, var(--warning) 12%, transparent)" : "color-mix(in srgb, var(--info) 10%, transparent)" }}
            >
              <span className="mt-nudge shrink-0" style={{ color: f.severity === "warning" ? "var(--warning)" : "var(--info)" }}>
                {f.severity === "warning" ? <WarningIcon size={16} /> : <InfoIcon size={16} />}
              </span>
              <span className="text-[var(--ink)]">{f.message}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" leftIcon={<XIcon size={16} />} onClick={() => setRejecting(true)} disabled={busy}>
          Reject
        </Button>
        <Button variant="success" leftIcon={<CheckIcon size={16} />} onClick={() => setConfirming(true)} disabled={busy}>
          Approve
        </Button>
      </div>

      <ConfirmModal
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={approve}
        loading={busy}
        title={approveTitle}
        description={
          r.kind === "recruiter-join"
            ? `${r.applicant.name} (${r.applicant.email}) will be able to log in, post jobs for your company and see applicants on their own jobs.${warnings.length ? " Check the warnings above first — if you don't know this person, reject the request." : ""}`
            : r.kind === "company-registration"
              ? `${r.companyName} goes live and ${r.applicant.name} becomes its admin.${warnings.length ? " Check the warnings above first." : ""}`
              : "The new details replace the current ones at once."
        }
        confirmLabel="Approve"
        confirmVariant="success"
      />
      {rejecting && (
        <RejectRequestModal
          name={r.kind === "recruiter-join" ? r.applicant.name : r.companyName}
          description={
            r.kind === "company-change"
              ? "They'll get an email with your reason and can ask again after the cooldown."
              : undefined
          }
          onClose={() => setRejecting(false)}
          onReject={async (reason) => {
            await onReject(r.id, reason);
            firePulse(`request:${r.id}`);
            toast.success("Rejected", `${r.applicant.email} was emailed your reason.`);
            setRejecting(false);
          }}
        />
      )}
    </Card>
  );
}

function Detail({ icon, label, children }: { icon?: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
        {icon}
        {label}
      </dt>
      <dd className="truncate text-[var(--ink)]">{children}</dd>
    </div>
  );
}

function ExternalLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="truncate text-[var(--role)] hover:underline">
      {href.replace(/^https?:\/\/(www\.)?/, "")}
    </a>
  );
}
