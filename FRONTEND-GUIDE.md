# HireLens — Frontend Guide

> **What this document is:** a complete map of the HireLens frontend — every folder,
> every page, how they connect, how data flows, and why each decision was made.
> Read this before changing anything.
>
> **Phase:** Frontend-only with mock data. No backend, no database, no real APIs.
> Mock data lives in memory and **resets on every reload**.
> **Built against:** `docs/prd.md`, `architecture.md`, `pages-and-dataflow.md`,
> `rules.md`, `design.md`, and the UML set in `Resources/UML` (with the deviations in §12).
> **Last updated:** 2026-09-27 · **Package manager:** bun (no npm)

---

## 1. The 30-second summary

HireLens is a **recruitment pipeline tracker**. Three roles share one login gate but
get three completely different experiences:

| Role | What they do | Accent color |
|---|---|---|
| **Candidate** | Browse jobs → apply with a resume → track their application through *that job's* stages → see their own AI resume score | Coral `#f97362` |
| **Recruiter** | Post jobs with their own pipeline + vacancies → move applicants across the job's Kanban board → score & note them (with an AI match score) → import exam results into exam stages → request a job's close | Purple `#8b5cf6` |
| **Admin** | Manage recruiter accounts → oversee every job (read-only pipeline) → finalize job closes → org-wide analytics | Teal `#2da8b8` |

The core object is an **Application** (one per job+candidate pair). It has a `stageId`
that points into **its job's own pipeline** (or the system outcomes `rejected` /
`withdrawn`). There is no global stage list: every job owns an ordered `pipeline`
(Applied first, a renamable final stage last, middle stages free). The Kanban board is
just a *view* of one job's applications grouped by `stageId` — moving a card changes one
field, and that single change is what triggers notifications and the capacity check.

**Exams are a stage type.** Any middle stage can be `type: "exam"` with its own config
(max marks, pass %, eligibility, categories). Its column gets **Import results**; results
are stored per attempt against `(jobId, stageId, applicationId)` and never move a card.

**Jobs never close by themselves.** When the final stage reaches the job's `vacancies`,
the owner and all admins get one "capacity reached" notification. Closing is manual and
two-step: the recruiter requests it (`closing`), an admin finalizes it (`closed`).

---

## 2. Folder structure — what lives where

