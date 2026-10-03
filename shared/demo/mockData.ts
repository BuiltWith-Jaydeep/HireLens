// All seed arrays live here (architecture.md §4).
//
// NEVER import this file from a page or component — always go through the
// adapter functions in lib/api/*. That boundary is what lets the real backend
// slot in later without touching a single page (rules.md Part A).
//
// The data is deliberately realistic and plentiful so no screen looks empty
// during a demo/viva (rules.md: "Seed realistic demo data"). Each job has its
// own pipeline, and the seed covers the capacity scenarios end to end:
//   job-1  Frontend Intern       Standard pipeline      1 of 3 confirmed
//   job-2  Senior React Engineer Technical pipeline     4 of 5 — one move away
//   job-5  QA Engineer           Quick exam pipeline    3 of 3 — capacity reached, still open
//   job-4  Backend Engineer      Full corporate         3 of 2 — over capacity, recruiter asked
//                                                       to close, admin must decide who to keep
//   job-8  Graduate Engineer Trainee  Exam 1 → Technical Interview → Exam 2 — two exam
//                                     stages; two applicants share a name (the
//                                     ambiguous-match demo). No results are seeded.

import type {
  AppNotification,
  ApplicationRecord,
  CandidateProfile,
  Evaluation,
  ExamConfig,
  ExamImport,
  ExamResult,
  Job,
  PipelineStage,
  StageEvent,
  User,
} from "../types/index.js";
import { REJECTED_STAGE_ID, WITHDRAWN_STAGE_ID } from "../types/index.js";
import { stageInfo } from "../pipeline.js";
import { scoreJobMatch, scoreResumeGeneral } from "../scoring.js";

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
    companyId: "co-1",
    designation: "CEO",
    phone: "9800011122",
    createdAt: daysAgo(220),
  },
  {
    id: "u-rec-1",
    name: "Amit Verma",
    email: "amit@hirelens.com",
    role: "recruiter",
    status: "active",
    phone: "9812345670",
    companyId: "co-1",
    designation: "Senior Talent Partner",
    createdAt: daysAgo(150),
  },
  {
    id: "u-rec-2",
    name: "Sara Iyer",
    email: "sara@hirelens.com",
    role: "recruiter",
    status: "active",
    phone: "9823456781",
    companyId: "co-1",
    designation: "Engineering Recruiter",
    createdAt: daysAgo(96),
  },
  {
    id: "u-rec-3",
    name: "Rajesh Nair",
    email: "rajesh@hirelens.com",
    role: "recruiter",
    status: "invited",
    companyId: "co-1",
    designation: "Recruiter",
    createdAt: daysAgo(4),
  },
  {
    id: "u-rec-4",
    name: "Farhan Ali",
    email: "farhan@hirelens.com",
    role: "recruiter",
    status: "disabled",
    phone: "9834567892",
    companyId: "co-1",
    designation: "Campus Recruiter",
    createdAt: daysAgo(70),
  },
  // --- Threadline Apparel (clothing startup) and Brew & Bloom Cafe ---------
  {
    id: "u-admin-2",
    name: "Ritu Malhotra",
    email: "ritu@threadline.in",
    role: "admin",
    status: "active",
    companyId: "co-2",
    designation: "Founder",
    phone: "9811122233",
    createdAt: daysAgo(120),
  },
  {
    id: "u-rec-5",
    name: "Sanjay Kulkarni",
    email: "sanjay@threadline.in",
    role: "recruiter",
    status: "active",
    companyId: "co-2",
    designation: "HR",
    phone: "9811122244",
    createdAt: daysAgo(90),
  },
  {
    id: "u-admin-3",
    name: "Farida Sheikh",
    email: "farida@brewandbloom.in",
    role: "admin",
    status: "active",
    companyId: "co-3",
    designation: "Owner",
    phone: "9822233344",
    createdAt: daysAgo(100),
  },
  {
    id: "u-rec-6",
    name: "Joseph D'Souza",
    email: "joseph@brewandbloom.in",
    role: "recruiter",
    status: "active",
    companyId: "co-3",
    designation: "Hiring Manager",
    phone: "9822233355",
    createdAt: daysAgo(60),
  },
  // --- Waiting for a HireLens super-admin: two company registrations -------
  {
    id: "u-admin-4",
    name: "Mohan Das",
    email: "mohan@greenleaf.co.in",
    role: "admin",
    status: "pending",
    companyId: "co-4",
    designation: "Founder",
    phone: "9833344455",
    linkedIn: "https://www.linkedin.com/company/greenleaf-organics",
    emailVerifiedAt: daysAgo(1),
    createdAt: daysAgo(1),
  },
  {
    id: "u-admin-5",
    name: "Lata Iyer",
    email: "sunrisetutors@gmail.com",
    role: "admin",
    status: "pending",
    companyId: "co-5",
    designation: "Owner",
    phone: "9844455566",
    linkedIn: "https://www.linkedin.com/in/lata-iyer",
    emailVerifiedAt: daysAgo(2),
    createdAt: daysAgo(2),
  },
  // --- Waiting for HireLens Labs' admin: two recruiter requests ------------
  {
    id: "u-rec-7",
    name: "Nikhil Rao",
    email: "nikhil@hirelens.com",
    role: "recruiter",
    status: "pending",
    companyId: "co-1",
    designation: "Talent Acquisition",
    phone: "9855566677",
    linkedIn: "https://www.linkedin.com/in/nikhil-rao",
    emailVerifiedAt: daysAgo(1),
    createdAt: daysAgo(1),
  },
  // The impersonation demo: someone using Amit's name and mobile with a Gmail
  // address and a look-alike website. Matched by company name only — flagged.
  {
    id: "u-rec-8",
    name: "Amit Verma",
    email: "amit.verma.hiring@gmail.com",
    role: "recruiter",
    status: "pending",
    companyId: "co-1",
    designation: "Recruiter",
    phone: "9812345670",
    linkedIn: "https://www.linkedin.com/in/amit-verma-hr",
    emailVerifiedAt: daysAgo(0.5),
    createdAt: daysAgo(0.5),
  },
  // --- The HireLens platform owner (hidden login only) ----------------------
  {
    id: "u-super-1",
    name: "Rhea Menon",
    email: "rhea@hirelens.app",
    role: "superadmin",
    status: "active",
    companyId: null,
    createdAt: daysAgo(365),
  },
  ...(
    [
      ["u-cand-1", "Priya Sharma", "priya", 40, "active"],
      ["u-cand-2", "Rohan Mehta", "rohan", 38, "active"],
      ["u-cand-3", "Ananya Rao", "ananya", 31, "active"],
      ["u-cand-4", "Vikram Singh", "vikram", 27, "active"],
      ["u-cand-5", "Meera Joshi", "meera", 21, "active"],
      ["u-cand-6", "Arjun Desai", "arjun", 16, "active"],
      ["u-cand-7", "Kavya Menon", "kavya", 12, "active"],
      ["u-cand-8", "Dev Patel", "dev", 9, "disabled"],
      ["u-cand-9", "Ishaan Gupta", "ishaan", 30, "active"],
      ["u-cand-10", "Sneha Reddy", "sneha", 29, "active"],
      ["u-cand-11", "Karan Malhotra", "karan", 26, "active"],
      ["u-cand-12", "Pooja Nair", "pooja", 24, "active"],
      ["u-cand-13", "Rahul Bose", "rahul", 20, "active"],
      ["u-cand-14", "Tanvi Shah", "tanvi", 15, "active"],
      // Two different people with the same name (job-8's ambiguous-match demo).
      ["u-cand-15", "Aarav Kumar", "aarav.kumar", 11, "active"],
      ["u-cand-16", "Aarav Kumar", "aarav.k", 10, "active"],
    ] as const
  ).map(
    ([id, name, handle, age, status]): User => ({
      id,
      name,
      email: `${handle}@example.com`,
      role: "candidate",
      status,
      createdAt: daysAgo(age),
    })
  ),
];

