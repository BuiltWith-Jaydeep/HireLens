// Job card used on the public listings grid and the candidate's browse view.

import { Link } from "react-router-dom";
import type { PublicJob } from "@shared/types";
import { JOB_TYPE_LABEL } from "@shared/types";
import { formatSalaryRange, timeAgo } from "../../lib/utils/format";
import { Badge } from "../ui";
import { BuildingIcon, MapPinIcon } from "../ui/icons";
import { usePrefetcher } from "../../lib/prefetch";

export function JobCard({ job }: { job: PublicJob }) {
  const warm = usePrefetcher();
  return (
    <Link
      to={`/jobs/${job.id}`}
      {...warm(`/jobs/${job.id}`)}
      className="hl-stagger-item glass glass-hover flex flex-col gap-3 p-5 no-underline"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-[var(--ink)]">
          {job.title}
        </h3>
        <Badge color="var(--role)" size="sm">
          {JOB_TYPE_LABEL[job.type]}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--ink-2)]">
        <span className="inline-flex items-center gap-2">
          <BuildingIcon size={16} aria-hidden />
          {job.company}
        </span>
        <span className="inline-flex items-center gap-2">
          <MapPinIcon size={16} aria-hidden />
          {job.location}
        </span>
      </div>

      <p className="hl-clamp-2 text-sm text-[var(--ink-2)]">
        {job.description}
      </p>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-sm font-semibold text-[var(--ink)]">
          {formatSalaryRange(job.salaryMin, job.salaryMax)}
          <span className="font-normal text-[var(--ink-muted)]"> / year</span>
        </span>
        <span className="text-xs text-[var(--ink-muted)]">
          Posted {timeAgo(job.createdAt)}
        </span>
      </div>
    </Link>
  );
}
