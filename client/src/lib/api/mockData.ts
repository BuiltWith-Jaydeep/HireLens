// All seed arrays live here (architecture.md §4).
//
// NEVER import this file from a page or component — always go through the
// adapter functions in lib/api/*. That boundary is what lets the real backend
// slot in later without touching a single page (rules.md Part A).
//
// The data is deliberately realistic and plentiful so no screen looks empty
// during a demo/viva (rules.md: "Seed realistic demo data").

import type {
  AppNotification,
  Application,
  CandidateProfile,
  Evaluation,
  Job,
  Stage,
  User,
} from "../../types";

/** Dates are generated relative to "now" so the demo never looks stale. */
const DAY = 86400000;
const now = Date.now();
export const daysAgo = (n: number) => new Date(now - n * DAY).toISOString();

// ---------------------------------------------------------------- users -----

export const mockUsers: User[] = [
  {
    id: "u-admin-1",
    name: "Neha Kapoor",
    email: "neha@hirelens.com",
    role: "admin",
    status: "active",
    createdAt: daysAgo(220),
  },
  {
    id: "u-rec-1",
    name: "Amit Verma",
    email: "amit@hirelens.com",
    role: "recruiter",
    status: "active",
    createdAt: daysAgo(150),
  },
  {
    id: "u-rec-2",
    name: "Sara Iyer",
    email: "sara@hirelens.com",
    role: "recruiter",
    status: "active",
    createdAt: daysAgo(96),
  },
  {
    id: "u-rec-3",
    name: "Rajesh Nair",
    email: "rajesh@hirelens.com",
    role: "recruiter",
    status: "invited",
    createdAt: daysAgo(4),
  },
  {
    id: "u-cand-1",
    name: "Priya Sharma",
    email: "priya@example.com",
    role: "candidate",
    status: "active",
    createdAt: daysAgo(40),
  },
  {
    id: "u-cand-2",
    name: "Rohan Mehta",
    email: "rohan@example.com",
    role: "candidate",
    status: "active",
    createdAt: daysAgo(38),
  },
  {
    id: "u-cand-3",
    name: "Ananya Rao",
    email: "ananya@example.com",
    role: "candidate",
    status: "active",
    createdAt: daysAgo(31),
  },
  {
    id: "u-cand-4",
    name: "Vikram Singh",
    email: "vikram@example.com",
    role: "candidate",
    status: "active",
    createdAt: daysAgo(27),
  },
  {
    id: "u-cand-5",
    name: "Meera Joshi",
    email: "meera@example.com",
    role: "candidate",
    status: "active",
    createdAt: daysAgo(21),
  },
  {
    id: "u-cand-6",
    name: "Arjun Desai",
    email: "arjun@example.com",
    role: "candidate",
    status: "active",
    createdAt: daysAgo(16),
  },
  {
    id: "u-cand-7",
    name: "Kavya Menon",
    email: "kavya@example.com",
    role: "candidate",
    status: "active",
    createdAt: daysAgo(12),
  },
  {
    id: "u-cand-8",
    name: "Dev Patel",
    email: "dev@example.com",
    role: "candidate",
    status: "disabled",
    createdAt: daysAgo(9),
  },
];

// ----------------------------------------------------------------- jobs -----

