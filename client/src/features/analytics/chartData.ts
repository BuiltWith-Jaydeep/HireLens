// Shapes the analytics data into the colored bars the charts draw.
// Cross-job data uses progress buckets; one job's view uses its real stages.

import type { BucketCount, BucketTime, JobStageStat } from "@shared/types";
import { BUCKET_COLOR, stageColor } from "@shared/types";

/** One labelled, colored bar — what every stage/bucket chart draws. */
export interface ColoredBar {
  key: string;
  label: string;
  value: number;
  color: string;
}

export const bucketBars = (data: BucketCount[]): ColoredBar[] =>
  data.map((d) => ({ key: d.bucket, label: d.label, value: d.count, color: BUCKET_COLOR[d.bucket] }));

export const bucketTimeBars = (data: BucketTime[]): ColoredBar[] =>
  data.map((d) => ({ key: d.bucket, label: d.label, value: d.avgDays, color: BUCKET_COLOR[d.bucket] }));

export const jobStageBars = (data: JobStageStat[], field: "count" | "avgDays"): ColoredBar[] =>
  data.map((d) => ({ key: d.stageId, label: d.name, value: d[field], color: stageColor(d) }));
