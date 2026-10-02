// Transition bridge (phases.md §3) — DEV APP ONLY, deleted in B16.
//
// While some domains still run on the in-app mock, a user who exists only in
// Postgres (e.g. a recruiter approved for real) is unknown to the mock `db`.
// After login / session restore (wired in B5) the signed-in user and their
// company are copied in, so a still-mocked domain recognises them.

import type { Company, User } from "@shared/types";
import { clone } from "./client";
import { db } from "./store";

function upsert<T extends { id: string }>(rows: T[], row: T) {
  const i = rows.findIndex((r) => r.id === row.id);
  if (i === -1) rows.push(clone(row));
  else rows[i] = clone(row);
}

export function bridgeSession(user: User, company: Company | null): void {
  // Tests run on the fake server, where every user already exists.
  if (import.meta.env.MODE === "test") return;
  if (company) upsert(db.companies, company);
  upsert(db.users, user);
}
