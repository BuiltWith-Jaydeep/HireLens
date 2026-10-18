// The fake server's routes, one list per domain (phases.md §3). Each list is
// filled in the phase that switches that domain to HTTP: the handler calls the
// mock function with requireFakeSession() as the actor and answers through
// respond().

import type { AuditQuery } from "@shared/validation/platform";
import { http, HttpResponse, type HttpHandler } from "msw";
import { API } from "./api";
import {
  fakeAccountStatus,
  fakeChangePassword,
  fakeCompleteSetup,
  fakeRequestPasswordReset,
  fakeResetPassword,
  fakeCurrentUser,
  fakeResendSetupCode,
  fakeSignIn,
  fakeUnlockSuperAdmin,
} from "./auth";
import {
  fakeAddIndustry,
  fakeAddLookup,
  fakeGetLookups,
  fakeGetTimerSettings,
  fakeRemoveLookup,
  fakeUpdateTimerSettings,
  fakeApproveCompanyRequest,
  fakeApproveRecruiterRequest,
  fakeGetAllIndustries,
  fakeGetCompanies,
  fakeGetCompanyRequests,
  fakeGetMyCompany,
  fakeGetPlatformOverview,
  fakeGetRecruiterRequests,
  fakeRejectCompanyRequest,
  fakeRejectRecruiterRequest,
  fakeRequestCompanyChange,
  fakeSetCompanyStatus,
  fakeUpdateCompanyProfile,
  fakeAddAiKey,
  fakeGetAiUsage,
  fakeGetEmailUsage,
  fakeGetHealth,
  fakeRemoveAiKey,
  fakeRunHealth,
  fakeSetEmailGroupSwitch,
  fakeSetMailAccountPaused,
  fakeUpdatesPaused,
  fakeSwitchAiKey,
  fakeUpdateAiSearchSettings,
  fakeUpdateAiSettings,
  fakeUpdateIndustry,
} from "./platform";
import {
  fakeAddEvaluation,
  fakeApplyToJob,
  fakeDeclineOffer,
  fakeGetApplication,
  fakeGetApplications,
  fakeGetEvaluations,
  fakeGetSimilarResumes,
  fakeGetCandidateDetails,
  fakeGetMyApplications,
  fakeGetRecruiterApplications,
  fakeUpdateApplicationStage,
  fakeWithdrawApplication,
} from "./applications";
import {
  fakeCancelJobCloseRequest,
  fakeCreateJob,
  fakeFinalizeJobClose,
  fakeGetAllJobs,
  fakeGetJob,
  fakeGetJobLocations,
  fakeGetJobOverview,
  fakeGetJobs,
  fakeGetMyJobs,
  fakeRequestJobClose,
  fakeUpdateJob,
} from "./jobs";
import { fakeGetJobPipelineAnalytics, fakeGetOrgAnalytics, fakeGetRecruiterAnalytics } from "./analytics";
import { fakeCommitExamImport, fakeGetExamImports, fakeGetExamResults, fakeReadExamPdf, fakeRemoveExamImport } from "./exams";
import { respond } from "./respond";
import type { LookupList } from "@shared/types";
import {
  fakeRecommendedJobs,
  fakeSearchApplicants,
  fakeSearchCandidates,
  fakeSearchPaletteJobs,
  fakeSimilarJobs,
} from "./search";
import {
  fakeGetSignupOptions,
  fakeRegisterCandidate,
  fakeRegisterCompany,
  fakeRequestRecruiterAccess,
  fakeRequestStatus,
  fakeSendVerificationCode,
  fakeVerifyEmail,
} from "./signup";
import { fakeSession, requireFakeSession, setFakeSession } from "./session";
import { fakeGetAuditLog } from "./audit";
import {
  fakeGetNotifications,
  fakeMarkAllNotificationsRead,
  fakeMarkNotificationRead,
  fakeMarkNotificationsUnread,
} from "./notifications";
import { fakeCreateTemplate, fakeDeleteTemplate, fakeGetTemplates, fakeUpdateTemplate } from "./templates";
import {
  fakeCreateRecruiter,
  fakeDeleteRecruiter,
  fakeGetRecruiter,
  fakeGetRecruiters,
  fakeGetUsers,
  fakeResetRecruiterPassword,
  fakeSetUserStatus,
  fakeUpdateRecruiter,
} from "./team";
import {
  FAKE_STORAGE,
  fakeConfirm,
  fakeDiscard,
  fakeFileUrl,
  fakeGetProfile,
  fakePresign,
  fakeRescore,
  fakeSetResume,
  fakeSetPhoto,
  fakeUpdateProfile,
} from "./uploads";

