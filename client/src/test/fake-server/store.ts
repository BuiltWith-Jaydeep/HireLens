// The fake server's in-memory "database" — TEST ONLY (phases.md B16: the app
// bundle holds no mock code; `bun run build` fails if it does).
//
// Seeded from shared/demo (mockData / mockPlatform — the same rows the
// server's demo seed writes), then changed by the fake server's functions.
// `resetDb()` puts the seed back before every test (src/test/setup.ts).
//
// Every key below is a TABLE on the real server (architecture.md §6).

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
import type {
  AccessRequest,
  AppNotification,
  ApplicationRecord,
  AuditEntry,
  CandidateProfile,
  CodePurpose,
  Company,
  EmailKind,
  Evaluation,
  ExamImport,
  ExamResult,
  Industry,
  Job,
  MatchingLookups,
  PipelineTemplate,
  PlatformSettings,
  User,
} from "@shared/types";

/** Deep clone so callers can never change the store by reference. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Id generator for rows created during a test. */
let seq = 0;
export function nextId(prefix: string) {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}${seq}`;
}

/** An email the fake server "sent" (the real server: an EmailLog row). */
export interface EmailMessage {
  id: string;
  to: string;
  subject: string;
  text: string;
  kind: EmailKind;
  createdAt: string;
}

/** A 6-digit one-time code, kept readable so a test can enter it (the real
 *  server stores only its hash). */
export interface VerificationCode {
  id: string;
  userId: string;
  email: string;
  purpose: CodePurpose;
  code: string;
  expiresAt: string;
  attempts: number;
  sentAt: string;
  usedAt: string | null;
}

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
  /** Every email the fake server "sent" (the real server: EmailLog). */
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
  /** Plain passwords of accounts created during a test (signed-up users,
   *  admin-issued temporary passwords). The real server stores bcrypt
   *  hashes. Seeded demo accounts have none. */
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

/** Put the store back to the seed data (before every test). */
export function resetDb() {
  Object.assign(db, seed());
}