```
client/src/
├── types/                  ← START HERE. All TypeScript interfaces.
│   ├── user.ts               User, Role, UserStatus, CandidateProfile, ResumeFile (+ generalScore)
│   ├── job.ts                Job, JobStatus (draft|published|closing|closed), PipelineStage, JobInput, StageMoves
│   ├── application.ts        Application (stageId + derived stage: StageInfo), StageEvent,
│   │                         REJECTED/WITHDRAWN ids, progress buckets, stageColor()
│   ├── evaluation.ts         Evaluation (recruiter-only score + note, tagged with the stage)
│   ├── exam.ts               StageType, ExamConfig, ExamEligibility, ExamResult (one per attempt),
│   │                         ExamImport (batch), ExamImportInput, labels
│   ├── notification.ts       AppNotification, NotificationKind (10 kinds)
│   ├── analytics.ts          Recruiter/Org analytics, JobPipelineAnalytics
│   └── index.ts              Barrel — import everything from "../../types"
│
├── lib/
│   ├── pipeline.ts         ← ★ PURE per-job pipeline rules (unit-tested): templates,
│   │                         validatePipeline, checkMove, allowedTargets, needsConfirm,
│   │                         capacity, capacityNoticeAction, occupiedRemovedStages, planFinalClose
│   ├── scoring.ts          ← Mock AI scoring: scoreResumeGeneral, scoreJobMatch, score bands/colors
│   ├── exam/               ← Exam import — one concern per file, all pure except extract.ts:
│   │   ├── extract.ts        validateExamFile, extractExamFile (SheetJS lazy; PDFs → mockOcr)
│   │   ├── mockOcr.ts        SIMULATED PDF text / OCR + parseTextTable (text → rows)
│   │   ├── columns.ts        EXAM_FIELDS (header variants), detectMapping, findHeaderRow, validateMapping
│   │   ├── normalize.ts      parseRows ("45/50", "84%", "AB", Pass/Fail…), nameKey
│   │   ├── matching.ts       matchRows — ID → email → exact name, within ONE job
│   │   ├── eligibility.ts    checkEligibility, examStages, isExamStage
│   │   ├── scoring.ts        defaultExamConfig, resolveScore, passFail, categorize, examStageStats
│   │   └── preview.ts        tableFromSheet, buildPreview (+ per-row decisions)
│   ├── api/                ← THE ADAPTER BOUNDARY (most important folder)
│   │   ├── mockData.ts       Seed: 1 admin, 4 recruiters (1 disabled), 16 candidates,
│   │   │                     8 jobs with different pipelines (job-5 and job-8 have exam stages),
│   │   │                     43 applications, notifications; no exam results
│   │   ├── store.ts          In-memory "database", seeded from mockData (resetDb for tests)
│   │   ├── client.ts         latency(), maybeFail(), ApiError, clone(), nextId()
│   │   ├── internal.ts       Shared, not exported: notify, syncCapacity, moveRecord,
│   │   │                     toApplication / toCandidateApplication (strips scores)
│   │   ├── jobs.ts           getJobs, getJob, getRecruiterJobs, createJob, updateJob(id, input, stageMoves),
│   │   │                     requestJobClose, cancelJobCloseRequest, finalizeJobClose,
│   │   │                     getAllJobs, getJobOverview
│   │   ├── applications.ts   getApplications, getMyApplications, getApplication, applyToJob,
│   │   │                     updateApplicationStage, withdrawApplication
│   │   ├── users.ts          getUsers, getRecruiters, getRecruiter, createRecruiter, updateRecruiter,
│   │   │                     resetRecruiterPassword, setUserStatus, deleteRecruiter, getAccountStatus,
│   │   │                     getProfile, updateProfile, scoreResume, updateResume, rescoreResume
│   │   ├── evaluations.ts    getEvaluations, addEvaluation
│   │   ├── exams.ts          getExamResults, getExamImports, commitExamImport (re-checks every row)
│   │   ├── notifications.ts  getNotifications, markNotificationRead, markAllNotificationsRead
│   │   ├── analytics.ts      getRecruiterAnalytics, getJobPipelineAnalytics, getOrgAnalytics
│   │   ├── upload.ts         validateResume() (PDF, ≤ 5 MB), uploadResume() with progress
│   │   └── index.ts          Barrel
│   ├── validation/         ← Zod schemas (reusable on the backend later)
│   │   ├── jobSchema.ts       Job form (draft vs publish rules, pipeline, vacancies, salary)
│   │   └── formSchemas.ts     Evaluation, create/edit recruiter, profile, apply
│   ├── utils/format.ts     ← timeAgo, formatSalaryRange (handles no salary), didYouMean …
│   └── utils.ts            ← pre-existing cn() helper
│
├── hooks/                  ← TanStack Query hooks. Pages call THESE, not the API.
│   ├── queryKeys.ts          Cache keys + invalidateHiring() (refreshes every hiring view)
│   ├── useJobs.ts            useJobs, useJob, useRecruiterJobs, useAllJobs, useJobOverview,
│   │                         useCreateJob, useUpdateJob, useRequestJobClose, useCancelJobClose,
│   │                         useFinalizeJobClose
│   ├── useApplications.ts    useApplications, useMyApplications, useApplication,
│   │                         useApplyToJob, useUpdateStage(job) (OPTIMISTIC), useWithdrawApplication
│   ├── useEvaluations.ts     useEvaluations, useAddEvaluation
│   ├── useExams.ts           useExamResults, useExamImports, useCommitExamImport
│   ├── useNotifications.ts   useNotifications, useUnreadCount, useMarkNotificationRead, useMarkAllRead
│   ├── useAnalytics.ts       useRecruiterAnalytics, useJobPipelineAnalytics, useOrgAnalytics
│   └── useUsers.ts           useUsers, useRecruiters, useRecruiter, useCreateRecruiter,
│                             useUpdateRecruiter, useResetRecruiterPassword, useSetUserStatus,
│                             useDeleteRecruiter, useProfile, useUpdateProfile,
│                             useUpdateResume, useRescoreResume, useScoreResume
│
├── stores/                 ← Zustand: UI-ONLY state, never server data
│   ├── sessionStore.ts       Who is "logged in" (mock auth), DEMO_USERS, HOME_FOR_ROLE
│   └── uiStore.ts            Toasts + mobile nav open state
│
├── components/
│   ├── ui/                 ← The design system primitives
│   │   ├── Button, Card, Badge (+ StageBadge, MatchScoreBadge), Field, Avatar,
│   │   │   Progress, Skeleton, Banner, CapacityMeter
│   │   ├── StateWrapper     ★ renders loading/empty/error/success
│   │   ├── EmptyState       ★ 3 flavours: Empty / NoResults / Achievement
│   │   ├── ErrorState       ★ what happened + why + action
│   │   ├── Modal            ★ focus-trapped dialog (unique title ids) + ConfirmModal
│   │   ├── DataTable        ★ real table on desktop, stacked cards on mobile
│   │   ├── Toaster, ErrorBoundary, icons.tsx
│   │   └── index.ts          Barrel
│   └── shared/
│       ├── navConfig.tsx     Per-role nav definition (one source of truth)
│       ├── NotificationBell.tsx  Bell + unread badge + dropdown
│       └── JobCard.tsx       Job card for the listings grid
│
├── features/               ← Feature-scoped composite components
│   ├── auth/               ← Pre-existing login/signup. Minimal edits only (see §8)
│   ├── apply/ApplyModal.tsx       Resume upload + progress + cover note
│   ├── jobs/
│   │   ├── PipelineBuilder.tsx    Template picker + add/remove/rename/reorder stages + Exam toggle
│   │   ├── ListEditor.tsx         Responsibilities / requirements lists
│   │   ├── RemoveStagesDialog.tsx "Move candidates before removing" (occupied stages)
│   │   └── CloseRequestModal.tsx  Recruiter's close request (explains the two steps)
│   ├── kanban/
│   │   ├── PipelineBoard.tsx      Columns from the job's pipeline + Rejected/Withdrawn (dnd-kit)
│   │   ├── boardModel.ts          boardColumns(), filterAndSort(), CardSort
│   │   ├── StageColumn.tsx        One droppable column
│   │   ├── CandidateCard.tsx      Draggable card (match score pill, latest score)
│   │   ├── ScoreFilterBar.tsx     All / 80–100 / 60–79 / Below 60 / Not scored + sort
│   │   ├── MoveConfirmModal.tsx   Confirm for final/Rejected moves + over-capacity warning
│   │   └── EvaluationPanel.tsx    AI match, stage actions, score + note (read-only mode for admins)
│   ├── exam/
│   │   ├── ExamStageConfig.tsx      Exam settings under a builder row (max marks, pass %, bands…)
│   │   ├── ExamImportModal.tsx      File → progress → parse → mapping → preview → confirm
│   │   ├── ExamResultsSection.tsx   "Exam results" in the candidate panel (attempts)
│   │   └── ExamBits.tsx             Card result line, column summary + Import button, PassBadge
│   ├── admin/
│   │   ├── RecruiterFormModal.tsx   Create / edit recruiter
│   │   ├── TempPasswordModal.tsx    Temporary password shown once (copy)
│   │   ├── DeleteRecruiterModal.tsx Delete with required reassignment of active jobs
│   │   └── FinalizeCloseModal.tsx   Admin's final close (keep all / pick exactly N)
│   ├── ai/
│   │   ├── ResumeScoreCard.tsx      Score ring + verdict + tips; analyzing / error states
│   │   └── SignupResumeScore.tsx    Inline preview in the candidate signup wizard
│   └── analytics/Charts.tsx + chartData.ts   Recharts wrappers + bucket helpers
│
├── layouts/
│   ├── AppShell.tsx        ← The responsive shell (sidebar/rail/drawer/tab bar)
│   ├── RoleLayouts.tsx       CandidateLayout / RecruiterLayout / AdminLayout
│   └── PublicAppLayout.tsx   Navbar + footer for the public job board
│
├── routes/RoleRoute.tsx    ← Route guards (UX only — real RBAC is backend)
│
├── pages/                  ← One thin component per page
│   ├── public/    PublicJobList, JobDetail
│   ├── candidate/ CandidateDashboard, MyApplications, ApplicationDetail, CandidateProfile
│   ├── recruiter/ RecruiterDashboard, ManageJobs, JobForm, KanbanBoard, RecruiterAnalytics
│   ├── admin/     AdminDashboard, AdminJobs, AdminJobDetail, Recruiters, RecruiterDetail,
│   │              UserManagement, OrgAnalytics
│   ├── shared/    NotificationsPage (all three roles)
│   ├── DashboardRouter.tsx  ← /dashboard entry point after login
│   └── (LandingPage, NotFoundPage, ForgotPasswordPage — pre-existing)
│
├── test/                   ← setup.ts, fixtures.ts, render.tsx, system.test.ts, pages.smoke.test.tsx
├── styles/glass.css        ← The whole design system, scoped to `.hl-app`
├── app/QueryProvider.tsx   ← TanStack Query client
└── App.tsx                 ← The route tree
```