// Seeded accounts have proven their email, except invited recruiters (who do
// it at first login) and the pending signups above (set explicitly).
for (const u of mockUsers) {
  if (u.emailVerifiedAt === undefined) u.emailVerifiedAt = u.status === "invited" ? null : u.createdAt;
}

// ------------------------------------------------------------- pipelines -----

/** Seed pipelines use readable ids; the first is always "applied" and the
 *  last always "final" (see lib/pipeline.ts). */
const pipe = (...stages: [string, string][]): PipelineStage[] =>
  stages.map(([id, name], order) => ({ id, name, order }));

const STANDARD = () =>
  pipe(
    ["applied", "Applied"],
    ["screening", "Screening"],
    ["interview", "Interview"],
    ["offer", "Offer"],
    ["final", "Hired"]
  );

/** A seed exam stage. Category ids are readable so tests can refer to them. */
const exam = (id: string, name: string, config: Partial<ExamConfig> = {}): PipelineStage => ({
  id,
  name,
  order: 0,
  type: "exam",
  exam: {
    examName: "",
    maxMarks: null,
    passPercent: null,
    eligibility: "in-stage",
    categories: [
      { id: `${id}-excellent`, name: "Excellent", minPercent: 90 },
      { id: `${id}-good`, name: "Good", minPercent: 75 },
      { id: `${id}-average`, name: "Average", minPercent: 60 },
      { id: `${id}-low`, name: "Low", minPercent: 0 },
    ],
    ...config,
  },
});

