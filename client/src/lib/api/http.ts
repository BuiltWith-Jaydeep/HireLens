// The transport: every adapter calls the server through here — the one
// place in the app that calls `fetch`.
//
// Same-origin `/api` everywhere (Vite proxy in dev, Vercel in production); the
// session is an httpOnly cookie, so the browser sends it for us.

import { ApiError, type ApiErrorCode } from "./client";
import { useSessionStore } from "../../stores/sessionStore";

export const NETWORK_ERROR_MESSAGE = "Can't reach the server — check your connection and try again.";
export const SESSION_ENDED_NOTICE = "Your session has ended — please sign in again.";
const GENERIC_ERROR_MESSAGE = "Something went wrong on our side — please try again.";
// A 502 / 503 / 504 without our JSON body: the server is restarting or busy.
const UNAVAILABLE_MESSAGE = "HireLens is temporarily unavailable.";
const UNAVAILABLE_ACTION = "The server is restarting or busy — wait a minute, then try again.";

type Query = Record<string, string | number | boolean | null | undefined>;

export interface HttpOptions {
  query?: Query;
  /** `false` for public calls (login, signup, lookups): their 401 is an
   *  answer for the form, not an ended session. */
  auth?: boolean;
  signal?: AbortSignal;
  /** Let the request finish after the page is gone (a save sent while the
   *  tab is closing). */
  keepalive?: boolean;
}

/** The server's error body (phases.md §1 rule 10). */
interface ErrorBody {
  error?: { message?: string; action?: string; code?: ApiErrorCode; data?: Record<string, string> };
}

function baseUrl(): string {
  return String(import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");
}

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  const qs = params.toString();
  return `${baseUrl()}${path}${qs ? `?${qs}` : ""}`;
}

/** Sends the user to /login with a notice. Registered by the app (it needs the
 *  router); without it the route guards still redirect once the session is gone. */
let goToLogin: ((notice: string) => void) | null = null;

export function setSessionEndedHandler(handler: ((notice: string) => void) | null) {
  goToLogin = handler;
}

function endSession() {
  // Only once, however many requests come back 401 together.
  if (!useSessionStore.getState().user) return;
  goToLogin?.(SESSION_ENDED_NOTICE);
  useSessionStore.getState().signOut(SESSION_ENDED_NOTICE);
}

async function request<T>(method: string, path: string, body: unknown, options: HttpOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      credentials: "include",
      headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: options.signal,
      ...(options.keepalive ? { keepalive: true } : {}),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(NETWORK_ERROR_MESSAGE, 0);
  }

  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined; // not JSON (e.g. a proxy's HTML error page)
  }

  if (!res.ok) {
    if (res.status === 401 && options.auth !== false) endSession();
    const error = (json as ErrorBody | undefined)?.error;
    // No JSON body = the answer came from a proxy / the host, not our server (audit CL-023).
    const unreachable = !error?.message && [502, 503, 504].includes(res.status);
    throw new ApiError(
      error?.message || (unreachable ? UNAVAILABLE_MESSAGE : GENERIC_ERROR_MESSAGE),
      res.status,
      error?.action ?? (unreachable ? UNAVAILABLE_ACTION : undefined),
      { code: error?.code, data: error?.data }
    );
  }
  return json as T;
}

export const http = {
  get: <T>(path: string, options?: HttpOptions) => request<T>("GET", path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: HttpOptions) => request<T>("POST", path, body, options),
  put: <T>(path: string, body?: unknown, options?: HttpOptions) => request<T>("PUT", path, body, options),
  patch: <T>(path: string, body?: unknown, options?: HttpOptions) => request<T>("PATCH", path, body, options),
  delete: <T>(path: string, options?: HttpOptions) => request<T>("DELETE", path, undefined, options),
};
