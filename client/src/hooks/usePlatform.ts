// Hooks for the multi-company platform: signup lookups, the company admin's
// access requests and company profile, pipeline templates, the audit log,
// the super-admin screens and the Dev inbox. Pages call these, never the
// adapters. The actor is always the signed-in user (backend: the cookie).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addIndustry,
  approveCompanyRequest,
  approveRecruiterRequest,
  createPipelineTemplate,
  deletePipelineTemplate,
  getAllIndustries,
  getAuditLog,
  getCompanies,
  getCompanyRequests,
  getMyCompany,
  getOutbox,
  getPipelineTemplates,
  getPlatformOverview,
  getRecruiterRequests,
  getSignupOptions,
  rejectCompanyRequest,
  rejectRecruiterRequest,
  requestCompanyChange,
  setCompanyStatus,
  updateCompanyProfile,
  updateIndustry,
  updatePipelineTemplate,
} from "../lib/api";
import type { CompanyKeyFieldsInput, CompanyProfileInput, PipelineTemplateInput } from "@shared/types";
import { useSessionStore } from "../stores/sessionStore";
import { invalidateHiring, qk } from "./queryKeys";

const useActorId = () => useSessionStore((s) => s.user?.id ?? "");

// ---------------------------------------------------------------- signup ---

export function useSignupOptions() {
  return useQuery({ queryKey: qk.signupOptions(), queryFn: getSignupOptions, staleTime: 5 * 60 * 1000 });
}

/** DEV ONLY: the mock outbox. Polls so a just-sent code appears by itself. */
export function useOutbox(enabled: boolean) {
  return useQuery({ queryKey: qk.outbox(), queryFn: getOutbox, enabled, refetchInterval: enabled ? 1500 : false });
}

// ------------------------------------------------------- company admin ---

export function useRecruiterRequests() {
  const adminId = useActorId();
  return useQuery({
    queryKey: qk.recruiterRequests(),
    queryFn: () => getRecruiterRequests(adminId),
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
  const adminId = useActorId();
  const invalidate = useInvalidateTeam();
  return useMutation({ mutationFn: (id: string) => approveRecruiterRequest(adminId, id), onSuccess: invalidate });
}

export function useRejectRecruiterRequest() {
  const adminId = useActorId();
  const invalidate = useInvalidateTeam();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => rejectRecruiterRequest(adminId, id, reason),
    onSuccess: invalidate,
  });
}

export function useMyCompany() {
  const adminId = useActorId();
  return useQuery({ queryKey: qk.myCompany(), queryFn: () => getMyCompany(adminId), enabled: Boolean(adminId) });
}

export function useUpdateCompanyProfile() {
  const adminId = useActorId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CompanyProfileInput) => updateCompanyProfile(adminId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.myCompany() });
      qc.invalidateQueries({ queryKey: [qk.audit()[0]] });
    },
  });
}

export function useRequestCompanyChange() {
  const adminId = useActorId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CompanyKeyFieldsInput) => requestCompanyChange(adminId, input),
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
    queryFn: () => getPipelineTemplates(userId),
    enabled: Boolean(userId),
    staleTime: 60 * 1000,
  });
}

function useInvalidateTemplates() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: [qk.templates("")[0]] });
}

export function useCreateTemplate() {
  const userId = useActorId();
  const invalidate = useInvalidateTemplates();
  return useMutation({ mutationFn: (input: PipelineTemplateInput) => createPipelineTemplate(userId, input), onSuccess: invalidate });
}

export function useUpdateTemplate() {
  const userId = useActorId();
  const invalidate = useInvalidateTemplates();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: PipelineTemplateInput }) => updatePipelineTemplate(userId, id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteTemplate() {
  const userId = useActorId();
  const invalidate = useInvalidateTemplates();
  return useMutation({ mutationFn: (id: string) => deletePipelineTemplate(userId, id), onSuccess: invalidate });
}

// ------------------------------------------------------------- audit log ---

export function useAuditLog(q: string) {
  const userId = useActorId();
  return useQuery({
    queryKey: [...qk.audit(), q],
    queryFn: () => getAuditLog(userId, q),
    enabled: Boolean(userId),
    placeholderData: (prev) => prev,
  });
}

// ----------------------------------------------------------- super-admin ---

export function usePlatformOverview() {
  const id = useActorId();
  return useQuery({ queryKey: qk.platformOverview(), queryFn: () => getPlatformOverview(id), enabled: Boolean(id) });
}

export function useCompanyRequests() {
  const id = useActorId();
  return useQuery({ queryKey: qk.companyRequests(), queryFn: () => getCompanyRequests(id), enabled: Boolean(id) });
}

export function useCompanies() {
  const id = useActorId();
  return useQuery({ queryKey: qk.companies(), queryFn: () => getCompanies(id), enabled: Boolean(id) });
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
  const id = useActorId();
  const invalidate = useInvalidatePlatform();
  return useMutation({ mutationFn: (requestId: string) => approveCompanyRequest(id, requestId), onSuccess: invalidate });
}

export function useRejectCompanyRequest() {
  const id = useActorId();
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: ({ requestId, reason }: { requestId: string; reason: string }) => rejectCompanyRequest(id, requestId, reason),
    onSuccess: invalidate,
  });
}

export function useSetCompanyStatus() {
  const id = useActorId();
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: ({ companyId, status, reason }: { companyId: string; status: "active" | "disabled"; reason?: string }) =>
      setCompanyStatus(id, companyId, status, reason),
    onSuccess: invalidate,
  });
}

export function useAllIndustries() {
  const id = useActorId();
  return useQuery({ queryKey: qk.industries(), queryFn: () => getAllIndustries(id), enabled: Boolean(id) });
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
  const id = useActorId();
  const invalidate = useInvalidateIndustries();
  return useMutation({ mutationFn: (name: string) => addIndustry(id, name), onSuccess: invalidate });
}

export function useUpdateIndustry() {
  const id = useActorId();
  const invalidate = useInvalidateIndustries();
  return useMutation({
    mutationFn: ({ industryId, input }: { industryId: string; input: { name?: string; active?: boolean } }) =>
      updateIndustry(id, industryId, input),
    onSuccess: invalidate,
  });
}