/** Like `pipe`, but entries may also be full stages (exam stages). */
const pipeWith = (...stages: ([string, string] | PipelineStage)[]): PipelineStage[] =>
  stages.map((s, order) => (Array.isArray(s) ? { id: s[0], name: s[1], order } : { ...s, order }));

// ----------------------------------------------------------------- jobs -----

export const mockJobs: Job[] = [
  {
    id: "job-1",
    title: "Frontend Intern",
    companyId: "co-1",
    company: "HireLens Labs",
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
    vacancies: 3,
    pipeline: STANDARD(),
    status: "published",
    postedByRecruiterId: "u-rec-1",
    createdAt: daysAgo(18),
  },
  {
    id: "job-2",
    title: "Senior React Engineer",
    companyId: "co-1",
    company: "HireLens Labs",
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
    vacancies: 5,
    pipeline: pipe(
      ["applied", "Applied"],
      ["tech", "Technical Interview"],
      ["coding", "Coding Round"],
      ["hr", "HR Interview"],
      ["final", "Selected"]
    ),
    status: "published",
    postedByRecruiterId: "u-rec-1",
    createdAt: daysAgo(12),
  },
  {
    id: "job-3",
    title: "Product Designer",
    companyId: "co-1",
    company: "HireLens Labs",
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
    vacancies: 1,
    pipeline: pipe(
      ["applied", "Applied"],
      ["portfolio", "Portfolio Review"],
      ["challenge", "Design Challenge"],
      ["final", "Selected"]
    ),
    status: "published",
    postedByRecruiterId: "u-rec-2",
    createdAt: daysAgo(9),
  },
  {
    id: "job-4",
    title: "Backend Engineer (Node.js)",
    companyId: "co-1",
    company: "HireLens Labs",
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
    vacancies: 2,
    pipeline: pipe(
      ["applied", "Applied"],
      ["resume", "Resume Screening"],
      ["tech", "Technical Interview"],
      ["manager", "Manager Interview"],
      ["offer", "Offer"],
      ["final", "Hired"]
    ),
    status: "closing",
    closeRequestedAt: daysAgo(1),
    capacityNotifiedAt: daysAgo(2),
    postedByRecruiterId: "u-rec-2",
    createdAt: daysAgo(6),
  },
  {
    id: "job-5",
    title: "QA Engineer",
    companyId: "co-1",
    company: "HireLens Labs",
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
    vacancies: 3,
    pipeline: pipeWith(["applied", "Applied"], exam("exam", "Exam"), ["final", "Selected"]),
    status: "published",
    capacityNotifiedAt: daysAgo(1),
    postedByRecruiterId: "u-rec-1",
    createdAt: daysAgo(4),
  },
  {
    id: "job-6",
    title: "Technical Writer",
    companyId: "co-1",
    company: "HireLens Labs",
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
    salaryMin: null,
    salaryMax: null,
    vacancies: 1,
    pipeline: STANDARD(),
    status: "draft",
    postedByRecruiterId: "u-rec-1",
    createdAt: daysAgo(2),
  },
  {
    id: "job-7",
    title: "Data Analyst",
    companyId: "co-1",
    company: "HireLens Labs",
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
    vacancies: 1,
    pipeline: STANDARD(),
    status: "closed",
    closedAt: daysAgo(30),
    postedByRecruiterId: "u-rec-2",
    createdAt: daysAgo(60),
  },
  {
    id: "job-8",
    title: "Graduate Engineer Trainee",
    companyId: "co-1",
    company: "HireLens Labs",
    description:
      "A campus-hiring programme for fresh engineering graduates. Candidates take an online aptitude test, a technical interview, then a coding test before the final selection.",
    responsibilities: [
      "Rotate across frontend, backend and QA teams",
      "Ship small features under a mentor's guidance",
      "Present a capstone project at the end of the programme",
    ],
    requirements: [
      "B.E./B.Tech or MCA, graduating this year",
      "Solid programming fundamentals in any language",
      "Good problem-solving and communication skills",
    ],
    location: "Pune, India",
    type: "full-time",
    salaryMin: 450000,
    salaryMax: 600000,
    vacancies: 10,
    pipeline: pipeWith(
      ["applied", "Applied"],
      exam("exam-1", "Exam 1", {
        examName: "Technical Aptitude Test",
        maxMarks: 50,
        passPercent: 40,
        eligibility: "reached",
      }),
      ["tech", "Technical Interview"],
      exam("exam-2", "Exam 2", {
        examName: "Coding Test",
        maxMarks: 100,
        passPercent: 60,
      }),
      ["final", "Selected"]
    ),
    status: "published",
    postedByRecruiterId: "u-rec-1",
    createdAt: daysAgo(10),
  },
  // ---- Threadline Apparel (co-2): a clothing startup ----------------------
  {
    id: "job-9",
    title: "Store Sales Associate",
    companyId: "co-2",
    company: "Threadline Apparel",
    description:
      "Help customers find the right fit at our flagship store. You will style outfits, keep the floor merchandised to our visual guidelines and handle billing on busy weekends. No retail experience needed — we train you on the floor.",
    responsibilities: [
      "Greet customers and help them choose sizes and styles",
      "Keep racks, fitting rooms and displays neat through the day",
      "Handle billing, exchanges and returns at the counter",
    ],
    requirements: [
      "Friendly and comfortable talking to customers in Hindi and English",
      "Available on weekends and festival seasons",
      "Interest in fashion and styling",
    ],
    location: "Pune, India",
    type: "full-time",
    salaryMin: 216000,
    salaryMax: 264000,
    vacancies: 3,
    pipeline: pipe(["applied", "Applied"], ["interview", "Interview"], ["trial", "Trial day"], ["final", "Selected"]),
    status: "published",
    postedByRecruiterId: "u-rec-5",
    createdAt: daysAgo(9),
  },
  {
    id: "job-10",
    title: "Fashion Designer",
    companyId: "co-2",
    company: "Threadline Apparel",
    description:
      "Design our next seasonal collections from mood board to sample. You will work with our pattern makers and the karigars in our Pune workshop, and see your designs on the shop floor within weeks.",
    responsibilities: [
      "Create seasonal mood boards, sketches and tech packs",
      "Choose fabrics and trims with the sourcing team",
      "Review samples and fit with the pattern maker",
    ],
    requirements: [
      "A portfolio of garments you designed (college projects count)",
      "Degree or diploma in fashion design",
      "Working knowledge of Illustrator or CLO 3D",
    ],
    location: "Pune, India",
    type: "full-time",
    salaryMin: 420000,
    salaryMax: 600000,
    vacancies: 1,
    pipeline: pipe(["applied", "Applied"], ["portfolio", "Portfolio review"], ["interview", "Interview"], ["final", "Selected"]),
    status: "published",
    postedByRecruiterId: "u-rec-5",
    createdAt: daysAgo(6),
  },
  // ---- Brew & Bloom Cafe (co-3): a cafe chain -----------------------------
  {
    id: "job-11",
    title: "Barista",
    companyId: "co-3",
    company: "Brew & Bloom Cafe",
    description:
      "Make great coffee for our regulars at our Bandra outlet. You will pull espresso, steam milk, keep the bar spotless and make every guest feel at home. We run a two-week barista training for every new hire.",
    responsibilities: [
      "Prepare espresso drinks, cold brews and teas to our recipes",
      "Keep the bar clean and follow food-safety routines",
      "Take orders and handle payments during peak hours",
    ],
    requirements: [
      "Friendly, patient and quick on your feet",
      "Able to work morning or evening shifts",
      "Prior cafe experience is a plus, not a must",
    ],
    location: "Mumbai, India",
    type: "part-time",
    salaryMin: 180000,
    salaryMax: 240000,
    vacancies: 2,
    pipeline: pipe(["applied", "Applied"], ["interview", "Interview"], ["trial", "Trial shift"], ["final", "Hired"]),
    status: "published",
    postedByRecruiterId: "u-rec-6",
    createdAt: daysAgo(4),
  },
];