type Body = Record<string, string>;
const STORAGE_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "PUT, GET, HEAD",
  "Access-Control-Allow-Headers": "content-type",
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBody = Record<string, any>;
const bodyOf = async (request: Request) => ((await request.json().catch(() => ({}))) ?? {}) as Body;
const anyBodyOf = async (request: Request) => ((await request.json().catch(() => ({}))) ?? {}) as AnyBody;

/** Like the real server: a session starts, and the answer is { user, company }. */
function startSession(user: ReturnType<typeof fakeSignIn>) {
  setFakeSession(user);
  return { user, company: null };
}

// B5 (login, logout, session, invited setup, the gate) · B7 · B8
export const authHandlers: HttpHandler[] = [
  http.post(`${API}/auth/login`, async ({ request }) => {
    const { email, password } = await bodyOf(request);
    return respond(() => startSession(fakeSignIn(email, password)));
  }),
  http.post(`${API}/auth/logout`, () => {
    setFakeSession(null);
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(`${API}/auth/me`, () => respond(() => ({ user: fakeCurrentUser(requireFakeSession().id), company: null }))),
  http.post(`${API}/auth/setup/resend`, async ({ request }) => {
    const { ticket } = await bodyOf(request);
    return respond(() => fakeResendSetupCode(ticket));
  }),
  http.post(`${API}/auth/setup`, async ({ request }) => {
    const { ticket, code, password } = await bodyOf(request);
    return respond(() => startSession(fakeCompleteSetup({ ticket, code, password })));
  }),
  // B17 — forgot password, and a signed-in person's own password.
  http.post(`${API}/auth/forgot-password`, async ({ request }) => {
    const { email } = await bodyOf(request);
    return respond(() => fakeRequestPasswordReset(email));
  }),
  http.post(`${API}/auth/reset-password`, async ({ request }) => {
    const { email, code, password } = await bodyOf(request);
    return respond(() => fakeResetPassword({ email, code, password }));
  }),
  http.post(`${API}/me/password`, async ({ request }) => {
    const { currentPassword, newPassword } = await bodyOf(request);
    return respond(() => startSession(fakeChangePassword(requireFakeSession().id, { currentPassword, newPassword })));
  }),
  http.post(`${API}/auth/superadmin`, async ({ request }) => {
    const { passphrase } = await bodyOf(request);
    return respond(() => startSession(fakeUnlockSuperAdmin(passphrase)));
  }),
  // B7 — the three signups, email codes, the signup dropdowns.
  http.post(`${API}/auth/signup`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeRegisterCandidate(input as Parameters<typeof fakeRegisterCandidate>[0]));
  }),
  http.post(`${API}/auth/company-signup`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeRegisterCompany(input as Parameters<typeof fakeRegisterCompany>[0]));
  }),
  http.post(`${API}/auth/recruiter-requests`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeRequestRecruiterAccess(input as Parameters<typeof fakeRequestRecruiterAccess>[0]));
  }),
  http.post(`${API}/auth/verify-email/send`, async ({ request }) => {
    const { email } = await bodyOf(request);
    return respond(() => fakeSendVerificationCode(email));
  }),
  http.post(`${API}/auth/verify-email`, async ({ request }) => {
    const { email, code, password } = await bodyOf(request);
    return respond(async () => {
      const result = await fakeVerifyEmail(email, code, password);
      return result.outcome === "signed-in" ? { outcome: "signed-in", ...startSession(result.user) } : result;
    });
  }),
  http.post(`${API}/auth/request-status`, async ({ request }) => {
    const { ticket } = await bodyOf(request);
    return respond(() => fakeRequestStatus(ticket));
  }),
  http.get(`${API}/lookups/signup`, () => respond(() => fakeGetSignupOptions())),
];
// B6 — uploads (guests too), the bucket's presigned PUT, and stored files.
export const uploadHandlers: HttpHandler[] = [
  http.post(`${API}/uploads/presign`, async ({ request }) => {
    const body = await anyBodyOf(request);
    return respond(() => fakePresign(fakeSession()?.id ?? null, body));
  }),
  // The bucket is another origin: the browser asks first (CORS), like with B2.
  http.options(`${FAKE_STORAGE}/put/*`, () => new HttpResponse(null, { status: 200, headers: STORAGE_CORS })),
  http.put(`${FAKE_STORAGE}/put/*`, () => new HttpResponse(null, { status: 200, headers: STORAGE_CORS })),
  http.post(`${API}/uploads/confirm`, async ({ request }) => {
    const { key, acceptWarning } = await anyBodyOf(request);
    return respond(() => fakeConfirm(fakeSession()?.id ?? null, key, acceptWarning));
  }),
  http.post(`${API}/uploads/discard`, async ({ request }) => {
    const { key } = await bodyOf(request);
    fakeDiscard(fakeSession()?.id ?? null, key);
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(`${API}/files/*`, ({ request }) => {
    const url = new URL(request.url);
    const key = decodeURIComponent(url.pathname.replace(/^\/api\/files\//, ""));
    return respond(() => fakeFileUrl(requireFakeSession().id, key, url.searchParams.get("download") === "1"));
  }),
];
// B5 (account status) · B6 · B13
export const userHandlers: HttpHandler[] = [
  http.get(`${API}/me/account-status`, () => respond(() => ({ status: fakeAccountStatus(requireFakeSession().id) }))),
  http.get(`${API}/me/profile`, () => respond(() => fakeGetProfile(requireFakeSession().id))),
  http.patch(`${API}/me/profile`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeUpdateProfile(requireFakeSession().id, input as Parameters<typeof fakeUpdateProfile>[1]));
  }),
  http.put(`${API}/me/resume`, async ({ request }) => {
    const { key } = await bodyOf(request);
    return respond(() => fakeSetResume(requireFakeSession().id, key));
  }),
  http.post(`${API}/me/resume/score`, () => respond(() => fakeRescore(requireFakeSession().id))),
  http.put(`${API}/me/photo`, async ({ request }) => {
    const { key } = await bodyOf(request);
    return respond(() => fakeSetPhoto(requireFakeSession().id, key));
  }),
  http.delete(`${API}/me/photo`, () => respond(() => fakeSetPhoto(requireFakeSession().id, null))),
];
// B8 — the actor of every route below is the fake session's user (the cookie).
const me = () => requireFakeSession().id;
const idOf = (params: Record<string, unknown>) => String(params.id);

export const accessHandlers: HttpHandler[] = [
  http.get(`${API}/admin/recruiter-requests`, () => respond(() => fakeGetRecruiterRequests(me()))),
  http.post(`${API}/admin/recruiter-requests/:id/approve`, ({ params }) =>
    respond(() => fakeApproveRecruiterRequest(me(), idOf(params)))
  ),
  http.post(`${API}/admin/recruiter-requests/:id/reject`, async ({ params, request }) => {
    const { reason } = await bodyOf(request);
    return respond(() => fakeRejectRecruiterRequest(me(), idOf(params), reason));
  }),
];
// B9 — the company admin's team.
export const teamHandlers: HttpHandler[] = [
  http.get(`${API}/admin/users`, () => respond(() => fakeGetUsers(me()))),
  http.patch(`${API}/admin/users/:id/status`, async ({ params, request }) => {
    const { status, reassignToId } = await anyBodyOf(request);
    return respond(() => fakeSetUserStatus(me(), idOf(params), status, reassignToId));
  }),
  http.get(`${API}/admin/recruiters`, () => respond(() => fakeGetRecruiters(me()))),
  http.post(`${API}/admin/recruiters`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeCreateRecruiter(me(), input as Parameters<typeof fakeCreateRecruiter>[1]), 201);
  }),
  http.get(`${API}/admin/recruiters/:id`, ({ params }) => respond(() => fakeGetRecruiter(me(), idOf(params)))),
  http.patch(`${API}/admin/recruiters/:id`, async ({ params, request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeUpdateRecruiter(me(), idOf(params), input as Parameters<typeof fakeUpdateRecruiter>[2]));
  }),
  http.post(`${API}/admin/recruiters/:id/reset-password`, ({ params }) =>
    respond(() => fakeResetRecruiterPassword(me(), idOf(params)))
  ),
  http.delete(`${API}/admin/recruiters/:id`, ({ params, request }) =>
    respond(() => fakeDeleteRecruiter(me(), idOf(params), new URL(request.url).searchParams.get("reassignTo") ?? undefined))
  ),
];
export const companyHandlers: HttpHandler[] = [
  http.get(`${API}/admin/company`, () => respond(() => fakeGetMyCompany(me()))),
  http.patch(`${API}/admin/company`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeUpdateCompanyProfile(me(), input as Parameters<typeof fakeUpdateCompanyProfile>[1]));
  }),
  http.post(`${API}/admin/company/change-requests`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeRequestCompanyChange(me(), input), 201);
  }),
];
export const superadminHandlers: HttpHandler[] = [
  http.get(`${API}/super/overview`, () => respond(() => fakeGetPlatformOverview(me()))),
  http.get(`${API}/super/requests`, () => respond(() => fakeGetCompanyRequests(me()))),
  http.post(`${API}/super/requests/:id/approve`, ({ params }) => respond(() => fakeApproveCompanyRequest(me(), idOf(params)))),
  http.post(`${API}/super/requests/:id/reject`, async ({ params, request }) => {
    const { reason } = await bodyOf(request);
    return respond(() => fakeRejectCompanyRequest(me(), idOf(params), reason));
  }),
  http.get(`${API}/super/companies`, () => respond(() => fakeGetCompanies(me()))),
  http.patch(`${API}/super/companies/:id/status`, async ({ params, request }) => {
    const { status, reason } = await anyBodyOf(request);
    return respond(() => fakeSetCompanyStatus(me(), idOf(params), status, reason));
  }),
  http.get(`${API}/super/industries`, () => respond(() => fakeGetAllIndustries(me()))),
  http.post(`${API}/super/industries`, async ({ request }) => {
    const { name } = await bodyOf(request);
    return respond(() => fakeAddIndustry(me(), name), 201);
  }),
  http.patch(`${API}/super/industries/:id`, async ({ params, request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeUpdateIndustry(me(), idOf(params), input));
  }),
  // B17 — the matching lists and the timers.
  http.get(`${API}/super/lookups`, () => respond(() => fakeGetLookups(me()))),
  http.post(`${API}/super/lookups/:list`, async ({ params, request }) => {
    const { value } = await bodyOf(request);
    return respond(() => fakeAddLookup(me(), String(params.list) as LookupList, value), 201);
  }),
  http.delete(`${API}/super/lookups/:list`, ({ params, request }) =>
    respond(() => fakeRemoveLookup(me(), String(params.list) as LookupList, new URL(request.url).searchParams.get("value")))
  ),
  http.get(`${API}/super/settings`, () => respond(() => fakeGetTimerSettings(me()))),
  http.patch(`${API}/super/settings`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeUpdateTimerSettings(me(), input));
  }),
  http.get(`${API}/super/ai`, () => respond(() => fakeGetAiUsage(me()))),
  http.patch(`${API}/super/ai/settings`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeUpdateAiSettings(me(), input as Parameters<typeof fakeUpdateAiSettings>[1]));
  }),
  http.patch(`${API}/super/ai/search-settings`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeUpdateAiSearchSettings(me(), input));
  }),
  http.post(`${API}/super/ai/keys`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeAddAiKey(me(), input), 201);
  }),
  http.patch(`${API}/super/ai/keys/:id`, async ({ params, request }) => {
    const input = (await anyBodyOf(request)) as { disabled?: boolean };
    return respond(() => fakeSwitchAiKey(me(), idOf(params), input.disabled === true));
  }),
  http.delete(`${API}/super/ai/keys/:id`, ({ params }) => respond(() => fakeRemoveAiKey(me(), idOf(params)))),
  http.get(`${API}/super/email`, () => respond(() => fakeGetEmailUsage(me()))),
  http.patch(`${API}/super/email/accounts`, async ({ request }) => {
    const input = (await anyBodyOf(request)) as { address?: string; paused?: boolean };
    return respond(() => fakeSetMailAccountPaused(me(), input));
  }),
  http.patch(`${API}/super/email/updates`, async ({ request }) => {
    const input = (await anyBodyOf(request)) as { group?: string; on?: boolean };
    return respond(() => fakeSetEmailGroupSwitch(me(), input));
  }),
  http.post(`${API}/super/email/retry`, () => respond(() => ({ tried: 0, sent: 0 }))),
  http.get(`${API}/super/health`, () => respond(() => fakeGetHealth(me()))),
  http.post(`${API}/super/health/run`, () => respond(() => fakeRunHealth(me()))),
];
export const templateHandlers: HttpHandler[] = [
  http.get(`${API}/templates`, () => respond(() => fakeGetTemplates(me()))),
  http.post(`${API}/templates`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeCreateTemplate(me(), input as Parameters<typeof fakeCreateTemplate>[1]), 201);
  }),
  http.patch(`${API}/templates/:id`, async ({ params, request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeUpdateTemplate(me(), idOf(params), input as Parameters<typeof fakeUpdateTemplate>[2]));
  }),
  http.delete(`${API}/templates/:id`, ({ params }) => respond(() => fakeDeleteTemplate(me(), idOf(params)))),
];
export const auditHandlers: HttpHandler[] = [
  http.get(`${API}/audit`, ({ request }) =>
    respond(() => {
      const p = new URL(request.url).searchParams;
      return fakeGetAuditLog(me(), {
        q: p.get("q") ?? undefined,
        role: (p.get("role") as AuditQuery["role"]) ?? undefined,
        kind: (p.get("kind") as AuditQuery["kind"]) ?? undefined,
        period: (p.get("period") as AuditQuery["period"]) ?? undefined,
        companyId: p.get("companyId") ?? undefined,
      });
    })
  ),
];
// Every role; each call works on the fake session user's own notifications.
/** "Email me about updates" (B15): on by default, kept per fake user. */
const emailUpdatesOff = new Set<string>();
export const emailUpdatesHandlers: HttpHandler[] = [
  http.get(`${API}/me/email-updates`, () => respond(() => ({ enabled: !emailUpdatesOff.has(me()), paused: fakeUpdatesPaused(me()) }))),
  http.patch(`${API}/me/email-updates`, async ({ request }) => {
    const { enabled } = await anyBodyOf(request);
    return respond(() => {
      if (enabled === false) emailUpdatesOff.add(me());
      else emailUpdatesOff.delete(me());
      return { enabled: enabled !== false, paused: fakeUpdatesPaused(me()) };
    });
  }),
];

