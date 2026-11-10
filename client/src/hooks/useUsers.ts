// Admin user & recruiter management + candidate profile/resume hooks.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createRecruiter,
  deleteRecruiter,
  getProfile,
  getRecruiter,
  getRecruiters,
  getUsers,
  removeProfilePhoto,
  rescoreResume,
  setProfilePhoto,
  resetRecruiterPassword,
  setUserStatus,
  updateProfile,
  updateRecruiter,
  updateResume,
  type CreateRecruiterInput,
  type ProfileInput,
} from "../lib/api";
import type { CandidateProfile } from "@shared/types";
import { invalidateHiring, qk } from "./queryKeys";
import { useSessionStore } from "../stores/sessionStore";

/** The signed-in user's id. The server reads the actor from the session
 *  cookie; here it only keeps a query from running before someone is signed in. */
const useActorId = () => useSessionStore((s) => s.user?.id ?? "");

export function useUsers() {
  const adminId = useActorId();
  return useQuery({ queryKey: qk.users(), queryFn: () => getUsers(), enabled: Boolean(adminId) });
}

export function useRecruiters() {
  const adminId = useActorId();
  return useQuery({ queryKey: qk.recruiters(), queryFn: () => getRecruiters(), enabled: Boolean(adminId) });
}

export function useRecruiter(id: string | undefined) {
  const adminId = useActorId();
  return useQuery({
    queryKey: qk.recruiter(id ?? ""),
    queryFn: () => getRecruiter(id as string),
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
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: (input: CreateRecruiterInput) => createRecruiter(input),
    onSuccess: invalidate,
  });
}

export function useUpdateRecruiter() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CreateRecruiterInput }) => updateRecruiter(id, input),
    onSuccess: invalidate,
  });
}

export function useResetRecruiterPassword() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: (id: string) => resetRecruiterPassword(id),
    onSuccess: invalidate,
  });
}

export function useSetUserStatus() {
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
    }) => setUserStatus(id, status, reassignToId),
    onSuccess: invalidate,
  });
}

export function useDeleteRecruiter() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({ id, reassignToId }: { id: string; reassignToId?: string }) => deleteRecruiter(id, reassignToId),
    onSuccess: invalidate,
  });
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: qk.profile(userId ?? ""),
    queryFn: () => getProfile(),
    enabled: Boolean(userId),
  });
}

export function useUpdateProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProfileInput) => updateProfile(userId, input),
    // Optimistic (Phase 6): the saved values show at once and roll back, with the
    // page's error toast, if the server refuses. The server's answer replaces them.
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: qk.profile(userId) });
      const previous = qc.getQueryData<CandidateProfile>(qk.profile(userId));
      if (previous) qc.setQueryData<CandidateProfile>(qk.profile(userId), { ...previous, ...input });
      return { previous };
    },
    onError: (_err, _input, ctx) => {
      if (ctx?.previous) qc.setQueryData(qk.profile(userId), ctx.previous);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.profile(userId) });
    },
  });
}

/** Set (a checked upload's key) or remove (null) the profile photo — B19, D4. */
export function useProfilePhoto(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (key: string | null) => (key ? setProfilePhoto(key) : removeProfilePhoto()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.profile(userId) });
    },
  });
}

/** Upload/replace the resume — also re-runs the general AI score. */
export function useUpdateResume(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: { key: string; fileName: string; sizeBytes: number }) =>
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
    mutationFn: () => rescoreResume(),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.profile(userId) });
    },
  });
}
