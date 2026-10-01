// Candidate matching — pure.
//
// Matches parsed rows to applications of ONE job. The caller passes only that
// job's applications, so a row can never be matched across jobs. Strongest
// identifier first:
//   1. HireLens application / candidate ID (from any ID-like column,
//      including a roll-number column whose value equals one of them)
//   2. email
//   3. exact normalised name (case, spacing, punctuation and word order
//      ignored — no fuzzy matching)
// Anything ambiguous is "needs-review" and never auto-assigned: several
// applications fit, the ID and email disagree, or the same candidate appears
// in more than one row of the file.

import type { EligibilityCheck } from "./eligibility.js";
import { nameKey, type ParsedRow } from "./normalize.js";

export interface MatchCandidate {
  applicationId: string;
  candidateId: string;
  name: string;
  email: string;
  stageName: string;
  eligibility: EligibilityCheck;
}

export type MatchStatus = "matched" | "needs-review" | "unmatched";

export interface RowMatch {
  index: number;
  status: MatchStatus;
  applicationId: string | null;
  matchedBy: "id" | "email" | "name" | null;
  /** Needs review: the applications this row could belong to. */
  options: string[];
  reason: string | null;
}

export function matchRows(rows: ParsedRow[], candidates: MatchCandidate[]): RowMatch[] {
  const byId = new Map<string, MatchCandidate[]>();
  const byEmail = new Map<string, MatchCandidate[]>();
  const byName = new Map<string, MatchCandidate[]>();
  const push = (m: Map<string, MatchCandidate[]>, k: string, c: MatchCandidate) => {
    if (!k) return;
    const list = m.get(k) ?? [];
    if (!list.includes(c)) list.push(c);
    m.set(k, list);
  };
  for (const c of candidates) {
    push(byId, c.applicationId.toLowerCase(), c);
    push(byId, c.candidateId.toLowerCase(), c);
    push(byEmail, c.email.toLowerCase(), c);
    push(byName, nameKey(c.name), c);
  }

  const first = rows.map((row): RowMatch => {
    const base = { index: row.index, applicationId: null, matchedBy: null, options: [], reason: null };
    const idHits = unique(row.ids.flatMap((id) => byId.get(id.toLowerCase()) ?? []));
    const emailHits = row.email ? (byEmail.get(row.email) ?? []) : [];
    const nameHits = row.name ? (byName.get(nameKey(row.name)) ?? []) : [];

    let hits: MatchCandidate[];
    let by: RowMatch["matchedBy"];
    if (idHits.length) {
      hits = idHits;
      by = "id";
    } else if (emailHits.length) {
      hits = emailHits;
      by = "email";
    } else {
      hits = nameHits;
      by = "name";
    }

    if (!hits.length) {
      return {
        ...base,
        status: "unmatched",
        reason: row.ids.length || row.email
          ? "No applicant of this job has this ID or email."
          : "No applicant of this job has this exact name.",
      };
    }
    if (hits.length > 1) {
      return {
        ...base,
        status: "needs-review",
        options: hits.map((h) => h.applicationId),
        reason: `${hits.length} applicants of this job match this ${by === "name" ? "name" : by === "email" ? "email" : "ID"} — choose one.`,
      };
    }

    const hit = hits[0]!;
    // A strong identifier that disagrees with a weaker one is a red flag.
    if (by === "id" && emailHits.length && !emailHits.includes(hit)) {
      return {
        ...base,
        status: "needs-review",
        options: unique([hit, ...emailHits]).map((h) => h.applicationId),
        reason: "The ID and the email point to different applicants.",
      };
    }
    if (!hit.eligibility.ok) {
      return { ...base, status: "unmatched", applicationId: null, matchedBy: by, reason: hit.eligibility.reason };
    }
    return { ...base, status: "matched", applicationId: hit.applicationId, matchedBy: by };
  });

  // The same applicant in more than one row → every one of those rows needs
  // review; the recruiter keeps one.
  const rowsFor = new Map<string, number[]>();
  for (const m of first) {
    if (m.status === "matched" && m.applicationId) {
      rowsFor.set(m.applicationId, [...(rowsFor.get(m.applicationId) ?? []), m.index]);
    }
  }
  const rowNo = new Map(rows.map((r) => [r.index, r.rowNumber]));
  return first.map((m) => {
    const dup = m.applicationId ? rowsFor.get(m.applicationId) : undefined;
    if (!dup || dup.length < 2) return m;
    return {
      ...m,
      status: "needs-review",
      options: [m.applicationId!],
      applicationId: null,
      reason: `The same applicant appears in rows ${dup.map((i) => rowNo.get(i)).join(", ")} — keep one row.`,
    };
  });
}

function unique<T>(list: T[]): T[] {
  return [...new Set(list)];
}
