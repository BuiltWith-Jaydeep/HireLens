// Hooks for the multi-company platform: signup lookups, the company admin's
// access requests and company profile, pipeline templates, the audit log,
// and the super-admin screens. Pages call these, never the
// adapters. The actor is always the signed-in user (backend: the cookie).

import type { AuditQuery } from "@shared/validation/platform";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addIndustry,
  addLookup,
  getLookups,
  getTimerSettings,
  removeLookup,
  updateTimerSettings,
  approveCompanyRequest,
  approveRecruiterRequest,
  createPipelineTemplate,
  deletePipelineTemplate,
  addAiKey,
  getAiUsage,
  getEmailUsage,
  getHealthStatus,
  removeAiKey,
  retryEmailsNow,
  runHealthCheck,
  setEmailGroupSwitch,
  setMailAccountPaused,
  switchAiKey,
  getAllIndustries,
  getAuditLog,
  getCompanies,
  getCompanyRequests,
  getMyCompany,
  getPipelineTemplates,
  getPlatformOverview,
  getRecruiterRequests,
  getSignupOptions,
  rejectCompanyRequest,
  rejectRecruiterRequest,
  requestCompanyChange,
  setCompanyStatus,
  updateCompanyProfile,
  updateAiSearchSettings,
  updateAiSettings,
  updateIndustry,
  updatePipelineTemplate,
} from "../lib/api";
import type {
  AiProvider,
  AiSearchSettings,
  AiSettings,
  CompanyKeyFieldsInput,
  CompanyProfileInput,
  EmailGroup,
  LookupList,
  PipelineTemplateInput,
  TimerSettings,
} from "@shared/types";
import { useSessionStore } from "../stores/sessionStore";
import { invalidateHiring, qk } from "./queryKeys";

const useActorId = () => useSessionStore((s) => s.user?.id ?? "");

// ---------------------------------------------------------------- signup ---

export function useSignupOptions() {
  return useQuery({ queryKey: qk.signupOptions(), queryFn: getSignupOptions, staleTime: 5 * 60 * 1000 });
}

// ------------------------------------------------------- company admin ---

export function useRecruiterRequests() {
  const adminId = useActorId();
  return useQuery({
    queryKey: qk.recruiterRequests(),
    queryFn: () => getRecruiterRequests(),
    enabled: Boolean(adminId),
  });
}

function useInvalidateTeam() {
  const qc = useQueryClient();
  return () => {
    for (const key of [qk.recruiterRequests(), qk.users(), qk.recruiters(), qk.orgAnalytics(), qk.audit(), qk.notifications("")]) {
      qc.invalidateQueries({ queryKey: [key[0]] });
    }
  };
}

export function useApproveRecruiterRequest() {
  const invalidate = useInvalidateTeam();
  return useMutation({ mutationFn: (id: string) => approveRecruiterRequest(id), onSuccess: invalidate });
}

export function useRejectRecruiterRequest() {
  const invalidate = useInvalidateTeam();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => rejectRecruiterRequest(id, reason),
    onSuccess: invalidate,
  });
}

export function useMyCompany() {
  const adminId = useActorId();
  return useQuery({ queryKey: qk.myCompany(), queryFn: () => getMyCompany(), enabled: Boolean(adminId) });
}

export function useUpdateCompanyProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CompanyProfileInput) => updateCompanyProfile(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.myCompany() });
      qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
    },
  });
}

export function useRequestCompanyChange() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CompanyKeyFieldsInput) => requestCompanyChange(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.myCompany() });
      qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
    },
  });
}

// ------------------------------------------------------------- templates ---

export function usePipelineTemplates() {
  const userId = useActorId();
  return useQuery({
    queryKey: qk.templates(userId),
    queryFn: () => getPipelineTemplates(),
    enabled: Boolean(userId),
    staleTime: 60 * 1000,
  });
}

function useInvalidateTemplates() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: [qk.templates("")[0]] });
}

export function useCreateTemplate() {
  const invalidate = useInvalidateTemplates();
  return useMutation({ mutationFn: (input: PipelineTemplateInput) => createPipelineTemplate(input), onSuccess: invalidate });
}

export function useUpdateTemplate() {
  const invalidate = useInvalidateTemplates();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: PipelineTemplateInput }) => updatePipelineTemplate(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteTemplate() {
  const invalidate = useInvalidateTemplates();
  return useMutation({ mutationFn: (id: string) => deletePipelineTemplate(id), onSuccess: invalidate });
}

// ------------------------------------------------------------- audit log ---

export function useAuditLog(filters: AuditQuery) {
  const userId = useActorId();
  return useQuery({
    queryKey: [...qk.audit(), filters],
    queryFn: () => getAuditLog(filters),
    enabled: Boolean(userId),
    placeholderData: (prev) => prev,
  });
}

// ----------------------------------------------------------- super-admin ---

export function usePlatformOverview() {
  const id = useActorId();
  return useQuery({ queryKey: qk.platformOverview(), queryFn: () => getPlatformOverview(), enabled: Boolean(id) });
}

export function useCompanyRequests() {
  const id = useActorId();
  return useQuery({ queryKey: qk.companyRequests(), queryFn: () => getCompanyRequests(), enabled: Boolean(id) });
}

export function useCompanies() {
  const id = useActorId();
  return useQuery({ queryKey: qk.companies(), queryFn: () => getCompanies(), enabled: Boolean(id) });
}

function useInvalidatePlatform() {
  const qc = useQueryClient();
  return () => {
    for (const key of [qk.companyRequests(), qk.companies(), qk.platformOverview(), qk.audit(), qk.notifications("")]) {
      qc.invalidateQueries({ queryKey: [key[0]] });
    }
    invalidateHiring(qc);
  };
}

export function useApproveCompanyRequest() {
  const invalidate = useInvalidatePlatform();
  return useMutation({ mutationFn: (requestId: string) => approveCompanyRequest(requestId), onSuccess: invalidate });
}

export function useRejectCompanyRequest() {
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: ({ requestId, reason }: { requestId: string; reason: string }) => rejectCompanyRequest(requestId, reason),
    onSuccess: invalidate,
  });
}

