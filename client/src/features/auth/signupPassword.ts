// The password a person just typed at signup (or login), held in this tab's
// memory only so the verify-email page doesn't ask for it again straight away
// (audit GA-001: the emailed code alone never signs anyone in — the password is
// the second proof). Never written to storage, router state or the URL: a
// reload, a new tab or the link in the email starts empty, and the page then
// shows its password field.

let held: { email: string; password: string } | null = null;

export function holdSignupPassword(email: string, password: string): void {
  held = { email: email.trim().toLowerCase(), password };
}

/** The held password for this email, or "" when there is none. */
export function heldSignupPassword(email: string): string {
  return held && held.email === email.trim().toLowerCase() ? held.password : "";
}

export function forgetSignupPassword(): void {
  held = null;
}