export const mockJobs: Job[] = [
  {
    id: "job-1",
    title: "Frontend Intern",
    company: "HireLens",
    description:
      "Join our product team to build the interfaces thousands of recruiters use every day. You will work directly with the design and engineering leads on real, shipping features — not throwaway side projects. This is a hands-on internship with a clear path to a full-time offer.",
    responsibilities: [
      "Build and ship React components against Figma designs",
      "Write accessible, responsive markup that works on every screen size",
      "Participate in code reviews and weekly product demos",
      "Fix bugs reported by our support team",
    ],
    requirements: [
      "Comfortable with JavaScript and at least one component framework",
      "Understands HTML semantics and CSS layout (flexbox/grid)",
      "Currently pursuing or recently completed a degree in CS or related",
      "Bonus: TypeScript, Git, or any published side project",
    ],
    location: "Bengaluru, India",
    type: "internship",
    salaryMin: 300000,
    salaryMax: 480000,
    status: "published",
    postedByRecruiterId: "u-rec-1",
    createdAt: daysAgo(18),
  },
  {
    id: "job-2",
    title: "Senior React Engineer",
    company: "HireLens",
    description:
      "We are looking for an experienced frontend engineer to own our candidate-facing product surface. You will set the technical direction for our React codebase, mentor two junior engineers, and have real influence over what we build next.",
    responsibilities: [
      "Own the architecture of the candidate-facing application",
      "Mentor junior engineers through code review and pairing",
      "Drive performance and accessibility improvements end to end",
      "Partner with design on feasibility and scope",
    ],
    requirements: [
      "4+ years building production React applications",
      "Strong TypeScript and modern state-management experience",
      "Track record of shipping user-facing features at scale",
      "Clear written communication — we are async-first",
    ],
    location: "Remote (India)",
    type: "full-time",
    salaryMin: 2400000,
    salaryMax: 3600000,
    status: "published",
    postedByRecruiterId: "u-rec-1",
    createdAt: daysAgo(12),
  },
  {
    id: "job-3",
    title: "Product Designer",
    company: "HireLens",
    description:
      "Shape how hiring feels. You will own end-to-end design for major surfaces of HireLens — from first sketch through to shipped pixels — working alongside a small, senior team that takes craft seriously.",
    responsibilities: [
      "Own end-to-end design for major product surfaces",
      "Maintain and extend our design system",
      "Run usability sessions with real recruiters",
      "Prototype interactions before they reach engineering",
    ],
    requirements: [
      "3+ years of product design experience with a strong portfolio",
      "Fluent in Figma, including components and auto-layout",
      "Able to reason about systems, not just screens",
    ],
    location: "Mumbai, India",
    type: "full-time",
    salaryMin: 1600000,
    salaryMax: 2400000,
    status: "published",
    postedByRecruiterId: "u-rec-2",
    createdAt: daysAgo(9),
  },
  {
    id: "job-4",
    title: "Backend Engineer (Node.js)",
    company: "HireLens",
    description:
      "Build the APIs and data model behind our hiring pipeline. Postgres, Prisma, and Express, with real ownership of schema decisions and a strong emphasis on correctness and clear error handling.",
    responsibilities: [
      "Design and implement REST APIs with Express and Prisma",
      "Model relational data in PostgreSQL and write migrations",
      "Add observability and meaningful error handling",
      "Review code and uphold the team's testing standards",
    ],
    requirements: [
      "3+ years with Node.js in production",
      "Solid SQL and relational modelling fundamentals",
      "Experience with authentication and role-based access control",
    ],
    location: "Pune, India",
    type: "full-time",
    salaryMin: 1800000,
    salaryMax: 2800000,
    status: "published",
    postedByRecruiterId: "u-rec-2",
    createdAt: daysAgo(6),
  },
  {
    id: "job-5",
    title: "QA Engineer",
    company: "HireLens",
    description:
      "Own quality across the HireLens product. You will build our automated test suite from the ground up and act as the last line of defence before every release.",
    responsibilities: [
      "Write and maintain end-to-end tests with Playwright",
      "Own the release regression checklist",
      "Triage incoming bug reports and reproduce issues",
    ],
    requirements: [
      "2+ years in a QA or SDET role",
      "Comfortable scripting in JavaScript or Python",
      "Sharp eye for edge cases and unclear requirements",
    ],
    location: "Remote (India)",
    type: "contract",
    salaryMin: 900000,
    salaryMax: 1400000,
    status: "published",
    postedByRecruiterId: "u-rec-1",
    createdAt: daysAgo(4),
  },
  {
    id: "job-6",
    title: "Technical Writer",
    company: "HireLens",
    description:
      "Make our product understandable. You will write the documentation, in-app guidance, and release notes that help recruiters get value from HireLens on day one.",
    responsibilities: [
      "Write and maintain product documentation",
      "Draft in-app microcopy alongside design",
      "Publish release notes each sprint",
    ],
    requirements: [
      "2+ years writing for a technical audience",
      "Excellent written English and a portfolio of published work",
    ],
    location: "Remote (India)",
    type: "part-time",
    salaryMin: 600000,
    salaryMax: 900000,
    status: "draft",
    postedByRecruiterId: "u-rec-1",
    createdAt: daysAgo(2),
  },
  {
    id: "job-7",
    title: "Data Analyst",
    company: "HireLens",
    description:
      "Turn our hiring data into decisions. You will build the dashboards that tell our customers which parts of their pipeline are working — and which are quietly losing candidates.",
    responsibilities: [
      "Build and maintain analytics dashboards",
      "Write SQL against our reporting replica",
      "Present findings to product and leadership",
    ],
    requirements: [
      "2+ years in an analytics role",
      "Strong SQL; comfort with a BI tool",
    ],
    location: "Hyderabad, India",
    type: "full-time",
    salaryMin: 1200000,
    salaryMax: 1900000,
    status: "closed",
    postedByRecruiterId: "u-rec-2",
    createdAt: daysAgo(60),
  },
];

