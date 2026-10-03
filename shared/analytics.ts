// Analytics rules the server and the test fake server share (phases.md B12).
//
// Jobs have different pipelines, so numbers across jobs are counted by
// progress bucket. A day on a trend chart is a day in India, not a UTC day:
// an application sent at 1:00 am IST belongs to that IST date.

import type { BucketCount, BucketTime, ProgressBucket, TrendPoint } from "./types/index.js";
import { BUCKET_LABEL, BUCKET_ORDER } from "./types/index.js";

/** The zone a "day" is cut in (owner decision 2026-10-03). */
export const ANALYTICS_TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export const RECRUITER_TREND_DAYS = 14;
export const ORG_TREND_DAYS = 21;
/** "Applicants per job" draws the jobs with the most applicants, not every job ever. */
export const TOP_JOBS = 10;
/** A job counts as open while candidates can still be moved on its board. */
export const OPEN_JOB_STATUSES: readonly string[] = ["published", "closing"];

/** The row that carries the closed jobs of deleted recruiters, so the
 *  per-recruiter rows add up to the company's totals. */
export const FORMER_RECRUITERS_ID = "former";
export const FORMER_RECRUITERS_NAME = "Former recruiters";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The India date (YYYY-MM-DD) of a moment. */
export function istDay(at: string | number | Date): string {
  return new Date(+new Date(at) + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The last `days` India dates, oldest first, ending today. */
export function trendDays(days: number, now = Date.now()): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = istDay(now - i * DAY_MS);
    out.push({ key, label: `${key.slice(8, 10)} ${MONTHS[Number(key.slice(5, 7)) - 1]}` });
  }
  return out;
}

/** The moment the oldest day of a `days`-day trend starts. */
export function trendStart(days: number, now = Date.now()): Date {
  const first = trendDays(days, now)[0]!.key;
  return new Date(+new Date(`${first}T00:00:00.000Z`) - IST_OFFSET_MS);
}

/** Applications per India day, from a count per day key. */
export function trendOf(perDay: Map<string, number>, days: number, now = Date.now()): TrendPoint[] {
  return trendDays(days, now).map((d) => ({ date: d.label, applications: perDay.get(d.key) ?? 0 }));
}

export interface TimeTotal {
  days: number;
  n: number;
}

/** Average days, to one decimal; 0 when nothing was measured. */
export const avgDays = (t?: TimeTotal): number => (t && t.n ? Math.round((t.days / t.n) * 10) / 10 : 0);

export function bucketCountsOf(counts: Partial<Record<ProgressBucket, number>>): BucketCount[] {
  return BUCKET_ORDER.map((bucket) => ({ bucket, label: BUCKET_LABEL[bucket], count: counts[bucket] ?? 0 }));
}

/** Only the buckets a candidate WAITS in have a meaningful duration. */
export function bucketTimeOf(totals: Partial<Record<ProgressBucket, TimeTotal>>): BucketTime[] {
  return (["applied", "in-progress"] as ProgressBucket[]).map((bucket) => ({
    bucket,
    label: BUCKET_LABEL[bucket],
    avgDays: avgDays(totals[bucket]),
  }));
}

/** The jobs with the most applicants; the newest first among equals. */
export function topJobs<T extends { applicants: number; createdAt: string }>(jobs: T[]): T[] {
  return [...jobs]
    .sort((a, b) => b.applicants - a.applicants || +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, TOP_JOBS);
}