// --------------------------------------------------------- applications -----

/**
 * The timeline implied by reaching `target`: one event per pipeline step up
 * to it, three days apart. Outcomes (rejected/withdrawn) happen from `from`.
 */
function buildTimeline(
  job: Job,
  target: string,
  appliedDaysAgo: number,
  from?: string
): StageEvent[] {
  const path = [...job.pipeline].sort((a, b) => a.order - b.order);
  const isOutcome = target === REJECTED_STAGE_ID || target === WITHDRAWN_STAGE_ID;
  const last = path.findIndex((s) => s.id === (isOutcome ? (from ?? "applied") : target));

  const events: StageEvent[] = path.slice(0, last + 1).map((s, i) => ({
    stageId: s.id,
    stageName: s.name,
    kind: stageInfo(job.pipeline, s.id).kind,
    at: daysAgo(Math.max(0, appliedDaysAgo - i * 3)),
    label: i === 0 ? "Application submitted" : `Moved to ${s.name}`,
  }));

  if (isOutcome) {
    const info = stageInfo(job.pipeline, target);
    events.push({
      stageId: target,
      stageName: info.name,
      kind: info.kind,
      at: daysAgo(Math.max(0, appliedDaysAgo - (last + 1) * 3)),
      label: target === REJECTED_STAGE_ID ? "Application closed" : "Application withdrawn",
    });
  }
  return events;
}