// --------------------------------------------------------- applications -----

/** Build the stage timeline implied by a target stage, with realistic dates. */
function buildTimeline(stage: Stage, appliedDaysAgo: number) {
  const path: Stage[] = ["applied", "screening", "interview", "offer"];
  const idx = path.indexOf(stage);
  const reached =
    stage === "rejected" || stage === "hired"
      ? path.slice(0, Math.max(1, path.length - 1))
      : path.slice(0, idx + 1);

  const events = reached.map((s, i) => ({
    stage: s,
    at: daysAgo(Math.max(0, appliedDaysAgo - i * 3)),
    label:
      s === "applied" ? "Application submitted" : `Moved to ${cap(s)}`,
  }));

  if (stage === "hired" || stage === "rejected") {
    events.push({
      stage,
      at: daysAgo(Math.max(0, appliedDaysAgo - reached.length * 3)),
      label: stage === "hired" ? "Offer accepted — hired" : "Application closed",
    });
  }
  return events;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface Seed {
  id: string;
  jobId: string;
  candidateId: string;
  stage: Stage;
  days: number;
  score?: number;
}

const applicationSeeds: Seed[] = [
  // Frontend Intern (job-1) — the demo board, deliberately well populated.
  { id: "app-1", jobId: "job-1", candidateId: "u-cand-1", stage: "screening", days: 14, score: 8 },
  { id: "app-2", jobId: "job-1", candidateId: "u-cand-2", stage: "applied", days: 12 },
  { id: "app-3", jobId: "job-1", candidateId: "u-cand-3", stage: "interview", days: 16, score: 9 },
  { id: "app-4", jobId: "job-1", candidateId: "u-cand-4", stage: "applied", days: 8 },
  { id: "app-5", jobId: "job-1", candidateId: "u-cand-5", stage: "offer", days: 17, score: 9 },
  { id: "app-6", jobId: "job-1", candidateId: "u-cand-6", stage: "rejected", days: 15, score: 4 },
  { id: "app-7", jobId: "job-1", candidateId: "u-cand-7", stage: "hired", days: 18, score: 10 },
  { id: "app-8", jobId: "job-1", candidateId: "u-cand-8", stage: "screening", days: 7, score: 6 },
  // Senior React Engineer (job-2)
  { id: "app-9", jobId: "job-2", candidateId: "u-cand-1", stage: "applied", days: 6 },
  { id: "app-10", jobId: "job-2", candidateId: "u-cand-3", stage: "screening", days: 9, score: 7 },
  { id: "app-11", jobId: "job-2", candidateId: "u-cand-5", stage: "interview", days: 11, score: 8 },
  { id: "app-12", jobId: "job-2", candidateId: "u-cand-2", stage: "rejected", days: 10, score: 3 },
  // Product Designer (job-3)
  { id: "app-13", jobId: "job-3", candidateId: "u-cand-4", stage: "applied", days: 5 },
  { id: "app-14", jobId: "job-3", candidateId: "u-cand-7", stage: "screening", days: 7, score: 7 },
  // Backend Engineer (job-4)
  { id: "app-15", jobId: "job-4", candidateId: "u-cand-6", stage: "interview", days: 5, score: 8 },
  { id: "app-16", jobId: "job-4", candidateId: "u-cand-2", stage: "applied", days: 3 },
  { id: "app-17", jobId: "job-4", candidateId: "u-cand-3", stage: "offer", days: 6, score: 9 },
  // QA Engineer (job-5)
  { id: "app-18", jobId: "job-5", candidateId: "u-cand-5", stage: "applied", days: 2 },
  // Priya (the demo candidate) also has an older closed-out application.
  { id: "app-19", jobId: "job-7", candidateId: "u-cand-1", stage: "rejected", days: 45, score: 5 },
];

export const mockApplications: Application[] = applicationSeeds.map((s) => {
  const job = mockJobs.find((j) => j.id === s.jobId)!;
  const cand = mockUsers.find((u) => u.id === s.candidateId)!;
  const timeline = buildTimeline(s.stage, s.days);
  return {
    id: s.id,
    jobId: s.jobId,
    candidateId: s.candidateId,
    jobTitle: job.title,
    company: job.company,
    candidateName: cand.name,
    candidateEmail: cand.email,
    stage: s.stage,
    resume: {
      key: `resumes/${s.candidateId}.pdf`,
      fileName: `${cand.name.split(" ")[0].toLowerCase()}-resume.pdf`,
      sizeBytes: 380000 + (s.days % 7) * 42000,
      uploadedAt: daysAgo(s.days),
    },
    coverNote:
      s.candidateId === "u-cand-1"
        ? "I have been building React interfaces for two years and would love to work on a product that fixes hiring."
        : undefined,
    timeline,
    latestScore: s.score ?? null,
    createdAt: daysAgo(s.days),
    updatedAt: timeline[timeline.length - 1].at,
  };
});

// ---------------------------------------------------------- evaluations -----

export const mockEvaluations: Evaluation[] = [
  {
    id: "ev-1",
    applicationId: "app-1",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 8,
    note: "Strong portfolio, clean component structure. Comfortable with TypeScript. Worth a technical screen.",
    stage: "applied",
    createdAt: daysAgo(12),
  },
  {
    id: "ev-2",
    applicationId: "app-3",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 9,
    note: "Excellent screening call. Explained her state-management choices clearly and asked sharp questions about our architecture.",
    stage: "screening",
    createdAt: daysAgo(9),
  },
  {
    id: "ev-3",
    applicationId: "app-5",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 9,
    note: "Best technical interview of this batch. Recommending an offer at the top of the band.",
    stage: "interview",
    createdAt: daysAgo(5),
  },
  {
    id: "ev-4",
    applicationId: "app-6",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 4,
    note: "Not enough hands-on React experience for this role yet. Encouraged to reapply after a few more projects.",
    stage: "screening",
    createdAt: daysAgo(11),
  },
  {
    id: "ev-5",
    applicationId: "app-7",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 10,
    note: "Outstanding across every round. Offer accepted the same week.",
    stage: "offer",
    createdAt: daysAgo(3),
  },
  {
    id: "ev-6",
    applicationId: "app-11",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 8,
    note: "Deep React knowledge. Slight concern about availability — confirm notice period before the next round.",
    stage: "interview",
    createdAt: daysAgo(4),
  },
];

// --------------------------------------------------------- notifications -----

export const mockNotifications: AppNotification[] = [
  {
    id: "n-1",
    userId: "u-cand-1",
    kind: "stage-change",
    message: 'Your application for "Frontend Intern" moved to Screening.',
    read: false,
    href: "/app/applications/app-1",
    createdAt: daysAgo(2),
  },
  {
    id: "n-2",
    userId: "u-cand-1",
    kind: "stage-change",
    message: 'Your application for "Senior React Engineer" was received.',
    read: false,
    href: "/app/applications/app-9",
    createdAt: daysAgo(6),
  },
  {
    id: "n-3",
    userId: "u-cand-1",
    kind: "account",
    message: "Welcome to HireLens! Complete your profile to stand out.",
    read: true,
    href: "/app/profile",
    createdAt: daysAgo(40),
  },
  {
    id: "n-4",
    userId: "u-rec-1",
    kind: "new-applicant",
    message: 'Vikram Singh applied to "Frontend Intern".',
    read: false,
    href: "/recruiter/jobs/job-1/board",
    createdAt: daysAgo(8),
  },
  {
    id: "n-5",
    userId: "u-rec-1",
    kind: "new-applicant",
    message: 'Meera Joshi applied to "QA Engineer".',
    read: false,
    href: "/recruiter/jobs/job-5/board",
    createdAt: daysAgo(2),
  },
  {
    id: "n-6",
    userId: "u-rec-1",
    kind: "stage-change",
    message: 'Kavya Menon accepted the offer for "Frontend Intern".',
    read: true,
    href: "/recruiter/jobs/job-1/board",
    createdAt: daysAgo(3),
  },
  {
    id: "n-7",
    userId: "u-admin-1",
    kind: "account",
    message: "Rajesh Nair was invited as a Recruiter.",
    read: false,
    href: "/admin/users",
    createdAt: daysAgo(4),
  },
];

// ------------------------------------------------------ candidate profile -----

export const mockProfiles: CandidateProfile[] = [
  {
    userId: "u-cand-1",
    headline: "Frontend Developer · React & TypeScript",
    location: "Bengaluru, India",
    phone: "9876543210",
    skills: ["React", "TypeScript", "Tailwind CSS", "Zustand", "Vite"],
    linkedIn: "https://linkedin.com/in/priyasharma",
    portfolio: "https://priya.dev",
    resume: {
      key: "resumes/u-cand-1.pdf",
      fileName: "priya-resume.pdf",
      sizeBytes: 412000,
      uploadedAt: daysAgo(14),
    },
  },
];
