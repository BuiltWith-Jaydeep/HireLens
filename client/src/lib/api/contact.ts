// POST /api/contact — the public contact form (Phase 9). No session.
import type { ContactBody } from "@shared/validation/contact.js";
import { http } from "./http";

export type ContactInput = Omit<ContactBody, "website"> & { website?: string };

export async function sendContactMessage(input: ContactInput): Promise<void> {
  await http.post<{ ok: true }>("/contact", input, { auth: false });
}
