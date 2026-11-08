// Error reporting to Sentry (phases.md B19 step 8). Only a real build with
// VITE_SENTRY_DSN set reports; dev and the tests never load the SDK.
//
// The SDK is downloaded AFTER the first page has started (a dynamic import),
// so it never slows the landing page. Errors from before it arrives are still
// caught: reportError() waits for it, and the SDK's own window handlers pick
// up anything uncaught from then on.
//
// What leaves the browser is scrubbed (privacy notice: no personal data in
// error reports): no cookies, no user, no click trail, emails
// masked, query strings dropped, the token of an /email/<token> link hidden.

import type { Breadcrumb, ErrorEvent } from "@sentry/browser";
import { isChunkLoadError } from "../components/ui/chunkError";

type SentryModule = typeof import("./sentryClient");

let sentry: Promise<SentryModule | null> | null = null;

const EMAIL = /[^\s@"'()<>]+@[^\s@"'()<>]+/g;

/** A URL with no query string, no fragment and no emailed-link token. */
export function scrubUrl(url: string): string {
  return url
    .replace(/[?#].*$/, "")
    .replace(/\/email\/[^/]+/, "/email/<token>")
    .replace(EMAIL, "<email>");
}

const scrubText = (text: string) => text.replace(EMAIL, "<email>");

/** The last word on every report: drop or mask anything personal. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  if (event.request) {
    event.request = { url: event.request.url ? scrubUrl(event.request.url) : undefined };
  }
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
  }
  event.breadcrumbs = event.breadcrumbs?.map(scrubBreadcrumb);
  return event;
}

function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb {
  const data = crumb.data && { ...crumb.data };
  for (const key of ["url", "from", "to"]) {
    if (data && typeof data[key] === "string") data[key] = scrubUrl(data[key]);
  }
  return { ...crumb, message: crumb.message && scrubText(crumb.message), data };
}

/** Called once from main.tsx. */
export function startMonitoring(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn || !import.meta.env.PROD || sentry) return;
  sentry = import("./sentryClient")
    .then((Sentry) => {
      Sentry.init({
        dsn,
        // "production" or "preview" — set by scripts/vercel-build.mjs from VERCEL_ENV.
        environment: import.meta.env.VITE_APP_ENV || "production",
        // v11 collects most of these by default: switch every one off.
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
          stackFrameVariables: false,
        },
        // No click trail (it can name what was clicked); page changes and API calls stay, scrubbed.
        integrations: [Sentry.breadcrumbsIntegration({ dom: false })],
        // Vercel's own feedback toolbar (/_next-live/…) is not our code (NODE-EXPRESS-3, 2026-11-02).
        denyUrls: [/\/_next-live\//],
        // A page whose code was replaced by a deploy reloads itself: not a bug.
        beforeSend: (event, hint) => (isChunkLoadError(hint.originalException) ? null : scrubEvent(event)),
        beforeBreadcrumb: scrubBreadcrumb,
      });
      return Sentry;
    })
    .catch(() => null);
}

/** A caught error worth knowing about (the error boundary's crashes). */
export function reportError(error: unknown, extra?: Record<string, unknown>): void {
  void sentry?.then((Sentry) => Sentry?.captureException(error, extra && { extra }));
}