interface Seed {
  id: string;
  jobId: string;
  candidateId: string;
  stage: string;
  days: number;
  /** For rejected/withdrawn seeds: the stage they left from. */
  from?: string;
  score?: number;
  /** AI match score; omitted = the scoring call failed ("Not scored"). */
  match?: number;
  reason?: string;
}

const applicationSeeds: Seed[] = [
  // Frontend Intern (job-1) — Standard pipeline, 1 of 3 confirmed.
  { id: "app-1", jobId: "job-1", candidateId: "u-cand-1", stage: "screening", days: 14, score: 8, match: 86 },
  { id: "app-2", jobId: "job-1", candidateId: "u-cand-2", stage: "applied", days: 12, match: 58 },
  { id: "app-3", jobId: "job-1", candidateId: "u-cand-3", stage: "interview", days: 16, score: 9, match: 91 },
  { id: "app-4", jobId: "job-1", candidateId: "u-cand-4", stage: "applied", days: 8, match: 64 },
  { id: "app-5", jobId: "job-1", candidateId: "u-cand-5", stage: "offer", days: 17, score: 9, match: 82 },
  { id: "app-6", jobId: "job-1", candidateId: "u-cand-6", stage: REJECTED_STAGE_ID, from: "screening", days: 15, score: 4, match: 41, reason: "Not selected for this role." },
  { id: "app-7", jobId: "job-1", candidateId: "u-cand-7", stage: "final", days: 18, score: 10, match: 94 },
  { id: "app-8", jobId: "job-1", candidateId: "u-cand-8", stage: "screening", days: 7, score: 6 },
  // Senior React Engineer (job-2) — Technical pipeline, 4 of 5 confirmed.
  { id: "app-9", jobId: "job-2", candidateId: "u-cand-1", stage: "applied", days: 6, match: 79 },
  { id: "app-10", jobId: "job-2", candidateId: "u-cand-3", stage: "tech", days: 9, score: 7, match: 73 },
  { id: "app-11", jobId: "job-2", candidateId: "u-cand-5", stage: "hr", days: 11, score: 8, match: 88 },
  { id: "app-12", jobId: "job-2", candidateId: "u-cand-2", stage: REJECTED_STAGE_ID, from: "tech", days: 10, score: 3, match: 37, reason: "Not selected for this role." },
  { id: "app-20", jobId: "job-2", candidateId: "u-cand-9", stage: "final", days: 12, score: 9, match: 90 },
  { id: "app-21", jobId: "job-2", candidateId: "u-cand-10", stage: "final", days: 12, score: 8, match: 84 },
  { id: "app-22", jobId: "job-2", candidateId: "u-cand-11", stage: "final", days: 11, score: 8, match: 77 },
  { id: "app-23", jobId: "job-2", candidateId: "u-cand-12", stage: "final", days: 11, score: 9, match: 92 },
  { id: "app-24", jobId: "job-2", candidateId: "u-cand-13", stage: "coding", days: 8, score: 7, match: 69 },
  // Product Designer (job-3) — custom pipeline, one withdrawn.
  { id: "app-13", jobId: "job-3", candidateId: "u-cand-4", stage: "applied", days: 5, match: 55 },
  { id: "app-14", jobId: "job-3", candidateId: "u-cand-7", stage: "portfolio", days: 7, score: 7, match: 81 },
  { id: "app-32", jobId: "job-3", candidateId: "u-cand-12", stage: WITHDRAWN_STAGE_ID, from: "portfolio", days: 8, match: 66 },
  // Backend Engineer (job-4) — 3 confirmed for 2 vacancies, closing.
  { id: "app-15", jobId: "job-4", candidateId: "u-cand-6", stage: "tech", days: 5, score: 8, match: 75 },
  { id: "app-16", jobId: "job-4", candidateId: "u-cand-2", stage: "applied", days: 3, match: 48 },
  { id: "app-17", jobId: "job-4", candidateId: "u-cand-3", stage: "final", days: 6, score: 9, match: 89 },
  { id: "app-29", jobId: "job-4", candidateId: "u-cand-9", stage: "final", days: 6, score: 8, match: 83 },
  { id: "app-30", jobId: "job-4", candidateId: "u-cand-10", stage: "final", days: 6, score: 7, match: 71 },
  { id: "app-31", jobId: "job-4", candidateId: "u-cand-11", stage: "offer", days: 5, score: 8, match: 78 },
  // QA Engineer (job-5) — Quick exam, 3 of 3: capacity reached, still open.
  { id: "app-18", jobId: "job-5", candidateId: "u-cand-5", stage: "applied", days: 2, match: 62 },
  { id: "app-25", jobId: "job-5", candidateId: "u-cand-14", stage: "final", days: 4, score: 8, match: 87 },
  { id: "app-26", jobId: "job-5", candidateId: "u-cand-4", stage: "final", days: 4, score: 7, match: 74 },
  { id: "app-27", jobId: "job-5", candidateId: "u-cand-6", stage: "final", days: 4, score: 8, match: 80 },
  { id: "app-28", jobId: "job-5", candidateId: "u-cand-7", stage: "exam", days: 3, match: 59 },
  // Graduate Engineer Trainee (job-8) — two exam stages. Exam 1 accepts
  // candidates in it or past it; Exam 2 only candidates in it. The two
  // "Aarav Kumar"s are different people, so a name-only row is ambiguous.
  { id: "app-40", jobId: "job-8", candidateId: "u-cand-2", stage: "exam-1", days: 9, match: 61 },
  { id: "app-41", jobId: "job-8", candidateId: "u-cand-3", stage: "exam-1", days: 9, match: 83 },
  { id: "app-42", jobId: "job-8", candidateId: "u-cand-9", stage: "exam-1", days: 8, match: 76 },
  { id: "app-43", jobId: "job-8", candidateId: "u-cand-15", stage: "exam-1", days: 8, match: 68 },
  { id: "app-44", jobId: "job-8", candidateId: "u-cand-16", stage: "exam-1", days: 7, match: 57 },
  { id: "app-45", jobId: "job-8", candidateId: "u-cand-10", stage: "tech", days: 9, score: 7, match: 80 },
  { id: "app-46", jobId: "job-8", candidateId: "u-cand-11", stage: "exam-2", days: 10, score: 8, match: 85 },
  { id: "app-47", jobId: "job-8", candidateId: "u-cand-14", stage: "exam-2", days: 10, score: 7, match: 72 },
  { id: "app-48", jobId: "job-8", candidateId: "u-cand-13", stage: "applied", days: 3, match: 49 },
  { id: "app-49", jobId: "job-8", candidateId: "u-cand-12", stage: REJECTED_STAGE_ID, from: "exam-1", days: 9, match: 44, reason: "Not selected for this role." },
  { id: "app-50", jobId: "job-8", candidateId: "u-cand-6", stage: WITHDRAWN_STAGE_ID, from: "exam-1", days: 8, match: 63 },
  // Other companies' boards.
  { id: "app-60", jobId: "job-9", candidateId: "u-cand-9", stage: "interview", days: 5, score: 7, match: 72 },
  { id: "app-61", jobId: "job-9", candidateId: "u-cand-13", stage: "applied", days: 2, match: 55 },
  { id: "app-62", jobId: "job-10", candidateId: "u-cand-4", stage: "portfolio", days: 5, match: 66 },
  { id: "app-63", jobId: "job-11", candidateId: "u-cand-12", stage: "trial", days: 4, score: 8, match: 70 },
  // Priya (the demo candidate) also has an older application on a closed job.
  { id: "app-19", jobId: "job-7", candidateId: "u-cand-1", stage: REJECTED_STAGE_ID, from: "screening", days: 45, score: 5, match: 52, reason: "This position has been closed." },
];

