// "Did you mean?" for a search that found nothing (rules.md Rule 4). Shared:
// the public job board's suggestion is computed on the server since the board
// became paged (phases.md B10), and the client keeps using the same function.

/** Edit distance where swapping two neighbouring letters ("nusre" → "nurse") costs one. */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let older: number[] = [];
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    for (let j = 1; j <= n; j++) {
      let d = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, older[j - 2]! + 1);
      curr[j] = d;
    }
    older = prev;
    prev = curr;
  }
  return prev[n]!;
}

/**
 * Best "did you mean" suggestion for a failed search. Returns null when
 * nothing is close enough to be worth suggesting.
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