Tests sit next to what they test (`*.test.ts(x)`); see §10.

---

## 3. Complete page map & navigation

The router is **HashRouter**, so URLs look like `http://localhost:5173/#/jobs`.

### Public (no login needed)

| Route | Page | Notes |
|---|---|---|
| `/` | LandingPage | Pre-existing |
| `/login` | LoginForm | Pre-existing; now also refuses disabled/deleted accounts. 1-click demo logins kept |
| `/signup` | RoleSelector | Pre-existing |
| `/signup/candidate` | CandidateSignupForm | Pre-existing; now shows an inline AI resume score preview |
| `/signup/recruiter` | RecruiterSignupForm | Pre-existing, untouched (deviation — §12 #8) |
| `/forgot-password` | ForgotPasswordPage | Pre-existing |
| `/dashboard` | DashboardRouter | Post-login entry; picks the role home |
| `/jobs` | PublicJobList | Search + filters + card grid (published jobs only) |
| `/jobs/:id` | JobDetail | Description, responsibilities/requirements, sticky Apply bar; anything not published shows "Applications closed" |
| `*` | NotFoundPage | Pre-existing |

### Candidate (`/app/*`) — coral accent

| Route | Page | What it does |
|---|---|---|
| `/app` | CandidateDashboard | Tiles (active / in progress / selected) + recent applications |
| `/app/applications` | MyApplications | Table filtered by **progress bucket** (works across different pipelines) |
| `/app/applications/:id` | ApplicationDetail | Stepper of the job's real stages + timeline; withdraw; rejection reason. **No scores/notes** |
| `/app/profile` | CandidateProfile | Profile form + resume upload + **AI resume score card** |
| `/app/notifications` | NotificationsPage | In-app alerts, mark-as-read |

### Recruiter (`/recruiter/*`) — purple accent

| Route | Page | What it does |
|---|---|---|
| `/recruiter` | RecruiterDashboard | Tiles + their jobs with applicant counts and capacity meters |
| `/recruiter/jobs` | ManageJobs | Table with Board / Edit / Close (or Withdraw close request) |
| `/recruiter/jobs/new` | JobForm | One page with sections + sticky summary rail; pipeline builder; Save as draft / Publish |
| `/recruiter/jobs/:id/edit` | JobForm | Same component, prefilled; safe stage removal |
| `/recruiter/jobs/:id/board` | **KanbanBoard** | ★ The job's own pipeline as a drag-and-drop board; exam columns have **Import results** |
| `/recruiter/analytics` | RecruiterAnalytics | Progress buckets + "One job's pipeline" view, own data only |
| `/recruiter/notifications` | NotificationsPage | Same component, purple accent |

### Admin (`/admin/*`) — teal accent (6 nav items)

| Route | Page | What it does |
|---|---|---|
| `/admin` | AdminDashboard | **Needs your attention** (jobs awaiting close, capacity) + org tiles + charts |
| `/admin/jobs` | AdminJobs | Every job, any status; search + status/owner filters |
| `/admin/jobs/:id` | AdminJobDetail | Read-only pipeline board + evaluations + exam results (no import); **Finalize close** |
| `/admin/recruiters` | Recruiters | Create (temp password once) / edit / reset password / disable / enable / delete |
| `/admin/recruiters/:id` | RecruiterDetail | One recruiter: profile, status, jobs, same actions |
| `/admin/users` | UserManagement | All users; search + role/status filters; disable/enable; Create recruiter |
| `/admin/analytics` | OrgAnalytics | Org-wide charts + recruiter breakdown table |
| `/admin/notifications` | NotificationsPage | Close requests, capacity, hires, reassignment |

### The main user flows

```
CANDIDATE
   /jobs ──> /jobs/:id ──> [Apply modal: resume + progress + cover note]
                                  │  application created in the job's "Applied" stage
                                  │  + one-time AI match score (hidden from the candidate)
                                  ▼
                     /app/applications/:id  (stepper of THIS job's stages, withdraw)

RECRUITER
   /recruiter/jobs ──> [Post a job] ──> template or custom pipeline + vacancies ──> Publish
        │
        └──> /recruiter/jobs/:id/board
                 │  move one step ± or Reject  (confirm into final / Rejected)
                 ├──> candidate notified
                 ├──> final stage reaches vacancies ──> "capacity reached" to owner + admins
                 │                                       (job stays open)
                 ├──> exam column → [Import results] → preview → confirm
                 │        (results attached to THAT stage; no card moves)
                 └──> [Close] ──> status "closing" ──> admins notified

ADMIN
   /admin ──> Needs your attention ──> /admin/jobs/:id ──> [Finalize close]
                  open applicants auto-rejected + notified; over capacity → keep all / pick exactly N
   /admin/recruiters ──> create / edit / reset / disable / enable / delete (+ reassign)
```

---

## 4. How data flows (the single most important concept)

Every data interaction follows exactly this path:

```
Page component
   ↓  calls a hook (never the API directly)
hooks/useX.ts            ← TanStack Query: caching, loading, error, optimistic updates
   ↓  calls an adapter function
lib/api/x.ts             ← THE BOUNDARY. Today: mock data + fake latency + the real rules.
   ↓                        Tomorrow: fetch(`${VITE_API_BASE_URL}/...`)
lib/api/store.ts         ← in-memory database (seeded from mockData.ts, resets on reload)
   ↑
   └─ back up the chain ─> <StateWrapper> renders loading | empty | error | success
```

**The rules:**
- A page must **never** import `mockData.ts`. Always go through `lib/api/*`.
- Server data lives in **TanStack Query**. UI state lives in **Zustand**. Never mix.
- Every fetch renders one of the **4 states** via `<StateWrapper>`.
- **Business rules live in `lib/pipeline.ts`** and are enforced by the adapters (like the
  backend will). The UI calls the same functions only to *explain* a move before trying it.

### Example: a stage move (the pivotal event)

```
Recruiter drags Priya's card from Applied → Screening
   ↓
checkMove(job, from, to)           UI: allowed? (one step ±, or Reject; final/rejected/withdrawn locked)
needsConfirm(...)                  into final / Rejected / over capacity → MoveConfirmModal first
   ↓
useUpdateStage(job).onMutate()     card moves INSTANTLY (optimistic), snapshot saved
   ↓
updateApplicationStage(id, stageId)   adapter re-checks the rules, writes the store
   ├─ SUCCESS → timeline event + notification for Priya
   │            reached the final stage? → "candidate-hired" alert to admins
   │            syncCapacity(job) → one "capacity-reached" notice per crossing (never closes)
   └─ FAILURE → onError() restores the snapshot → card rolls back → error toast
```

In the backend phase the same event will also send an email through Resend.

### Example: importing exam results (separate concerns, human confirm)

```
Recruiter clicks "Import results" under Exam 1
   ↓
extractExamFile(file)            read locally (progress bar); .xlsx/.xls/.csv → SheetJS (no OCR)
                                 .pdf / image-only workbook → mockOcr (SIMULATED text)
tableFromSheet + detectMapping   header row found; columns mapped conservatively (conflicts left
                                 unmapped); the recruiter can remap any field
parseRows                        "45/50", "84%", "AB", "Qualified"… → typed values + row errors
matchRows                        THIS job's applications only: ID → email → exact name;
                                 ambiguous / duplicate → Needs review, never auto-assigned
checkEligibility                 the stage's rule: in it / in it or past it / any application
resolveScore, passFail,          total from file → else stage max marks → else error;
categorize                       stage pass % → else file Result; the stage's own bands
buildPreview                     Detected · Matched · Needs review · Unmatched · Invalid · Excluded
   ↓  recruiter fixes rows, presses "Import N results"
commitExamImport(input)          adapter re-checks: owner, job open/closing, stage id is an exam
                                 stage of this job, each application in this job + eligible,
                                 once per batch, marks in range → stores attempt N+1 per row
   ↓
exam-results query invalidated → cards/summary/panel update. Nothing is moved.
```

### Example: closing a job (two steps, always manual)

```
Recruiter  requestJobClose(id)        published → closing   (hidden from /jobs, no new applicants,
                                                              board still workable; admins notified)
           cancelJobCloseRequest(id)  closing → published   (admins notified)
Admin      finalizeJobClose(id, adminId, choice)
             planFinalClose(): open-stage applicants → Rejected "This position has been closed."
             confirmed > vacancies → choice REQUIRED: { mode: "keep-all" } or
                                     { mode: "select", keepIds: exactly `vacancies` }
                                     unpicked → Rejected "The position has been filled."
             everyone affected + the owner notified → status closed (board read-only)
```

---

## 5. The 4-state rule (applied on every page)

`rules.md` requires every screen to handle four states. `<StateWrapper>` enforces it:

```tsx
<StateWrapper
  isLoading={query.isLoading}
  isError={query.isError}
  error={query.error}
  data={query.data}
  onRetry={() => query.refetch()}
  loading={<SkeletonGrid />}        // 1. LOADING  — skeleton matching the layout
  empty={<EmptyState … />}          // 2. EMPTY    — what it's for + how to start
>
  {(rows) => <Grid rows={rows} />}  // 3. SUCCESS
</StateWrapper>                     // 4. ERROR    — handled internally, with Retry
```

**Three kinds of empty state**, because they mean different things:

| Component | When | Example |
|---|---|---|
| `EmptyState` | Nothing here yet | "You haven't applied to any jobs yet → Browse roles" |
| `NoResultsState` | A search/filter matched nothing | "No jobs match 'reactt'. Did you mean **react**?" |
| `AchievementState` | Empty is a **win** | "You're all caught up 🎉" (zero unread) |

**Errors never show raw technical detail.** Adapters throw `ApiError(message, status, action)`
and the UI shows *what happened + why + what to do next*.

---

## 6. Responsive design — three real layouts, not one scaled down

| Breakpoint | Navigation | Tables | Kanban |
|---|---|---|---|
| **Desktop** ≥1024px | 260px sidebar with labels | Real `<table>` | All of the job's columns, horizontal scroll (few stages stretch to fill) |
| **Tablet** 768–1023px | 72px icon-only rail | Real `<table>` | Same, horizontal scroll |
| **Mobile** <768px | Hamburger drawer + fixed bottom tab bar | **Converted to stacked cards** | One stage at a time via a picker |

`DataTable` takes ONE column definition and renders both the desktop table and the
mobile cards, so a page never maintains two markups. The Job Form's summary rail is
sticky on desktop and flows below the form on small screens.

---

## 7. Design system (`styles/glass.css`)

Glassmorphism per `design.md`: frosted translucent panels over a soft gradient.

```
.glass          main panels     rgba(255,255,255,.55) + blur(16px)
.glass-strong   modals          rgba(255,255,255,.72) + blur(24px)
.glass-subtle   inner panels    rgba(255,255,255,.38) + blur(10px)
.glass-hover    interactive     lifts 2px + stronger shadow
```

**Scoping — important.** The landing page and auth screens are **dark**
(`body { background: #0a0a0a }`). `design.md` specifies a **light** theme. So every rule in
`glass.css` is scoped under `.hl-app`, which the app shell renders. The dark landing/auth
pages never see these rules.

**Role accents.** `--role` is re-pointed by `.role-candidate` / `.role-recruiter` /
`.role-admin` on the shell, so every component tints itself automatically.

**Stage colors follow the stage's role, not its name** (`stageColor()`): Applied grey,
the job's final stage green, Rejected red, Withdrawn muted grey, middle stages cycle
blue → purple → amber by position. **Score colors:** 80–100 green, 60–79 amber, below 60 red.

**One cascade gotcha worth knowing:** `.hl-app .hl-input` has specificity (0,2,0), which
beats a Tailwind utility like `w-48` (0,1,0). So `width` and `padding` for controls are
declared inside `@layer base`, where utilities always win.

---

## 8. Access control, auth and the demo logins

**Frontend role-gating is UX only — it is NOT security.** `RoleRoute` redirects a user who
lands on the wrong role's route. Real enforcement is backend RBAC middleware, because
anyone can call the API directly.

**Score privacy.** Candidate-facing adapters (`getMyApplications`, `getApplication`) pass
every record through `toCandidateApplication()`, which strips `matchScore`,
`matchFeedback` and `latestScore`. The candidate sees only their own *general* resume score.

**Recruiter accounts** are created by an admin (`/admin/recruiters` or `/admin/users`), with
a temporary password shown once. Disabled or deleted accounts are refused by the normal
login form (checked after the credentials match).

**Demo logins are intentionally KEPT** until the backend has real auth: the 1-click
Candidate / Recruiter / Admin buttons on `/login` (Priya, Amit, Neha) and seeded emails with
any password of 6+ characters (e.g. `amit@hirelens.com` / `Password1!`). Their removal —
and the decision on the public `/signup/recruiter` wizard — is deferred to the backend phase.

> ⚠️ **Mock-auth limits (known):** the login form only knows the **seeded** accounts, so a
> recruiter created in the admin UI can't log in yet, and passwords (including temporary
> ones) aren't checked. Both go away with real auth.

