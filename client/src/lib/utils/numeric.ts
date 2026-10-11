// What a number field accepts while it is typed (rules.md: a numeric field never
// takes letters, a minus or an exponent — not by typing and not by pasting).
// The Zod schemas still decide what is *valid*; this only keeps junk out.

/** int = digits · decimal = digits and one point · money = a salary the way
 *  people write it (6L, 6,00,000, 1.2cr, 50k, ₹) · phone = +91 98765-43210. */
export type NumericKind = "int" | "decimal" | "money" | "phone";

const KEEP: Record<NumericKind, RegExp> = {
  int: /[^0-9]/g,
  decimal: /[^0-9.]/g,
  money: /[^0-9.,lkcr₹\s]/gi,
  phone: /[^0-9+\-()\s]/g,
};

/** `raw` without anything the kind doesn't allow (a second decimal point too). */
export function cleanNumeric(raw: string, kind: NumericKind): string {
  const kept = raw.replace(KEEP[kind], "");
  if (kind === "int" || kind === "phone") return kept;
  const dot = kept.indexOf(".");
  return dot < 0 ? kept : kept.slice(0, dot + 1) + kept.slice(dot + 1).replace(/\./g, "");
}

/** True when a single typed character must be refused (so it never appears). */
export function refusesKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }, kind: NumericKind, current: string): boolean {
  if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return false; // Backspace, arrows, Tab, shortcuts
  if (cleanNumeric(e.key, kind) !== e.key) return true;
  return e.key === "." && kind === "decimal" && current.includes(".");
}

export const inputModeOf = (kind: NumericKind): "numeric" | "decimal" | "tel" =>
  kind === "int" ? "numeric" : kind === "phone" ? "tel" : "decimal";
