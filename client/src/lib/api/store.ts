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
  mockJobs,
  mockNotifications,
  mockProfiles,
  mockUsers,
} from "./mockData";
import { clone } from "./client";
import type {
  AppNotification,
  Application,
  CandidateProfile,
  Evaluation,
  Job,
  User,
} from "../../types";

interface Db {
  users: User[];
  jobs: Job[];
  applications: Application[];
  evaluations: Evaluation[];
  notifications: AppNotification[];
  profiles: CandidateProfile[];
}

export const db: Db = {
  users: clone(mockUsers),
  jobs: clone(mockJobs),
  applications: clone(mockApplications),
  evaluations: clone(mockEvaluations),
  notifications: clone(mockNotifications),
  profiles: clone(mockProfiles),
};
