// Admin user & recruiter management + candidate profile/resume hooks.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createRecruiter,
  deleteRecruiter,
  getProfile,
  getRecruiter,
  getRecruiters,
  getUsers,
  rescoreResume,
  resetRecruiterPassword,
  scoreResume,
  setUserStatus,
  updateProfile,
  updateRecruiter,
  updateResume,
  type CreateRecruiterInput,
  type ProfileInput,
} from "../lib/api";
import { invalidateHiring, qk } from "./queryKeys";
import { useSessionStore } from "../stores/sessionStore";

/** The signed-in user's id — the actor every admin call is made as (the
 *  backend reads it from the session cookie instead). */
const useActorId = () => useSessionStore((s) => s.user?.id ?? "");

export function useUsers() {
  const adminId = useActorId();
  return useQuery({ queryKey: qk.users(), queryFn: () => getUsers(adminId), enabled: Boolean(adminId) });
}

export function useRecruiters() {
  const adminId = useActorId();
  return useQuery({ queryKey: qk.recruiters(), queryFn: () => getRecruiters(adminId), enabled: Boolean(adminId) });
}

export function useRecruiter(id: string | undefined) {
  const adminId = useActorId();
  return useQuery({
    queryKey: qk.recruiter(id ?? ""),
    queryFn: () => getRecruiter(adminId, id as string),
    enabled: Boolean(id && adminId),
  });
}

/** Refresh every admin view that lists or counts users. */
function useInvalidateUsers() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: qk.users() });
    qc.invalidateQueries({ queryKey: qk.orgAnalytics() });
    invalidateHiring(qc);
  };
}

/** The admin adds a recruiter to their own company (alongside self-signup
 *  requests, which the admin approves under Access requests). */
export function useCreateRecruiter() {
  const adminId = useActorId();
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: (input: CreateRecruiterInput) => createRecruiter(adminId, input),
    onSuccess: invalidate,
  });
}

export function useUpdateRecruiter() {
  const adminId = useActorId();
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CreateRecruiterInput }) =>
      updateRecruiter(adminId, id, input),
    onSuccess: invalidate,
  });
}

export function useResetRecruiterPassword() {
  const adminId = useActorId();
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: (id: string) => resetRecruiterPassword(adminId, id),
    onSuccess: invalidate,
  });
}

export function useSetUserStatus() {
  const adminId = useActorId();
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({
      id,
      status,
      reassignToId,
    }: {
      id: string;
      status: "active" | "disabled";
      /** Required when disabling a recruiter who owns active jobs. */
      reassignToId?: string;
    }) => setUserStatus(adminId, id, status, reassignToId),
    onSuccess: invalidate,
  });
}

export function useDeleteRecruiter() {
  const adminId = useActorId();
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({ id, reassignToId }: { id: string; reassignToId?: string }) =>
      deleteRecruiter(adminId, id, reassignToId),
    onSuccess: invalidate,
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

/** Upload/replace the resume — also re-runs the general AI score. */
export function useUpdateResume(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: { fileName: string; sizeBytes: number }) =>
      updateResume(userId, file),
    // Settled, not success: an unreadable PDF is still saved (unscored).
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.profile(userId) });
    },
  });
}

export function useRescoreResume(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => rescoreResume(userId),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.profile(userId) });
    },
  });
}

/** Score a resume without storing it (signup wizard preview). */
export function useScoreResume() {
  return useMutation({
    mutationFn: (file: { fileName: string; sizeBytes: number }) => scoreResume(file),
  });
}
