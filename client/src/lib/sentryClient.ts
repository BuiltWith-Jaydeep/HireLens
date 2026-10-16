// The only parts of the Sentry SDK the app uses. monitoring.ts loads this file
// on demand; naming the three functions (not `import * as`) lets the build
// leave the rest of the SDK — session replay, feedback — out of the download.
export { breadcrumbsIntegration, captureException, init } from "@sentry/browser";
