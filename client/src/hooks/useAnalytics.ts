// Analytics hooks. Scoping happens on the server (the session), not here; the
// ids below only keep one person's cached numbers apart from another's.

import { useQuery } from "@tanstack/react-query";
import {
  getJobPipelineAnalytics,
  getOrgAnalytics,
  getRecruiterAnalytics,
} from "../lib/api";
import { qk } from "./queryKeys";
import { useSessionStore } from "../stores/sessionStore";

/**
 * Numbers move when anyone applies or a card is moved — and an admin gets no
 * notice for most of those. So an open analytics screen reads again once a
 * minute and when the tab gets focus back (owner decision 2026-10-03).
 */
export const ANALYTICS_REFETCH_MS = 60_000;
const live = { refetchInterval: ANALYTICS_REFETCH_MS, refetchOnWindowFocus: true } as const;

export function useRecruiterAnalytics(recruiterId: string | undefined) {
  return useQuery({
    queryKey: qk.recruiterAnalytics(recruiterId ?? ""),
    queryFn: () => getRecruiterAnalytics(),
    enabled: Boolean(recruiterId),
    ...live,
  });
}

/** One job's real stages (the server allows its owner and the company's admin). */
export function useJobPipelineAnalytics(
  jobId: string | undefined,
  recruiterId?: string
) {
  return useQuery({
    queryKey: [...qk.jobAnalytics(jobId ?? ""), recruiterId ?? "admin"],
    queryFn: () => getJobPipelineAnalytics(jobId as string),
    enabled: Boolean(jobId),
    ...live,
  });
}

/** The signed-in admin's company, never another company. */
export function useOrgAnalytics() {
  const adminId = useSessionStore((s) => s.user?.id);
  return useQuery({
    queryKey: qk.orgAnalytics(),
    queryFn: () => getOrgAnalytics(),
    enabled: Boolean(adminId),
    ...live,
  });
}
