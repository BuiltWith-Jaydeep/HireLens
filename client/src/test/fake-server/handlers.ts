// The fake server's routes, one list per domain (phases.md §3). Each list is
// filled in the phase that switches that domain to HTTP: the handler calls the
// mock function with requireFakeSession() as the actor and answers through
// respond().

import { http, HttpResponse, type HttpHandler } from "msw";
import { API } from "./api";
import {
  fakeAccountStatus,
  fakeCompleteSetup,
  fakeCurrentUser,
  fakeResendSetupCode,
  fakeSignIn,
  fakeUnlockSuperAdmin,
} from "./auth";
import { respond } from "./respond";
import { requireFakeSession, setFakeSession } from "./session";

type Body = Record<string, string>;
const bodyOf = async (request: Request) => ((await request.json().catch(() => ({}))) ?? {}) as Body;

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
  http.post(`${API}/auth/superadmin`, async ({ request }) => {
    const { passphrase } = await bodyOf(request);
    return respond(() => startSession(fakeUnlockSuperAdmin(passphrase)));
  }),
];
export const uploadHandlers: HttpHandler[] = []; // B6
// B5 (account status) · B6 · B9 · B13
export const userHandlers: HttpHandler[] = [
  http.get(`${API}/me/account-status`, () => respond(() => ({ status: fakeAccountStatus(requireFakeSession().id) }))),
];
export const accessHandlers: HttpHandler[] = []; // B8
export const companyHandlers: HttpHandler[] = []; // B8
export const superadminHandlers: HttpHandler[] = []; // B8
export const templateHandlers: HttpHandler[] = []; // B8
export const auditHandlers: HttpHandler[] = []; // B8
export const notificationHandlers: HttpHandler[] = []; // B8
export const jobHandlers: HttpHandler[] = []; // B10
export const applicationHandlers: HttpHandler[] = []; // B11
export const evaluationHandlers: HttpHandler[] = []; // B11
export const analyticsHandlers: HttpHandler[] = []; // B12
export const examHandlers: HttpHandler[] = []; // B14

export const handlers: HttpHandler[] = [
  ...authHandlers,
  ...uploadHandlers,
  ...userHandlers,
  ...accessHandlers,
  ...companyHandlers,
  ...superadminHandlers,
  ...templateHandlers,
  ...auditHandlers,
  ...notificationHandlers,
  ...jobHandlers,
  ...applicationHandlers,
  ...evaluationHandlers,
  ...analyticsHandlers,
  ...examHandlers,
];
