// Search hooks (phases.md B13a + B13b). Pages call these and never touch the adapter.

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getOpenableJobs,
  getRecommendedJobs,
  getSimilarJobs,
  searchApplicants,
  searchCandidates,
  searchJobs,
  PALETTE_Q_MIN,
  SMART_Q_MIN,
} from "../lib/api";
import { useSessionStore } from "../stores/sessionStore";
import { qk } from "./queryKeys";

/** The value, once it has stopped changing for `ms`. */
export function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** The palette's job search: asked only after two letters; a request still in
 *  flight is dropped when the next letter is typed (the query's signal). */
export function usePaletteJobs(q: string, enabled: boolean) {
  const viewerId = useSessionStore((s) => s.user?.id);
  const text = q.trim();
  return useQuery({
    queryKey: qk.paletteJobs(viewerId ?? "", text),
    queryFn: ({ signal }) => searchJobs(text, signal),
    enabled: enabled && Boolean(viewerId) && text.length >= PALETTE_Q_MIN,
    staleTime: 30_000,
    retry: false,
  });
}

/** Which of the palette's recent jobs can still be opened. */
export function useOpenableJobs(ids: string[], enabled: boolean) {
  const viewerId = useSessionStore((s) => s.user?.id);
  return useQuery({
    queryKey: qk.openableJobs(viewerId ?? "", ids),
    queryFn: () => getOpenableJobs(ids),
    enabled: enabled && Boolean(viewerId) && ids.length > 0,
    staleTime: 60_000,
    retry: false,
  });
}

/** The Kanban box: asked when the recruiter presses Enter (`q` is set then). */
export function useApplicantSearch(jobId: string, q: string) {
  const text = q.trim();
  return useQuery({
    queryKey: qk.applicantSearch(jobId, text),
    queryFn: () => searchApplicants(jobId, text),
    enabled: text.length >= SMART_Q_MIN,
    staleTime: 60_000,
    retry: false,
  });
}

export function useCandidateSearch(q: string, page: number) {
  const viewerId = useSessionStore((s) => s.user?.id);
  const text = q.trim();
  return useQuery({
    queryKey: qk.candidateSearch(viewerId ?? "", text, page),
    queryFn: () => searchCandidates(text, page),
    enabled: Boolean(viewerId) && text.length >= SMART_Q_MIN,
    placeholderData: (prev) => prev,
    retry: false,
  });
}

export function useRecommendedJobs(candidateId: string | undefined) {
  return useQuery({
    queryKey: qk.recommendedJobs(candidateId ?? ""),
    queryFn: getRecommendedJobs,
    enabled: Boolean(candidateId),
    staleTime: 60_000,
  });
}

export function useSimilarJobs(jobId: string | undefined) {
  return useQuery({
    queryKey: qk.similarJobs(jobId ?? ""),
    queryFn: () => getSimilarJobs(jobId as string),
    enabled: Boolean(jobId),
    staleTime: 5 * 60_000,
  });
}