const PRIYA_SKILLS = ["React", "TypeScript", "Tailwind CSS", "Zustand", "Vite"];

export const mockApplications: ApplicationRecord[] = applicationSeeds.map((s) => {
  const job = mockJobs.find((j) => j.id === s.jobId)!;
  const cand = mockUsers.find((u) => u.id === s.candidateId)!;
  const timeline = buildTimeline(job, s.stage, s.days, s.from);
  const first = cand.name.split(" ")[0]!.toLowerCase();
  const coverNote =
    s.candidateId === "u-cand-1"
      ? "I have been building React interfaces for two years and would love to work on a product that fixes hiring."
      : undefined;
  const match =
    s.match == null
      ? null
      : scoreJobMatch({
          job,
          candidate: {
            skills: s.candidateId === "u-cand-1" ? PRIYA_SKILLS : [],
            ...(coverNote ? { coverNote } : {}),
            resumeFileName: `${first}-resume.pdf`,
          },
        });
  return {
    id: s.id,
    jobId: s.jobId,
    candidateId: s.candidateId,
    jobTitle: job.title,
    company: job.company,
    candidateName: cand.name,
    candidateEmail: cand.email,
    stageId: s.stage,
    rejectionReason: s.reason ?? null,
    resume: {
      key: `resumes/${s.candidateId}/${s.id}.pdf`,
      fileName: `${first}-resume.pdf`,
      sizeBytes: 380000 + (s.days % 7) * 42000,
      uploadedAt: daysAgo(s.days),
    },
    ...(coverNote ? { coverNote } : {}),
    timeline,
    latestScore: s.score ?? null,
    // The seed pins the number so every filter band has cards; the feedback
    // comes from the same heuristic the adapter uses at submission.
    matchScore: s.match ?? null,
    matchFeedback: match?.feedback ?? null,
    createdAt: daysAgo(s.days),
    updatedAt: timeline[timeline.length - 1]!.at,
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
    stageId: "applied",
    stageName: "Applied",
    createdAt: daysAgo(12),
  },
  {
    id: "ev-2",
    applicationId: "app-3",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 9,
    note: "Excellent screening call. Explained her state-management choices clearly and asked sharp questions about our architecture.",
    stageId: "screening",
    stageName: "Screening",
    createdAt: daysAgo(9),
  },
  {
    id: "ev-3",
    applicationId: "app-5",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 9,
    note: "Best technical interview of this batch. Recommending an offer at the top of the band.",
    stageId: "interview",
    stageName: "Interview",
    createdAt: daysAgo(5),
  },
  {
    id: "ev-4",
    applicationId: "app-6",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 4,
    note: "Not enough hands-on React experience for this role yet. Encouraged to reapply after a few more projects.",
    stageId: "screening",
    stageName: "Screening",
    createdAt: daysAgo(11),
  },
  {
    id: "ev-5",
    applicationId: "app-7",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 10,
    note: "Outstanding across every round. Offer accepted the same week.",
    stageId: "offer",
    stageName: "Offer",
    createdAt: daysAgo(3),
  },
  {
    id: "ev-6",
    applicationId: "app-11",
    recruiterId: "u-rec-1",
    recruiterName: "Amit Verma",
    score: 8,
    note: "Deep React knowledge. Slight concern about availability — confirm notice period before the next round.",
    stageId: "coding",
    stageName: "Coding Round",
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
    jobId: "job-1",
    createdAt: daysAgo(2),
  },
  {
    id: "n-2",
    userId: "u-cand-1",
    kind: "stage-change",
    message: 'Your application for "Senior React Engineer" was received.',
    read: false,
    href: "/app/applications/app-9",
    jobId: "job-2",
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
    jobId: "job-1",
    createdAt: daysAgo(8),
  },
  {
    id: "n-5",
    userId: "u-rec-1",
    kind: "new-applicant",
    message: 'Meera Joshi applied to "QA Engineer".',
    read: false,
    href: "/recruiter/jobs/job-5/board",
    jobId: "job-5",
    createdAt: daysAgo(2),
  },
  {
    id: "n-6",
    userId: "u-rec-1",
    kind: "stage-change",
    message: 'Kavya Menon accepted the offer for "Frontend Intern".',
    read: true,
    href: "/recruiter/jobs/job-1/board",
    jobId: "job-1",
    createdAt: daysAgo(3),
  },
  {
    id: "n-7",
    userId: "u-admin-1",
    kind: "account",
    message: "Rajesh Nair was invited as a Recruiter.",
    read: false,
    href: "/admin/recruiters/u-rec-3",
    createdAt: daysAgo(4),
  },
  {
    id: "n-8",
    userId: "u-rec-1",
    kind: "capacity-reached",
    message:
      'Required hiring capacity reached for "QA Engineer": 3 of 3 confirmed. This job is still open — review it and close it manually if no more candidates are required.',
    read: false,
    href: "/recruiter/jobs/job-5/board",
    jobId: "job-5",
    createdAt: daysAgo(1),
  },
  {
    id: "n-9",
    userId: "u-admin-1",
    kind: "capacity-reached",
    message:
      'Required hiring capacity reached for "QA Engineer": 3 of 3 confirmed. This job is still open — review it and close it manually if no more candidates are required.',
    read: false,
    href: "/admin/jobs/job-5",
    jobId: "job-5",
    createdAt: daysAgo(1),
  },
  {
    id: "n-10",
    userId: "u-rec-2",
    kind: "capacity-reached",
    message:
      'Required hiring capacity reached for "Backend Engineer (Node.js)": 3 of 2 confirmed. That is 1 more than required. This job is still open — review it and close it manually if no more candidates are required.',
    read: true,
    href: "/recruiter/jobs/job-4/board",
    jobId: "job-4",
    createdAt: daysAgo(2),
  },
  {
    id: "n-11",
    userId: "u-admin-1",
    kind: "capacity-reached",
    message:
      'Required hiring capacity reached for "Backend Engineer (Node.js)": 3 of 2 confirmed. That is 1 more than required. This job is still open — review it and close it manually if no more candidates are required.',
    read: true,
    href: "/admin/jobs/job-4",
    jobId: "job-4",
    createdAt: daysAgo(2),
  },
  {
    id: "n-12",
    userId: "u-admin-1",
    kind: "close-requested",
    message:
      'Sara Iyer asked to close "Backend Engineer (Node.js)" — 3 of 2 confirmed. Review it and finalize the close.',
    read: false,
    href: "/admin/jobs/job-4",
    jobId: "job-4",
    createdAt: daysAgo(1),
  },
  {
    id: "n-13",
    userId: "u-admin-1",
    kind: "candidate-hired",
    message: 'Kavya Menon was selected for "Frontend Intern" (Hired).',
    read: true,
    href: "/admin/jobs/job-1",
    jobId: "job-1",
    createdAt: daysAgo(3),
  },
];

// ------------------------------------------------------ candidate profile -----

const priyaResume = { fileName: "priya-resume.pdf", sizeBytes: 412000 };
const priyaScore = scoreResumeGeneral(priyaResume);

export const mockProfiles: CandidateProfile[] = [
  {
    userId: "u-cand-1",
    headline: "Frontend Developer · React & TypeScript",
    location: "Bengaluru, India",
    phone: "9876543210",
    skills: PRIYA_SKILLS,
    linkedIn: "https://linkedin.com/in/priyasharma",
    portfolio: "https://priya.dev",
    resume: {
      key: "resumes/u-cand-1/profile.pdf",
      ...priyaResume,
      uploadedAt: daysAgo(14),
      generalScore: priyaScore.score,
      generalFeedback: priyaScore.feedback,
      scoredAt: daysAgo(14),
    },
  },
];

// --------------------------------------------------------- exam results -----

// No results are seeded: every exam stage starts "awaiting results". The
// sample files in Resources/Testing Docs/OCR test fill them in.
export const mockExamResults: ExamResult[] = [];
export const mockExamImports: ExamImport[] = [];
