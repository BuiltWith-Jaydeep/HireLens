// Admin user-management + candidate profile hooks.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createRecruiter,
  getProfile,
  getUsers,
  updateProfile,
  updateResume,
  type CreateRecruiterInput,
  type ProfileInput,
} from "../lib/api";
import { qk } from "./queryKeys";

export function useUsers() {
  return useQuery({ queryKey: qk.users(), queryFn: getUsers });
}

/** The ONLY recruiter-creation path in the app (prd.md §3). */
export function useCreateRecruiter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRecruiterInput) => createRecruiter(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.users() });
      qc.invalidateQueries({ queryKey: qk.orgAnalytics() });
    },
  });
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: qk.profile(userId ?? ""),
    queryFn: () => getProfile(userId as string),
    enabled: Boolean(userId),
  });
}

export function useUpdateProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProfileInput) => updateProfile(userId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.profile(userId) });
    },
  });
}

export function useUpdateResume(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: { fileName: string; sizeBytes: number }) =>
      updateResume(userId, file),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.profile(userId) });
    },
  });
}
