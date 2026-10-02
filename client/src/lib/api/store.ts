// The in-memory "database" for the frontend phase.
//
// Seeded once from shared/demo (mockData / mockPlatform — the same rows the
// server's demo seed writes), then mutated by adapter writes so
// changes persist across navigation within a session (apply to a job, drag a
// card, approve a recruiter). Reloading the page resets to seed — exactly the
// behaviour you want for a demo.
//
// Every key below is a TABLE in the backend phase (architecture.md §6) —
// including the lookups and settings, so nothing the rules depend on is
// hard-coded in a component.
//
// Only lib/api/* may touch this module.

import {
  mockApplications,
  mockEvaluations,
  mockExamImports,
  mockExamResults,
  mockJobs,
  mockNotifications,
  mockProfiles,
  mockUsers,
} from "@shared/demo/mockData";
import {
  mockAccessRequests,
  mockAuditLog,
  mockCompanies,
  mockIndustries,
  mockLookups,
  mockPlatformNotifications,
  mockSettings,
  mockTemplates,
} from "@shared/demo/mockPlatform";
import { clone } from "./client";
import type {
  AccessRequest,
  AppNotification,
  ApplicationRecord,
  AuditEntry,
  CandidateProfile,
  Company,
  EmailMessage,
  Evaluation,
  ExamImport,
  ExamResult,
  Industry,
  Job,
  MatchingLookups,
  PipelineTemplate,
  PlatformSettings,
  User,
  VerificationCode,
} from "@shared/types";

interface Db {
  users: User[];
  companies: Company[];
  jobs: Job[];
  applications: ApplicationRecord[];
  evaluations: Evaluation[];
  notifications: AppNotification[];
  profiles: CandidateProfile[];
  /** Exam attempts, keyed by (jobId, stageId, applicationId). */
  examResults: ExamResult[];
  examImports: ExamImport[];
  /** Signups waiting for a reviewer, and company identity changes. */
  accessRequests: AccessRequest[];
  /** One-time email codes (backend: only their hash is stored). */
  verificationCodes: VerificationCode[];
  /** Every email the platform "sent" (the Dev inbox; backend: EmailLog). */
  outbox: EmailMessage[];
  auditLog: AuditEntry[];
  industries: Industry[];
  templates: PipelineTemplate[];
  lookups: MatchingLookups;
  settings: PlatformSettings;
  /** First-login tickets for invited recruiters: ticket → userId. Issued only
   *  after the temporary password was checked. */
  setupTickets: Record<string, { userId: string; expiresAt: string }>;
  /** The hidden super-admin gate's failure counter (backend: a Postgres row,
   *  since serverless functions share no memory). */
  superadminGate: { failures: number; lockedUntil: string | null };
  /** FRONTEND-PHASE ONLY: plain passwords for accounts created in this
   *  session (signed-up users, admin-issued temporary passwords). The
   *  backend stores bcrypt hashes instead. Seeded demo accounts have none. */
  passwords: Record<string, string>;
}

function seed(): Db {
  return {
    users: clone(mockUsers),
    companies: clone(mockCompanies),
    jobs: clone(mockJobs),
    applications: clone(mockApplications),
    evaluations: clone(mockEvaluations),
    notifications: clone([...mockPlatformNotifications, ...mockNotifications]),
    profiles: clone(mockProfiles),
    examResults: clone(mockExamResults),
    examImports: clone(mockExamImports),
    accessRequests: clone(mockAccessRequests),
    verificationCodes: [],
    outbox: [],
    auditLog: clone(mockAuditLog),
    industries: clone(mockIndustries),
    templates: clone(mockTemplates),
    lookups: clone(mockLookups),
    settings: clone(mockSettings),
    setupTickets: {},
    superadminGate: { failures: 0, lockedUntil: null },
    passwords: {},
  };
}

export const db: Db = seed();

/** Put the store back to the seed data (used by the test suites). */
export function resetDb() {
  Object.assign(db, seed());
}
