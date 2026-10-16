// Error reporting to Sentry (phases.md B19 step 8). Only a deployment with
// SENTRY_DSN set reports; local runs and the tests never start the SDK.
//
// What is sent: unexpected errors only — a 500, a background task or a daily
// sweep step that failed, and a crash the process didn't catch. Each is
// scrubbed the same way as the log line of a 500 (audit GE-014): no request,
// no user, no local variables, the message cut to its first line with email
// addresses masked. The method, path and request id go along as tags.
import * as Sentry from "@sentry/node";
import type { ErrorEvent } from "@sentry/node";
import { waitUntil } from "@vercel/functions";
import { config } from "../config.js";

let started = false;

const EMAIL = /[^\s@"'()<>]+@[^\s@"'()<>]+/g;
const scrubText = (text: string) => (text.split("\n")[0] ?? "").replace(EMAIL, "<email>").slice(0, 300);

/** The last word on every report: drop or mask anything personal. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  delete event.request;
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
  }
  delete event.breadcrumbs;
  return event;
}

/** Called once from the Vercel entry (api/index.ts). */
export function startMonitoring(): void {
  if (started || !config.sentryDsn || config.isTest) return;
  started = true;
  Sentry.init({
    dsn: config.sentryDsn,
    // "production" / "preview" on Vercel.
    environment: config.deployEnv,
    // The API is one bundled file: the runtime module hooks have nothing to hook.
    enableRuntimeChannelInjection: false,
    // Errors only — no tracing, no automatic request data. The two process
    // handlers catch what nothing else did.
    defaultIntegrations: false,
    integrations: [
      Sentry.onUncaughtExceptionIntegration(),
      Sentry.onUnhandledRejectionIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
    ],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    beforeSend: scrubEvent,
  });
}

/**
 * An unexpected error, with where it happened (`{ route: "POST /api/x" }`,
 * `{ sweep: "uploads" }`). Sent in the background: on Vercel `waitUntil`
 * keeps the function alive until it has gone.
 */
export function reportError(err: unknown, tags: Record<string, string> = {}): void {
  if (!started) return;
  Sentry.captureException(err, { tags });
  waitUntil(Sentry.flush(2000).catch(() => false));
}
