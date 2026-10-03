// What a file really is, from its first bytes — never from its name or the
// type the browser reported (both are whatever the sender typed).

export type SniffedType = "application/pdf" | "image/png" | "image/jpeg" | "image/webp";

const startsWith = (bytes: Uint8Array, signature: number[], at = 0) =>
  signature.every((byte, i) => bytes[at + i] === byte);

/** The signature must be the very first bytes: junk in front of it is the mark of a polyglot file. */
export function sniffType(bytes: Uint8Array): SniffedType | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp"; // RIFF….WEBP
  return null;
}

/** Why a file was refused — becomes the 422 answer. */
export interface Refusal {
  ok: false;
  message: string;
  action: string;
}

export const refuse = (message: string, action: string): Refusal => ({ ok: false, message, action });
