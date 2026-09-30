// Public client configuration from Vite env variables (client/.env — see
// .env.example). Only PUBLIC values belong here: anything in a VITE_
// variable ships inside the browser bundle. Read through functions so tests
// can stub them (vi.stubEnv).

/** Contact address on the Terms and Privacy pages (privacy/grievance). */
export function supportEmail(): string {
  return import.meta.env.VITE_SUPPORT_EMAIL || "support@hirelens.app";
}

/** SHA-256 (hex) of the hidden super-admin passphrase. Frontend phase only:
 *  the backend phase checks a bcrypt hash in server/.env instead. Empty =
 *  the gate never opens. */
export function superadminPassphraseHash(): string {
  return String(import.meta.env.VITE_SUPERADMIN_PASSPHRASE_SHA256 || "").trim().toLowerCase();
}

/** The app talks to the in-memory mock API (no backend yet), so the Dev
 *  inbox shows the emails the backend would send. */
export const IS_MOCK_API = true;