---

## 9. AI resume scoring (mock now)

| Score | Where | Who sees it | When |
|---|---|---|---|
| **General** 0–100 + 2–3 tips | Profile resume card; inline preview in signup | The candidate | Every upload/replace (stored on the resume); signup preview is not stored |
| **Match** 0–100 + feedback vs. one job | Kanban card pill, Evaluation panel, admin job view | Recruiter + admin only | Once, when the application is submitted |

`lib/scoring.ts` is a **deterministic heuristic** (same input → same score): the general
score hashes the file; the match score compares keywords from the job's title, requirements
and responsibilities with the candidate's headline, skills, cover note and file name.
Files under 3 KB are treated as unreadable (like a scanned PDF) → a non-retryable message.
The board's **score filter** (All / 80–100 / 60–79 / Below 60 / Not scored) and sort
(newest / AI match score / recruiter score) use `scoreBand()`.

The backend replaces the inside of the same adapter calls with Gemini — spec in
`docs/architecture.md` §9.1 (`POST /api/resumes/score-general`, `pdf-parse`,
`gemini-2.0-flash-lite`, strict JSON, retry once on 429, `GEMINI_API_KEY` server-only).

---

## 10. Running, testing and reviewing it

```bash
cd PROJECT/client
bun install          # if you haven't
bun run dev          # http://localhost:5173
bun run test         # Vitest + React Testing Library (all tests)
bun run typecheck    # tsc -b
bun run build        # tsc -b && vite build
bun run lint
```

