// Analytics hooks. Scoping happens inside the adapter, not here.

import { useQuery } from "@tanstack/react-query";
import { getOrgAnalytics, getRecruiterAnalytics } from "../lib/api";
import { qk } from "./queryKeys";

export function useRecruiterAnalytics(recruiterId: string | undefined) {
  return useQuery({
    queryKey: qk.recruiterAnalytics(recruiterId ?? ""),
    queryFn: () => getRecruiterAnalytics(recruiterId as string),
    enabled: Boolean(recruiterId),
  });
}

export function useOrgAnalytics() {
  return useQuery({
    queryKey: qk.orgAnalytics(),
    queryFn: getOrgAnalytics,
  });
}