export const notificationHandlers: HttpHandler[] = [
  http.get(`${API}/notifications`, () => respond(() => fakeGetNotifications(me()))),
  http.post(`${API}/notifications/read-all`, () => respond(() => fakeMarkAllNotificationsRead(me()))),
  http.post(`${API}/notifications/unread`, async ({ request }) => {
    const { ids } = await anyBodyOf(request);
    return respond(() => fakeMarkNotificationsUnread(me(), Array.isArray(ids) ? ids : []));
  }),
  http.patch(`${API}/notifications/:id/read`, ({ params }) => respond(() => fakeMarkNotificationRead(me(), idOf(params)))),
];
// B10 — jobs. The board and a job's page are public; the fixed paths come
// before `/jobs/:id` so they aren't read as an id.
const queryOf = (request: Request) => Object.fromEntries(new URL(request.url).searchParams);
export const jobHandlers: HttpHandler[] = [
  http.get(`${API}/jobs`, ({ request }) => {
    const { q, location, type, page, smart } = queryOf(request);
    return respond(() => {
      const board = fakeGetJobs({ q, location, type: type as never, page: page ? Number(page) : 1 });
      // Meaning search is for a signed-in person; the fake server finds nothing more than the words.
      return smart === "1" && fakeSession() && q ? { ...board, smart: "used" as const, related: [] } : board;
    });
  }),
  http.get(`${API}/jobs/locations`, () => respond(() => fakeGetJobLocations())),
  http.get(`${API}/jobs/mine`, () => respond(() => fakeGetMyJobs(me()))),
  http.get(`${API}/jobs/:id/applications`, ({ params }) => respond(() => fakeGetApplications(me(), idOf(params)))),
  http.get(`${API}/jobs/:id`, ({ params }) => respond(() => fakeGetJob(fakeSession()?.id ?? null, idOf(params)))),
  http.post(`${API}/jobs`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeCreateJob(me(), input as Parameters<typeof fakeCreateJob>[1]), 201);
  }),
  http.patch(`${API}/jobs/:id/close-request`, ({ params }) => respond(() => fakeRequestJobClose(me(), idOf(params)))),
  http.delete(`${API}/jobs/:id/close-request`, ({ params }) => respond(() => fakeCancelJobCloseRequest(me(), idOf(params)))),
  http.patch(`${API}/jobs/:id`, async ({ params, request }) => {
    const { input, stageMoves } = await anyBodyOf(request);
    return respond(() => fakeUpdateJob(me(), idOf(params), input ?? {}, stageMoves ?? {}));
  }),
  http.get(`${API}/admin/jobs`, ({ request }) => {
    const { q, status, ownerId } = queryOf(request);
    return respond(() => fakeGetAllJobs(me(), { q, status: status as never, ownerId }));
  }),
  http.get(`${API}/admin/jobs/:id`, ({ params }) => respond(() => fakeGetJobOverview(me(), idOf(params)))),
  http.patch(`${API}/admin/jobs/:id/close`, async ({ params, request }) => {
    const { choice } = await anyBodyOf(request);
    return respond(() => fakeFinalizeJobClose(me(), idOf(params), choice ?? null));
  }),
];
// B11 — applications: a candidate's own, a job's board, the moves.
// B13a + B13b — search. A word match stands in for "by meaning".
export const searchHandlers: HttpHandler[] = [
  http.get(`${API}/search/jobs`, ({ request }) => {
    const { q, ids } = queryOf(request);
    return respond(() => fakeSearchPaletteJobs(me(), { q, ids }));
  }),
  http.get(`${API}/search/candidates`, ({ request }) => {
    const { q, page } = queryOf(request);
    return respond(() => fakeSearchCandidates(me(), q ?? "", page ? Number(page) : 1));
  }),
  http.get(`${API}/jobs/:id/applications/search`, ({ params, request }) =>
    respond(() => fakeSearchApplicants(me(), idOf(params), queryOf(request).q ?? ""))
  ),
  http.get(`${API}/jobs/:id/similar`, ({ params }) => respond(() => fakeSimilarJobs(fakeSession()?.id ?? null, idOf(params)))),
  http.get(`${API}/me/recommended-jobs`, () => respond(() => fakeRecommendedJobs(me()))),
];
export const applicationHandlers: HttpHandler[] = [
  http.get(`${API}/applications`, () => respond(() => fakeGetRecruiterApplications(me()))),
  http.get(`${API}/applications/mine`, () => respond(() => fakeGetMyApplications(me()))),
  http.post(`${API}/applications`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeApplyToJob(me(), input as Parameters<typeof fakeApplyToJob>[1]), 201);
  }),
  http.get(`${API}/applications/:id/similar-resumes`, ({ params }) => respond(() => fakeGetSimilarResumes(me(), idOf(params)))),
  http.get(`${API}/applications/:id/candidate`, ({ params }) => respond(() => fakeGetCandidateDetails(me(), idOf(params)))),
  http.get(`${API}/applications/:id/evaluations`, ({ params }) => respond(() => fakeGetEvaluations(me(), idOf(params)))),
  http.get(`${API}/applications/:id`, ({ params }) => respond(() => fakeGetApplication(me(), idOf(params)))),
  http.patch(`${API}/applications/:id/stage`, async ({ params, request }) => {
    const body = await anyBodyOf(request);
    return respond(() => fakeUpdateApplicationStage(me(), idOf(params), body as Parameters<typeof fakeUpdateApplicationStage>[2]));
  }),
  http.patch(`${API}/applications/:id/decline`, async ({ params, request }) => {
    const { reason } = await bodyOf(request);
    return respond(() => fakeDeclineOffer(me(), idOf(params), reason));
  }),
  http.patch(`${API}/applications/:id/withdraw`, ({ params }) => respond(() => fakeWithdrawApplication(me(), idOf(params)))),
];
export const evaluationHandlers: HttpHandler[] = [
  http.post(`${API}/evaluations`, async ({ request }) => {
    const input = await anyBodyOf(request);
    return respond(() => fakeAddEvaluation(me(), input as Parameters<typeof fakeAddEvaluation>[1]), 201);
  }),
];
// B12 — analytics: counts only, scoped to the fake session user.
export const analyticsHandlers: HttpHandler[] = [
  http.get(`${API}/analytics/recruiter`, () => respond(() => fakeGetRecruiterAnalytics(me()))),
  http.get(`${API}/analytics/jobs/:id`, ({ params }) => respond(() => fakeGetJobPipelineAnalytics(me(), idOf(params)))),
  http.get(`${API}/analytics/org`, () => respond(() => fakeGetOrgAnalytics(me()))),
];
// B14 — exam results, their imports and reading an exam PDF.
export const examHandlers: HttpHandler[] = [
  http.get(`${API}/jobs/:id/exam-results`, ({ params }) => respond(() => fakeGetExamResults(me(), idOf(params)))),
  http.get(`${API}/jobs/:id/exam-imports`, ({ params }) => respond(() => fakeGetExamImports(me(), idOf(params)))),
  http.post(`${API}/jobs/:id/stages/:stageId/exam-imports`, async ({ params, request }) => {
    const body = await anyBodyOf(request);
    return respond(
      () => fakeCommitExamImport(me(), idOf(params), String(params.stageId), body as Parameters<typeof fakeCommitExamImport>[3]),
      201
    );
  }),
  http.delete(`${API}/jobs/:id/exam-imports/:importId`, ({ params }) =>
    respond(() => fakeRemoveExamImport(me(), idOf(params), String(params.importId)))
  ),
  http.post(`${API}/exam-text`, async ({ request }) => {
    const { key } = await bodyOf(request);
    return respond(() => fakeReadExamPdf(me(), key));
  }),
];

export const handlers: HttpHandler[] = [
  ...authHandlers,
  ...uploadHandlers,
  ...userHandlers,
  ...accessHandlers,
  ...teamHandlers,
  ...companyHandlers,
  ...superadminHandlers,
  ...templateHandlers,
  ...auditHandlers,
  ...notificationHandlers,
  ...emailUpdatesHandlers,
  ...searchHandlers,
  ...jobHandlers,
  ...applicationHandlers,
  ...evaluationHandlers,
  ...analyticsHandlers,
  ...examHandlers,
];
