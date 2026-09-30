// Analytics hooks. Scoping happens inside the adapter, not here.

import { useQuery } from "@tanstack/react-query";
import {
  getJobPipelineAnalytics,
  getOrgAnalytics,
  getRecruiterAnalytics,
} from "../lib/api";
import { qk } from "./queryKeys";
import { useSessionStore } from "../stores/sessionStore";

export function useRecruiterAnalytics(recruiterId: string | undefined) {
  return useQuery({
    queryKey: qk.recruiterAnalytics(recruiterId ?? ""),
    queryFn: () => getRecruiterAnalytics(recruiterId as string),
    enabled: Boolean(recruiterId),
  });
}

/** One job's real stages (recruiterId scopes it to the owner's own jobs). */
export function useJobPipelineAnalytics(
  jobId: string | undefined,
  recruiterId?: string
) {
  return useQuery({
    queryKey: [...qk.jobAnalytics(jobId ?? ""), recruiterId ?? "admin"],
    queryFn: () => getJobPipelineAnalytics(jobId as string, recruiterId),
    enabled: Boolean(jobId),
  });
}

/** The signed-in admin's company, never another company. */
export function useOrgAnalytics() {
  const adminId = useSessionStore((s) => s.user?.id);
  return useQuery({
    queryKey: qk.orgAnalytics(),
    queryFn: () => getOrgAnalytics(adminId as string),
    enabled: Boolean(adminId),
  });
}