export function useSetCompanyStatus() {
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: ({ companyId, status, reason }: { companyId: string; status: "active" | "disabled"; reason?: string }) =>
      setCompanyStatus(companyId, status, reason),
    onSuccess: invalidate,
  });
}

export function useAllIndustries() {
  const id = useActorId();
  return useQuery({ queryKey: qk.industries(), queryFn: () => getAllIndustries(), enabled: Boolean(id) });
}

function useInvalidateIndustries() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: qk.industries() });
    qc.invalidateQueries({ queryKey: qk.signupOptions() });
    qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
  };
}

export function useAddIndustry() {
  const invalidate = useInvalidateIndustries();
  return useMutation({ mutationFn: (name: string) => addIndustry(name), onSuccess: invalidate });
}

export function useUpdateIndustry() {
  const invalidate = useInvalidateIndustries();
  return useMutation({
    mutationFn: ({ industryId, input }: { industryId: string; input: { name?: string; active?: boolean } }) =>
      updateIndustry(industryId, input),
    onSuccess: invalidate,
  });
}

/** The AI usage screen keeps itself current: counters move as people upload and apply. */
export const AI_USAGE_REFETCH_MS = 60_000;

export function useAiUsage() {
  const id = useActorId();
  return useQuery({
    queryKey: qk.aiUsage(),
    queryFn: () => getAiUsage(),
    enabled: Boolean(id),
    refetchInterval: AI_USAGE_REFETCH_MS,
    refetchOnWindowFocus: true,
  });
}

export function useUpdateAiSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AiSettings) => updateAiSettings(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.aiUsage() });
      qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
    },
  });
}
export function useUpdateAiSearchSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AiSearchSettings) => updateAiSearchSettings(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.aiUsage() });
      qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
    },
  });
}

// ------------------------------------------- AI keys, email use, health ---
// B15b. Each key call answers with the whole usage screen, so it is put
// straight into the cache.

function useAiKeyMutation<T>(run: (input: T) => ReturnType<typeof getAiUsage>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (usage) => {
      qc.setQueryData(qk.aiUsage(), usage);
      qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
    },
  });
}
export const useAddAiKey = () => useAiKeyMutation((input: { provider: AiProvider; key: string }) => addAiKey(input.provider, input.key));
export const useSwitchAiKey = () => useAiKeyMutation((input: { id: string; disabled: boolean }) => switchAiKey(input.id, input.disabled));
export const useRemoveAiKey = () => useAiKeyMutation((keyId: string) => removeAiKey(keyId));

export function useEmailUsage() {
  const id = useActorId();
  return useQuery({
    queryKey: qk.emailUsage(),
    queryFn: () => getEmailUsage(),
    enabled: Boolean(id),
    refetchInterval: AI_USAGE_REFETCH_MS,
    refetchOnWindowFocus: true,
  });
}

export function usePauseMailAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { address: string; paused: boolean }) => setMailAccountPaused(input.address, input.paused),
    onSuccess: (usage) => {
      qc.setQueryData(qk.emailUsage(), usage);
      qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
    },
  });
}

export function useSwitchEmailGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { group: EmailGroup; on: boolean }) => setEmailGroupSwitch(input.group, input.on),
    onSuccess: (usage) => {
      qc.setQueryData(qk.emailUsage(), usage);
      qc.invalidateQueries({ queryKey: qk.platformOverview() });
      qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
    },
  });
}

export function useRetryEmails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => retryEmailsNow(),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.emailUsage() }),
  });
}

export function useHealth() {
  const id = useActorId();
  return useQuery({ queryKey: qk.health(), queryFn: () => getHealthStatus(), enabled: Boolean(id), refetchOnWindowFocus: true });
}

export function useRunHealthCheck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => runHealthCheck(),
    onSuccess: (status) => {
      qc.setQueryData(qk.health(), status);
      qc.invalidateQueries({ queryKey: qk.aiUsage() });
    },
  });
}

// ------------------------------------------ matching lists and timers (B17) ---

export function useLookups() {
  const id = useActorId();
  return useQuery({ queryKey: qk.lookups(), queryFn: () => getLookups(), enabled: Boolean(id) });
}

/** An edit can re-key companies, so the company screens are refreshed too. */
function useInvalidateLookups() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: qk.lookups() });
    qc.invalidateQueries({ queryKey: ["companies"] });
    qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
  };
}

export function useAddLookup() {
  const invalidate = useInvalidateLookups();
  return useMutation({ mutationFn: (v: { list: LookupList; value: string }) => addLookup(v.list, v.value), onSuccess: invalidate });
}

export function useRemoveLookup() {
  const invalidate = useInvalidateLookups();
  return useMutation({ mutationFn: (v: { list: LookupList; value: string }) => removeLookup(v.list, v.value), onSuccess: invalidate });
}

export function useTimerSettings() {
  const id = useActorId();
  return useQuery({ queryKey: qk.timerSettings(), queryFn: () => getTimerSettings(), enabled: Boolean(id) });
}

export function useUpdateTimerSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TimerSettings) => updateTimerSettings(input),
    onSuccess: (saved) => {
      qc.setQueryData(qk.timerSettings(), saved);
      qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
    },
  });
}
