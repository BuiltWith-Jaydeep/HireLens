// Display formatters shared across pages. Pure functions, no side effects.

/** "2 days ago", "just now" — used on job cards and notifications. */
export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const secs = Math.floor((Date.now() - then) / 1000);
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

/** "12 Jun 2026" */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** "12 Jun 2026, 4:30 PM" */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${formatDate(iso)}, ${d.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

/** Compact INR salary range: "₹6L – ₹12L". Salary is optional on a job. */
export function formatSalaryRange(
  min: number | null,
  max: number | null
): string {
  if (min == null && max == null) return "Salary not disclosed";
  if (min == null) return `Up to ${compactINR(max as number)}`;
  if (max == null) return `From ${compactINR(min)}`;
  return `${compactINR(min)} – ${compactINR(max)}`;
}

export function compactINR(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (n >= 10000000) return `₹${trimZero(n / 10000000)}Cr`;
  if (n >= 100000) return `₹${trimZero(n / 100000)}L`;
  if (n >= 1000) return `₹${trimZero(n / 1000)}K`;
  return `₹${n}`;
}

function trimZero(n: number): string {
  return n.toFixed(1).replace(/\.0$/, "");
}

/** "PS" from "Priya Sharma" — avatar fallback. */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Forgiving phone normalization (rules.md 7.6): accept dashes, spaces,
 * parentheses, +91 — store digits only, display grouped.
 */
export function normalizePhone(raw: string): string {
  return raw.replace(/[^\d+]/g, "");
}

export function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) return raw;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/**
 * Forgiving salary parsing (rules.md 7.6): "6,00,000", "₹6L", "600000" all work.
 */
export function parseSalary(raw: string): number | null {
  const s = String(raw).trim().toLowerCase().replace(/[₹,\s]/g, "");
  if (!s) return null;
  const lakh = s.match(/^([\d.]+)l$/);
  if (lakh) return Math.round(Number(lakh[1]) * 100000);
  const cr = s.match(/^([\d.]+)cr$/);
  if (cr) return Math.round(Number(cr[1]) * 10000000);
  const k = s.match(/^([\d.]+)k$/);
  if (k) return Math.round(Number(k[1]) * 1000);
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Levenshtein distance — powers the "did you mean?" search recovery (Rule 4). */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    for (let j = 1; j <= n; j++) {
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = curr;
  }
  return prev[n];
}

/**
 * Best "did you mean" suggestion for a failed search (rules.md Rule 4).
 * Returns null when nothing is close enough to be worth suggesting.
 */
export function didYouMean(query: string, corpus: string[]): string | null {
  const q = query.trim().toLowerCase();
  if (q.length < 3) return null;
  let best: string | null = null;
  let bestScore = Infinity;
  for (const raw of corpus) {
    for (const word of raw.toLowerCase().split(/\s+/)) {
      if (word.length < 3) continue;
      const d = editDistance(q, word);
      if (d < bestScore) {
        bestScore = d;
        best = word;
      }
    }
  }
  // Allow roughly one typo per 4 characters, capped at 3.
  const tolerance = Math.min(3, Math.max(1, Math.floor(q.length / 4)));
  return best && bestScore > 0 && bestScore <= tolerance ? best : null;
}
