// The fake server's routes, one list per domain (phases.md §3). Each list is
// filled in the phase that switches that domain to HTTP: the handler calls the
// existing mock function with requireFakeSession() as the actor and answers
// through respond(). Empty until B5 — nothing is switched yet.

import type { HttpHandler } from "msw";

export const authHandlers: HttpHandler[] = []; // B5, B7, B8
export const uploadHandlers: HttpHandler[] = []; // B6
export const userHandlers: HttpHandler[] = []; // B5, B6, B9, B13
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
