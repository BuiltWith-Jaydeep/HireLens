// Vercel Web Analytics + Speed Insights (visit counts and page speed).
//
// Only a real production build sends anything: dev and the tests never load
// the scripts. Like Sentry (lib/monitoring.ts) they are downloaded AFTER the
// first page has started, so they never slow the landing page. Both are
// cookie-free and talk only to this site's own /_vercel/... paths, so the
// content security policy needs no change.
//
// What leaves the browser is scrubbed the same way as an error report: no
// query string, no fragment, and the token of an /email/<token> link hidden.

import { scrubUrl } from "./monitoring";

export function startAnalytics(): void {
  if (!import.meta.env.PROD) return;

  void import("@vercel/analytics")
    .then(({ inject }) => inject({ beforeSend: (event) => ({ ...event, url: scrubUrl(event.url) }) }))
    .catch(() => {});

  void import("@vercel/speed-insights")
    .then(({ injectSpeedInsights }) =>
      injectSpeedInsights({ beforeSend: (data) => ({ ...data, url: scrubUrl(data.url) }) }),
    )
    .catch(() => {});
}
