// Form drafts (Phase 3): typed work kept in this browser so a failed save, a
// reload or a closed tab doesn't lose it. localStorage, one entry per person and
// form, 7 days at most, wiped on sign-out. Never passwords, codes or tokens:
// those keys are dropped even if a caller passes them. Every access is wrapped:
// private windows and blocked storage just mean "no draft".

const PREFIX = "hl-draft:";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SENSITIVE = /pass(word)?|code|token|secret|otp|pin\b/i;

const storageKey = (userId: string, key: string) => `${PREFIX}${userId}:${key}`;

/** Drop sensitive keys (any depth) from a value before it is stored. */
export function stripSensitive<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripSensitive) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!SENSITIVE.test(k)) out[k] = stripSensitive(v);
    }
    return out as T;
  }
  return value;
}

export function readDraft<T>(userId: string, key: string): T | null {
  try {
    const raw = localStorage.getItem(storageKey(userId, key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; value?: T };
    if (typeof parsed.savedAt !== "number" || Date.now() - parsed.savedAt > MAX_AGE_MS || parsed.value === undefined) {
      localStorage.removeItem(storageKey(userId, key));
      return null;
    }
    return parsed.value;
  } catch {
    return null;
  }
}

export function writeDraft<T>(userId: string, key: string, value: T): void {
  try {
    localStorage.setItem(storageKey(userId, key), JSON.stringify({ savedAt: Date.now(), value: stripSensitive(value) }));
  } catch {
    // Storage full or blocked: no draft, the form still works.
  }
}

export function removeDraft(userId: string, key: string): void {
  try {
    localStorage.removeItem(storageKey(userId, key));
  } catch {
    // Nothing to remove.
  }
}

/** Forget every draft in this browser (sign-out, an ended session). */
export function clearDrafts(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Nothing to clear.
  }
}
