// Public client configuration from Vite env variables (client/.env — see
// .env.example). Only PUBLIC values belong here: anything in a VITE_
// variable ships inside the browser bundle. Read through functions so tests
// can stub them (vi.stubEnv).

/** Contact address on the Terms and Privacy pages (privacy/grievance). */
export function supportEmail(): string {
  return import.meta.env.VITE_SUPPORT_EMAIL || "support@hirelens.app";
}
