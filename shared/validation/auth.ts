// Auth rules shared by the client forms and the server routes (phases.md B5).

import { z } from "zod";

/** The same password rule every signup form shows (8+, a number, a symbol). */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (!/[0-9]/.test(password)) return "Add at least one number.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Add at least one symbol.";
  return null;
}

// Postgres text can't hold a NUL (or other control characters worth keeping).
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const clean = (value: string) => !CONTROL.test(value);

/** bcrypt reads at most 72 bytes; the cap also bounds the hashing work. */
const MAX_SECRET = 200;

/** POST /api/auth/login. The email's format is NOT checked here: a malformed
 *  address gets the same "Invalid credentials" as an unknown one. */
export const loginSchema = z.object({
  email: z
    .string({ error: "Enter your email address." })
    .trim()
    .toLowerCase()
    .min(1, "Enter your email address.")
    .max(254, "That email address is too long.")
    .refine(clean, "That email address isn't valid."),
  password: z
    .string({ error: "Enter your password." })
    .min(1, "Enter your password.")
    .max(MAX_SECRET, "That password is too long."),
  /** "Remember me" (B18). false = the cookie ends with the browser; missing = remembered. */
  remember: z.boolean().optional(),
  /** Needed only after three wrong tries (B18) — the server says when. */
  turnstileToken: z.string().max(4000).optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

const ticket = z
  .string({ error: "This setup link has expired." })
  .min(1, "This setup link has expired.")
  .max(200, "This setup link has expired.")
  .refine(clean, "This setup link has expired.");

/** POST /api/auth/setup/resend */
export const setupResendSchema = z.object({ ticket });

/** POST /api/auth/setup — the password's strength is checked by the route
 *  (`passwordProblem`), so the answer names what is missing. */
export const setupSchema = z.object({
  ticket,
  code: z
    .string({ error: "Enter the 6-digit code." })
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code."),
  password: z
    .string({ error: "Choose a password." })
    .min(1, "Choose a password.")
    .max(MAX_SECRET, "That password is too long.")
    .refine(clean, "That password contains characters we can't accept."),
});
export type SetupInput = z.infer<typeof setupSchema>;

/** POST /api/auth/superadmin */
export const gateSchema = z.object({
  passphrase: z.string().min(1).max(MAX_SECRET),
  turnstileToken: z.string().max(4000).optional(),
});

// ------------------------------------------------ passwords (phases.md B17) ---

const emailLike = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .min(1, "Enter your email address.")
  .max(254, "That email address is too long.")
  .refine(clean, "That email address isn't valid.");

const newPassword = z
  .string({ error: "Choose a password." })
  .min(1, "Choose a password.")
  .max(MAX_SECRET, "That password is too long.")
  .refine(clean, "That password contains characters we can't accept.");

/** POST /api/auth/forgot-password — the email's format is not checked: a
 *  malformed address gets the same answer as an unknown one. */
export const forgotPasswordSchema = z.object({ email: emailLike, turnstileToken: z.string().max(4000).optional() });

/** POST /api/auth/reset-password — the password's strength is checked by the
 *  service (`passwordProblem`), so the answer names what is missing. */
export const resetPasswordSchema = z.object({
  email: emailLike,
  code: z
    .string({ error: "Enter the 6-digit code." })
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code."),
  password: newPassword,
  /** The "not a robot" token (checked by the route; the service never sees it). */
  turnstileToken: z.string().max(4000).optional(),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** POST /api/me/password */
export const changePasswordSchema = z.object({
  currentPassword: z
    .string({ error: "Enter your current password." })
    .min(1, "Enter your current password.")
    .max(MAX_SECRET, "That password is too long."),
  newPassword,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
