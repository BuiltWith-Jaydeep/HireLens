// Helpers shared by the adapter modules — the frontend-phase stand-in for the
// backend's service layer. NOT exported from lib/api/index.ts: pages never
// call these; they only run "server side" inside adapter functions.

import type {
  AppNotification,
  Application,
  ApplicationRecord,
  Job,
  NotificationKind,
} from "../../types";
import {
  capacity,
  capacityMessage,
  capacityNoticeAction,
  stageInfo,
} from "../pipeline";
import { clone, nextId } from "./client";
import { db } from "./store";

/** Attach the derived stage info (and fresh job title) to a stored record. */
export function toApplication(record: ApplicationRecord): Application {
  const job = db.jobs.find((j) => j.id === record.jobId);
  const stage = job
    ? stageInfo(job.pipeline, record.stageId)
    : { id: record.stageId, name: record.stageId, kind: "applied" as const, position: 0, total: 0 };
  return clone({
    ...record,
    jobTitle: job?.title ?? record.jobTitle,
    company: job?.company ?? record.company,
    stage,
  });
}

/** Candidate-facing view: recruiter scores and the AI match score are
 *  stripped here, so a candidate screen can never render them by mistake. */
export function toCandidateApplication(record: ApplicationRecord): Application {
  const app = toApplication(record);
  delete app.latestScore;
  delete app.matchScore;
  delete app.matchFeedback;
  return app;
}

export function notify(
  userId: string,
  kind: NotificationKind,
  message: string,
  opts: { href?: string; jobId?: string } = {}
): AppNotification {
  const n: AppNotification = {
    id: nextId("n"),
    userId,
    kind,
    message,
    read: false,
    href: opts.href,
    jobId: opts.jobId,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(n);
  return n;
}

/** Every active (non-deleted, non-disabled) admin. */
export function activeAdmins() {
  return db.users.filter(
    (u) => u.role === "admin" && u.status !== "disabled" && !u.deletedAt
  );
}

export function userName(id: string): string {
  return db.users.find((u) => u.id === id)?.name ?? "A recruiter";
}

export function jobApps(jobId: string): ApplicationRecord[] {
  return db.applications.filter((a) => a.jobId === jobId);
}

export function capacityOf(job: Job) {
  return capacity(job, jobApps(job.id).map((a) => a.stageId));
}

/**
 * Re-evaluate a job's capacity after anything that changes its confirmed
 * count or vacancies. Reaching the vacancies NEVER changes the job's status —
 * it only notifies the owner and every admin, once per crossing.
 */
export function syncCapacity(job: Job) {
  if (job.status === "closed" || job.status === "draft") return;
  const state = capacityOf(job);
  const action = capacityNoticeAction(job, state);

  if (action === "reset") {
    job.capacityNotifiedAt = null;
    return;
  }
  if (action !== "notify") return;

  job.capacityNotifiedAt = new Date().toISOString();
  const message = capacityMessage(job.title, state);
  notify(job.postedByRecruiterId, "capacity-reached", message, {
    href: `/recruiter/jobs/${job.id}/board`,
    jobId: job.id,
  });
  for (const admin of activeAdmins()) {
    notify(admin.id, "capacity-reached", message, {
      href: `/admin/jobs/${job.id}`,
      jobId: job.id,
    });
  }
}

/** Append a timeline event and move the record to `stageId`. */
export function moveRecord(
  record: ApplicationRecord,
  job: Job,
  stageId: string,
  label?: string
) {
  const info = stageInfo(job.pipeline, stageId);
  const at = new Date().toISOString();
  record.stageId = stageId;
  record.updatedAt = at;
  record.timeline.push({
    stageId,
    stageName: info.name,
    kind: info.kind,
    at,
    label:
      label ??
      (info.kind === "rejected"
        ? "Application closed"
        : info.kind === "withdrawn"
          ? "Application withdrawn"
          : info.kind === "declined"
            ? "Offer declined"
          : `Moved to ${info.name}`),
  });
  return info;
}

/** How many stored exam results each stage of a job has (guards edits). */
export function examResultCounts(jobId: string): Record<string, number> {
  const map: Record<string, number> = {};
  for (const r of db.examResults) {
    if (r.jobId === jobId) map[r.stageId] = (map[r.stageId] ?? 0) + 1;
  }
  return map;
}
