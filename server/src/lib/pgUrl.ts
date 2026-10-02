// Connection-string helper shared by the app (lib/db.ts) and the seed scripts.
// Kept free of config.ts so tooling can use it without the app's environment.

/**
 * pg treats `sslmode=require` as `verify-full` today and prints a deprecation
 * warning about it on every connection. Asking for `verify-full` explicitly
 * keeps exactly today's behaviour (certificate + hostname checked) without
 * the warning. Neon's URLs come with `sslmode=require`.
 */
export function pgConnectionString(url: string): string {
  return url.replace(/([?&])sslmode=require\b/, "$1sslmode=verify-full");
}