**Tests** (jsdom; `src/test/setup.ts` resets the store and disables latency before each test):

| Level | Files |
|---|---|
| Pure rules | `lib/pipeline.test.ts`, `lib/scoring.test.ts`, `lib/exam/exam.test.ts` (mapping, normalization, scoring, matching, eligibility, preview, simulated OCR), `lib/exam/extract.test.ts` (real spreadsheet bytes, bad files, PDF routing) |
| Adapters (the future API) | `lib/api/applications.test.ts`, `jobs.test.ts`, `users.test.ts`, `exams.test.ts` (isolation, attempts, eligibility, edit guard) |
| Components / pages | `features/exam/examUi.test.tsx` (exam controls, full import flow, builder toggle), `features/jobs/PipelineBuilder.test.tsx`, `pages/recruiter/JobForm.test.tsx`, `pages/recruiter/KanbanBoard.test.tsx`, `pages/admin/adminFlows.test.tsx`, `pages/candidate/candidateViews.test.tsx`, `features/auth/LoginForm.test.tsx`, `routes/roleAccess.test.tsx` |
| Whole system | `test/system.test.ts` (one hiring lifecycle across all roles), `test/pages.smoke.test.tsx` (every page renders for its role) |

**Seeded scenarios worth opening** (log in with the demo buttons):
1. `/#/recruiter/jobs/job-1/board` — Standard pipeline, room left (1/3).
2. `/#/recruiter/jobs/job-2/board` — Technical pipeline, 4/5 confirmed.
3. `/#/recruiter/jobs/job-5/board` — at capacity (3/3), notice already sent, still open.
4. `/#/admin` → job-4 is **closing** and over capacity (3/2) → finalize it to see the keep-all / pick-exactly-2 choice.
5. `/#/admin/recruiters` — Farhan Ali is disabled; try delete with reassignment.
6. `/#/app/profile` — Priya's AI resume score; replace the resume to re-score.
7. `/#/recruiter/jobs/job-8/board` — **Graduate Engineer Trainee**: Exam 1 → Technical Interview → Exam 2, two applicants both named Aarav Kumar. Import files from `Resources/Testing Docs/OCR test/files/` (the folder's README lists the expected preview for each).
8. `/#/recruiter/jobs/job-5/board` — QA Engineer's single exam stage (no max marks, no pass mark).

**To test error states:** in the browser console run `__hirelensFailureRate(0.5)` — half of
all requests now fail with human-readable errors and Retry buttons. Reset with
`__hirelensFailureRate(0)`.

---

## 11. What's left for the backend phase

Everything below the adapter boundary. **No page component needs to change.**

1. **Fill `server/`** with Express + Prisma; generate the schema from `types/*.ts`
   (incl. a `PipelineStage` table, `Job.vacancies/closeRequestedAt/closedAt/capacityNotifiedAt`,
   `User.status/deletedAt`, and the AI score fields).
2. **Swap each `lib/api/*` function body** from mock data to `fetch()`. Signatures stay identical.
3. **Port the rules** — `lib/pipeline.ts` is pure and can run on the server unchanged; the
   server must enforce them (the UI only explains).
4. **Reuse the Zod schemas** in `lib/validation/` to validate request bodies server-side.
5. **Real auth:** JWT in an httpOnly cookie; replace `sessionStore` + `DashboardRouter`; RBAC
   middleware on every route; **then** remove the demo logins.
6. **File storage:** replace `upload.ts`'s simulated progress with a presigned Cloudflare R2 PUT.
7. **AI scoring:** Gemini behind `POST /api/resumes/score-general` and inside `POST /api/applications`
   (`GEMINI_API_KEY` is already listed in `server/.env.example`).
8. **Exam results:** `ExamResult` + `ExamImport` tables; `POST /api/jobs/:jobId/stages/:stageId/exam-imports`
   re-validating rows like `commitExamImport`; replace `lib/exam/mockOcr.ts` with real `pdf-parse`
   and an OCR engine (same text → table interface). Results must survive a refresh
   (the mock resets on reload). Spec: `docs/architecture.md` §9.3.
9. **Email:** add Resend next to each `notify()` call; later, email closing stats to admins
   (`TODO(backend)` in `finalizeJobClose`).
10. **Delete** `lib/api/mockData.ts` and `lib/api/store.ts`.

---

## 12. Deviations from UML

The UML set in `Resources/UML` (use case, activity, sequence and class diagrams, 2026-09-20) is the reference design. The `.drawio` files are **not** edited; the frontend deliberately differs from them here:

| # | UML says | Built (frontend phase) | Why |
|---|---|---|---|
| 1 | Fixed stages Applied → Screening → Interview → Offer → Hired, plus Rejected/Withdrawn | **Per-job pipelines**: templates or custom stages; Applied locked first; final stage locked last (renamable); Rejected/Withdrawn are system columns | Different roles hire differently (exam-only vs. multi-round) |
| 2 | **Auto-Close Job** `<<extend>>` Move Application Stage `[all vacancies filled]`; hiring blocked once vacancies are filled | **No automatic close.** Reaching vacancies sends one "capacity reached" notice to the owner + all admins; moves over capacity are allowed after a warning confirm | Closing must always be a human decision |
| 3 | Recruiter's Close Job includes Auto-Reject + Notify; Offers stay pending | **Two-step close**: the recruiter *requests* (status `closing`), an admin *finalizes* (auto-reject open applicants, notify). Over capacity → the admin must keep all or keep exactly `vacancies`. Admins can also close directly | Admin oversight of every close |
| 4 | Job lifecycle: Publish, Unpublish, Reopen, Delete `[no applicants]` | Only Save as draft / Publish / Close. No unpublish, reopen or delete | Fewer states; "closed" is final |
| 5 | Move rule: one step ±, Reject from anywhere, **Hired**/Rejected/Withdrawn final | Same rule, on each job's own order; "Hired" is the job's final stage, whatever it is named; moves into final/Rejected need a confirm | Follows #1 |
| 6 | Candidate notified on stage change | Same, plus candidates moved because a stage was removed, and applicants rejected at close (with a reason) | Follows #1 and #3 |
| 7 | Resume scoring not modelled | **AI scoring added**: a general score (candidate-visible; profile + signup preview) and a per-application match score (recruiter/admin only) with a score filter | New requirement |
| 8 | Guest diagram: no public recruiter signup | The pre-existing public `/signup/recruiter` wizard still exists next to admin creation | Auth cleanup deferred until the backend is built |
| 9 | Email verification before login; no demo accounts | Not built; the **1-click demo logins are kept** | Auth cleanup deferred until the backend is built |
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | Not built yet | Out of this phase's scope |
| 11 | Notifications in-app only | In-app only; emailing the closing stats to admins is future work | To be decided later |
| 12 | No exams and no result import | **Exam stage type**: any middle stage can be an exam (per-stage max marks, pass %, editable categories, eligibility). "Import results" reads Excel/CSV (SheetJS) with a column-mapping layer, matches rows to THIS job's applicants (ID → email → exact name), previews and needs a confirm; attempts are kept; nothing auto-moves. PDF text extraction / OCR is **simulated** in the frontend phase | New requirement (campus/exam hiring) |

---

## 13. Quick reference — where to make common changes

| I want to… | Edit this |
|---|---|
| Change a hiring rule (moves, capacity, close) | `lib/pipeline.ts` (+ its tests) |
| Add or change a pipeline template | `PIPELINE_TEMPLATES` in `lib/pipeline.ts` |
| Change the mock AI scoring | `lib/scoring.ts` |
| Recognise another exam export's column name | the `variants` in `EXAM_FIELDS` (`lib/exam/columns.ts`) + a test in `lib/exam/exam.test.ts` |
| Change exam matching / scoring / categories | `lib/exam/matching.ts` / `lib/exam/scoring.ts` (defaults: `defaultExamConfig`) |
| Swap simulated OCR for a real one | `lib/exam/mockOcr.ts` (return plain text; the rest stays) |
| Change a color / spacing / the glass look | `styles/glass.css` |
| Add a nav item | `components/shared/navConfig.tsx` |
| Add a route | `App.tsx` |
| Change demo data | `lib/api/mockData.ts` |
| Change a form's validation | `lib/validation/*.ts` |
| Change how a page fetches | its hook in `hooks/`, not the page |
| Connect a real backend | the function bodies in `lib/api/*` — nothing else |
| Adjust a table's mobile layout | `components/ui/DataTable.tsx` (one place, both views) |
