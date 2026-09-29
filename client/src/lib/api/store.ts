// The in-memory "database" for the frontend phase.
//
// Seeded once from mockData, then mutated by adapter writes so changes persist
// across navigation within a session (apply to a job, drag a card, add an
// evaluation, create a recruiter). Reloading the page resets to seed — exactly
// the behaviour you want for a demo.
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
} from "./mockData";
import { clone } from "./client";
import type {
  AppNotification,
  ApplicationRecord,
  CandidateProfile,
  Evaluation,
  ExamImport,
  ExamResult,
  Job,
  User,
} from "../../types";

interface Db {
  users: User[];
  jobs: Job[];
  applications: ApplicationRecord[];
  evaluations: Evaluation[];
  notifications: AppNotification[];
  profiles: CandidateProfile[];
  /** Exam attempts, keyed by (jobId, stageId, applicationId). */
  examResults: ExamResult[];
  examImports: ExamImport[];
  /** FRONTEND-PHASE ONLY: plain passwords for accounts created in this
   *  session (signed-up candidates, admin-issued temporary passwords). The
   *  backend stores bcrypt hashes instead. Seeded demo accounts have none. */
  passwords: Record<string, string>;
}

function seed(): Db {
  return {
    users: clone(mockUsers),
    jobs: clone(mockJobs),
    applications: clone(mockApplications),
    evaluations: clone(mockEvaluations),
    notifications: clone(mockNotifications),
    profiles: clone(mockProfiles),
    examResults: clone(mockExamResults),
    examImports: clone(mockExamImports),
    passwords: {},
  };
}

export const db: Db = seed();

/** Put the store back to the seed data (used by the test suites). */
export function resetDb() {
  Object.assign(db, seed());
}
