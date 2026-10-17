# HireLens — Frontend Guide

> **What this document is:** a complete map of the HireLens frontend — every folder,
> every page, how they connect, how data flows, and why each decision was made.
> Read this before changing anything.
>
> **Phase:** the frontend is complete and **every screen gets its data from the API server**
> (`server/`, PostgreSQL on Neon) — nothing is kept in the browser, nothing resets on reload.
> The in-app mock it was first built on left the app in phase B16: it lives on only as the
> client tests' fake server (`client/src/test/fake-server/`), and `bun run build` fails if any
> of it reaches the bundle. Sections below that still describe "the mock" describe that fake
> server (full rewrite: B20). Rules shared with the server live in
> `shared/` (moved out of `client/src` in B2/B3) and are imported as `@shared/…`.
> **Built against:** `docs/prd.md`, `architecture.md`, `pages-and-dataflow.md`,
> `rules.md`, `design.md`, and the UML set in `Resources/UML` (with the deviations in §12).
> **Last updated:** 2026-10-08 (the backend status table in §11 and the exam / email notes brought up to B15b — the full re-check of this file is phase B20) · 2026-10-02 (folder map, paths, seed counts and §11 re-checked against the code after B3) · **Package manager:** bun (no npm)

---

## 1. The 30-second summary

HireLens is a **multi-company recruitment pipeline tracker** for companies of any field.
Four roles share one login gate (the super-admin through a hidden one) but get completely
different experiences. Every recruiter, admin and job belongs to one company; a company
never sees another's data. Signups, email codes and approvals:
[docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md).

| Role | What they do | Accent color |
|---|---|---|
| **Candidate** | Browse jobs → apply with a resume → track their application through *that job's* stages → see their own AI resume score | Coral `#f97362` |
| **Recruiter** | Post jobs with their own pipeline + vacancies → move applicants across the job's Kanban board → score & note them (with an AI match score) → import exam results into exam stages → request a job's close | Purple `#8b5cf6` |
| **Company admin** (CEO, one per company) | Registers the company → approves recruiters who ask to join / creates recruiter accounts → oversees the company's jobs (read-only pipeline) → finalizes job closes → company profile, analytics, audit log | Teal `#2da8b8` |
| **Super-admin** (HireLens) | Reviews new companies and company-detail changes → disables/enables companies → industries, global templates, audit log. Never sees candidates | Amber `#d97706` |

The core object is an **Application** (one per job+candidate pair). It has a `stageId`
that points into **its job's own pipeline** (or the system outcomes `rejected` /
`withdrawn` / `declined`). There is no global stage list: every job owns an ordered `pipeline`
(Applied first, a renamable final stage last, middle stages free). The Kanban board is
just a *view* of one job's applications grouped by `stageId` — moving a card changes one
field, and that single change is what triggers notifications and the capacity check.

**Exams are a stage type.** Any middle stage can be `type: "exam"` with its own config
(max marks, pass %, eligibility, categories). Its column gets **Import results**; results
are stored per attempt against `(jobId, stageId, applicationId)` and never move a card.

**Jobs never close by themselves.** When the final stage reaches the job's `vacancies`,
the owner and the company's admin get one "capacity reached" notification. Closing is manual and
two-step: the recruiter requests it (`closing`), the company's admin finalizes it (`closed`).

---

## 2. Folder structure — what lives where

```
shared/                     ← Used by BOTH the client and the server. Import as "@shared/…".
│                             Own package.json (zod) — run `bun install` here once. No React, no DOM.
├── types/                  ← START HERE. All TypeScript interfaces.
│   ├── user.ts               User, Role (4 roles), UserStatus, CandidateProfile, ResumeFile (+ generalScore)
│   ├── company.ts            Company, CompanyStatus, sizes, designations, Industry
│   ├── access.ts             AccessRequest (company-registration | recruiter-join | company-change), flags
│   ├── platform.ts           AuditEntry, EmailMessage, VerificationCode, PlatformSettings, MatchingLookups
│   ├── template.ts           PipelineTemplate (global | company)
│   ├── job.ts                Job, JobStatus (draft|published|closing|closed), PipelineStage, JobInput, StageMoves
│   ├── application.ts        Application (stageId + derived stage: StageInfo), StageEvent,
│   │                         REJECTED/WITHDRAWN/DECLINED ids, progress buckets, stageColor()
│   ├── evaluation.ts         Evaluation (recruiter-only score + note, tagged with the stage)
│   ├── exam.ts               StageType, ExamConfig, ExamEligibility, ExamResult (one per attempt),
│   │                         ExamImport (batch), ExamImportInput, labels
│   ├── notification.ts       AppNotification, NotificationKind (12 kinds)
│   ├── analytics.ts          Recruiter/Org analytics, JobPipelineAnalytics
│   └── index.ts              Barrel — import everything from "@shared/types"
├── pipeline.ts             ← ★ PURE per-job pipeline rules (tested in shared/pipeline.test.ts):
│                             buildPipeline, pipelineFromTemplate, validatePipeline, checkMove, allowedTargets,
│                             needsConfirm, capacity, capacityNoticeAction, occupiedRemovedStages, planFinalClose
├── scoring.ts              ← Score bands, colours and verdicts for an AI score (+ scoring.test.ts)
├── company/                ← Company matching (pure)
│   ├── normalize.ts          websiteKey, companyNameKey, linkedInKey, personNameKey, phoneKey, emailDomain
│   └── matching.ts           matchCompany (website → name → LinkedIn), recruiterRequestFlags, companyRequestFlags
├── exam/                   ← Exam import rules — one concern per file, all pure
│   ├── columns.ts            EXAM_FIELDS (header variants), detectMapping, findHeaderRow, validateMapping
│   ├── normalize.ts          parseRows ("45/50", "84%", "AB", Pass/Fail…), nameKey
│   ├── matching.ts           matchRows — ID → email → exact name, within ONE job
│   ├── eligibility.ts        checkEligibility, examStages, isExamStage
│   ├── scoring.ts            defaultExamConfig, resolveScore, passFail, categorize, examStageStats
│   └── preview.ts            tableFromSheet, buildPreview (+ per-row decisions)
├── validation/             ← Zod schemas (the server validates with the same ones)
│   ├── jobSchema.ts          Job form (draft vs publish rules, vacancies, salary)
│   ├── formSchemas.ts        Evaluation, create/edit recruiter, profile, apply
│   └── names.ts              Person-name rule (D'Souza, Anne-Marie, José…)
└── demo/                   ← Seed data — ONE copy for the server's seeds and the client tests' fake server
    │                         (the app never imports this folder — the build checks it)
    ├── baseData.ts           Settings, matching lookups, 20 industries, 8 global pipeline templates
    ├── mockData.ts           5 company admins, 8 recruiters (1 invited, 1 disabled, 2 waiting for approval),
    │                         16 candidates, the super-admin, 11 jobs with different pipelines (job-5 and
    │                         job-8 have exam stages), 47 applications, evaluations, notifications; no exam results
    ├── mockPlatform.ts       5 companies (3 active, 2 pending), 4 access requests, a company template, audit log
    └── scoring.ts            Deterministic stand-in for the AI's scores (scoreResumeGeneral, scoreJobMatch) — used by
                              the demo seed and the fake server only (+ scoring.test.ts)

client/src/
├── lib/
│   ├── exam/               ← The exam file that needs the browser (the rules and their tests are in shared/exam/)
│   │   ├── extract.ts        validateExamFile, extractExamFile (SheetJS lazy; a PDF is uploaded and read on the server — B14)
│   │   └── extract.test.ts
│   ├── gesture/loop.ts     ← Pure "did the pointer draw a circle?" (hidden super-admin gate) + gesture.test.ts
│   ├── config.ts           ← Public env values (support email, gate hash)
│   ├── api/                ← THE ADAPTER BOUNDARY (most important folder)
│   │   ├── http.ts           The one place that calls fetch (cookie session, errors → ApiError, 401 → /login)
│   │   ├── client.ts         ApiError (the one error type every adapter throws)
│   │   │                     (store.ts and internal.ts — the old in-memory "database" and its helpers — moved to
│   │   │                      src/test/fake-server/ in B16; the app has no copy)
│   │   ├── auth.ts           signInWithPassword, registerCandidate, registerCompany, requestRecruiterAccess,
│   │   │                     sendVerificationCode, verifyEmail, resendSetupCode, completeAccountSetup,
│   │   │                     unlockSuperAdmin, getSignupOptions — all on the server (signups + verify-email since B7)
│   │   ├── access.ts         getRecruiterRequests, approveRecruiterRequest, rejectRecruiterRequest
│   │   ├── companies.ts      getMyCompany, updateCompanyProfile, requestCompanyChange
│   │   ├── superadmin.ts     getPlatformOverview, getCompanyRequests, approve/rejectCompanyRequest,
│   │   │                     getCompanies, setCompanyStatus, getAllIndustries, addIndustry, updateIndustry
│   │   ├── templates.ts      getPipelineTemplates, create/update/deletePipelineTemplate
│   │   ├── audit.ts          getAuditLog
│   │   ├── jobs.ts           getJobs, getJob, getRecruiterJobs, getJobLocations, createJob,
│   │   │                     updateJob(id, input, stageMoves), requestJobClose, cancelJobCloseRequest,
│   │   │                     finalizeJobClose, getAllJobs, getJobOverview
│   │   ├── applications.ts   getApplications, getMyApplications, getApplication, getRecruiterApplications,
│   │   │                     applyToJob, updateApplicationStage, declineOffer, withdrawApplication
│   │   ├── users.ts          getUsers, getRecruiters, getRecruiter, createRecruiter, updateRecruiter,
│   │   │                     resetRecruiterPassword, setUserStatus, deleteRecruiter, getAccountStatus,
│   │   │                     getProfile, updateProfile, scoreResume, updateResume, rescoreResume
│   │   ├── evaluations.ts    getEvaluations, addEvaluation
│   │   ├── exams.ts          getExamResults, getExamImports, commitExamImport (re-checks every row)
│   │   ├── notifications.ts  getNotifications, markNotificationRead, markNotificationsUnread, markAllNotificationsRead
│   │   ├── analytics.ts      getRecruiterAnalytics, getJobPipelineAnalytics, getOrgAnalytics
│   │   ├── upload.ts         validateResume()/validateLogo(), uploadFile() — presign → PUT to B2 with progress → confirm (B6); acceptUpload, discardUpload, openStoredFile
│   │   ├── *.test.ts         applications, jobs, users, exams, auth, platform — the adapters' rules
│   │   └── index.ts          Barrel
│   ├── utils/format.ts     ← timeAgo, formatSalaryRange (handles no salary), didYouMean …
│   └── utils.ts            ← pre-existing cn() helper
│
├── hooks/                  ← TanStack Query hooks. Pages call THESE, not the API.
│   ├── queryKeys.ts          Cache keys + invalidateHiring() (refreshes every hiring view)
│   ├── useJobs.ts            useJobs, useJob, useJobLocations, useRecruiterJobs, useAllJobs, useJobOverview,
│   │                         useCreateJob, useUpdateJob, useRequestJobClose, useCancelJobClose,
│   │                         useFinalizeJobClose
│   ├── useApplications.ts    useApplications, useMyApplications, useApplication, useRecruiterApplications,
│   │                         useApplyToJob, useUpdateStage(job) (OPTIMISTIC), useWithdrawApplication, useDeclineOffer
│   ├── useEvaluations.ts     useEvaluations, useAddEvaluation
│   ├── useExams.ts           useExamResults, useExamImports, useCommitExamImport
│   ├── useNotifications.ts   useNotifications, useUnreadCount, useMarkNotificationRead, useMarkAllRead, useMarkUnread
│   ├── useAnalytics.ts       useRecruiterAnalytics, useJobPipelineAnalytics, useOrgAnalytics
│   ├── usePlatform.ts        Signup options, recruiter requests, company profile + change request,
│   │                         pipeline templates, audit log, and every super-admin query/mutation
│   ├── useLatest.ts          Latest value in a ref (Undo restores into the CURRENT state)
│   └── useUsers.ts           useUsers, useRecruiters, useRecruiter, useCreateRecruiter,
│                             useUpdateRecruiter, useResetRecruiterPassword, useSetUserStatus,
│                             useDeleteRecruiter, useProfile, useUpdateProfile,
│                             useUpdateResume, useRescoreResume, useScoreResume
│
├── stores/                 ← Zustand: UI-ONLY state, never server data
│   ├── sessionStore.ts       Who is signed in (from GET /api/auth/me — nothing persisted), HOME_FOR_ROLE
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
│   │   ├── Toaster, ErrorBoundary, humanizeError.ts, icons.tsx
│   │   └── index.ts          Barrel
│   └── shared/
│       ├── navConfig.tsx     Per-role nav definition (one source of truth)
│       ├── NotificationBell.tsx  Bell + unread badge + dropdown
│       ├── JobCard.tsx       Job card for the listings grid
│
├── features/               ← Feature-scoped composite components
│   ├── auth/               ← LoginForm, LensGate (hidden super-admin gate), OtpInput, RoleSelector,
│   │                         CandidateSignupForm, RecruiterSignupForm, CompanySignupForm,
│   │                         signup/SignupKit + signupHelpers (shared wizard shell), AuthLayout, authStore
│   ├── access/             ← RequestCard, RejectRequestModal (company-admin and super-admin reviews)
│   ├── legal/LegalDocument.tsx    Layout of the Terms and Privacy pages
│   ├── apply/ApplyModal.tsx       Resume upload + progress + cover note
│   ├── jobs/
│   │   ├── PipelineBuilder.tsx    Template picker + add/remove/rename/reorder stages + Exam toggle
│   │   ├── ListEditor.tsx         Responsibilities / requirements lists
│   │   ├── RemoveStagesDialog.tsx "Move candidates before removing" (occupied stages)
│   │   ├── SaveTemplateModal.tsx  Save the current pipeline as a company template
│   │   └── CloseRequestModal.tsx  Recruiter's close request (explains the two steps)
│   ├── kanban/
│   │   ├── PipelineBoard.tsx      Columns from the job's pipeline + Rejected/Withdrawn/Offer declined (dnd-kit)
│   │   ├── boardModel.ts          boardColumns(), filterAndSort(), CardSort
│   │   ├── StageColumn.tsx        One droppable column
│   │   ├── CandidateCard.tsx      Draggable card (match score pill, latest score)
│   │   ├── ScoreFilterBar.tsx     All / 80–100 / 60–79 / Below 60 / Not scored + sort
│   │   ├── MoveConfirmModal.tsx   Confirm for final/Rejected/Declined moves + over-capacity warning
│   │   └── EvaluationPanel.tsx    AI match, stage actions, score + note (read-only mode for admins)
│   ├── exam/
│   │   ├── ExamStageConfig.tsx      Exam settings under a builder row (max marks, pass %, bands…)
│   │   ├── ExamImportModal.tsx      File → progress → parse → mapping → preview → confirm
│   │   ├── ExamResultsSection.tsx   "Exam results" in the candidate panel (attempts)
│   │   └── ExamBits.tsx             Card result line, column summary + Import button, PassBadge
│   ├── admin/
│   │   ├── RecruiterFormModal.tsx   Create / edit recruiter
│   │   ├── TempPasswordModal.tsx    Temporary password shown once (copy)
│   │   ├── DeleteRecruiterModal.tsx Delete with required reassignment of every non-closed job
│   │   ├── ReassignJobsField.tsx    Picker of the active same-company recruiter who receives the jobs
│   │   └── FinalizeCloseModal.tsx   Admin's final close (keep all / pick exactly N)
│   ├── ai/
│   │   ├── ResumeScoreCard.tsx      Score ring + verdict + tips; analyzing / error states
│   │   └── SignupResumeScore.tsx    Inline preview in the candidate signup wizard
│   └── analytics/Charts.tsx + chartData.ts   Recharts wrappers + bucket helpers
│
├── layouts/
│   ├── AppShell.tsx        ← The responsive shell (sidebar/rail/drawer/tab bar)
│   ├── RoleLayouts.tsx       CandidateLayout / RecruiterLayout / AdminLayout / SuperAdminLayout
│   ├── PublicAppLayout.tsx   Shared site navbar + footer around the public job board and the legal pages
│   └── MarketingLayout.tsx   Shared site navbar + footer around /about, /contact, /help (dark)
│
├── routes/RoleRoute.tsx    ← Route guards (UX only — real RBAC is backend)
│
├── pages/                  ← One thin component per page
│   ├── public/    PublicJobList, JobDetail, AboutPage, ContactPage, HelpPage
│   ├── candidate/ CandidateDashboard, MyApplications, ApplicationDetail, CandidateProfile
│   ├── recruiter/ RecruiterDashboard, ManageJobs, JobForm, KanbanBoard, RecruiterAnalytics
│   ├── admin/     AdminDashboard, AdminJobs, AdminJobDetail, Recruiters, RecruiterDetail,
│   │              UserManagement, OrgAnalytics, CompanyProfile
│   ├── super/     SuperDashboard, SuperRequests, SuperCompanies, SuperIndustries, SuperTemplates
│   ├── legal/     TermsPage, PrivacyPage
│   ├── shared/    NotificationsPage, AuditLogPage
│   ├── VerifyEmailPage, SetupAccountPage
│   ├── DashboardRouter.tsx  ← /dashboard entry point after login
│   └── (LandingPage, NotFoundPage, ForgotPasswordPage — pre-existing)
│
├── test/                   ← setup.ts, fixtures.ts, render.tsx, system.test.ts, pages.smoke.test.tsx, confirmUndo.test.tsx
├── styles/glass.css        ← The whole design system, scoped to `.hl-app`
├── app/QueryProvider.tsx   ← TanStack Query client
└── App.tsx                 ← The route tree
```

Tests sit next to what they test (`*.test.ts(x)`); see §10.

---

## 3. Complete page map & navigation

The router is **BrowserRouter** (since B19), so URLs look like `http://localhost:5173/jobs` and `https://hire-lens-wheat.vercel.app/jobs`. An old `/#/jobs` link (emails sent before B19, bookmarks) is turned into `/jobs` on load (`main.tsx`). Public pages set their title, description and canonical link with `usePageMeta` (`hooks/usePageMeta.ts`).

### Public (no login needed)

| Route | Page | Notes |
|---|---|---|
| `/` | LandingPage | Intro gate, then the sections in `components/landing/` under the shared navbar and footer (`components/site/`) |
| `/about`, `/contact`, `/help` | AboutPage, ContactPage, HelpPage | Public information pages in the dark MarketingLayout (shared navbar and footer) |
| `/login` | LoginForm | Every account state handled (code, setup, pending, rejected, disabled, company disabled). On the server since B5; no demo logins. **Hidden super-admin gate** around the logo (LensGate) |
| `/signup` | RoleSelector | Three cards: candidate · recruiter · company |
| `/signup/candidate` | CandidateSignupForm | Inline AI resume score preview; ends at the email code |
| `/signup/recruiter` | RecruiterSignupForm | Matched to a company (website → name → LinkedIn); ends at the email code; company admin approves |
| `/signup/company` | CompanySignupForm | CEO registers the company; ends at the email code; HireLens approves |
| `/verify-email` | VerifyEmailPage | 6-digit code (real email since B7) |
| `/setup-account` | SetupAccountPage | Invited recruiter's first login: code + own password |
| `/terms`, `/privacy` | TermsPage, PrivacyPage | Legal pages inside the public layout (shared site navbar and footer) |
| `/forgot-password` | ForgotPasswordPage | Pre-existing |
| `/dashboard` | DashboardRouter | Post-login entry; picks the role home |
| `/jobs` | PublicJobList | Search + filters + card grid (published jobs only) |
| `/jobs/:id` | JobDetail | Description, responsibilities/requirements, sticky Apply bar; anything not published shows "Applications closed" |
| `*` | NotFoundPage | Pre-existing |

### Candidate (`/app/*`) — coral accent

| Route | Page | What it does |
|---|---|---|
| `/app` | CandidateDashboard | Tiles (active / in progress / selected) + recent applications |
| ↳ on `/app` | Recommended for you | Up to 5 open jobs close to the profile's resume — jobs only, never a score (B13b) |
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
| ↳ on the board | BoardSearch | A name lights a card up at once; Enter finds resumes by their exact words and by meaning — matches ring, the rest dim (B13b). `?candidate=<application id>` opens that panel |
| `/recruiter/candidates` | FindCandidates | Search everyone who applied to your jobs, one row per person, marked Name / Found in resume / Meaning; a row opens the board (B13b) |
| `/recruiter/analytics` | RecruiterAnalytics | Progress buckets + "One job's pipeline" view, own data only |
| `/recruiter/notifications` | NotificationsPage | Same component, purple accent |

### Company admin (`/admin/*`) — teal accent, own company only

| Route | Page | What it does |
|---|---|---|
| `/admin` | AdminDashboard | Recruiters waiting banner + **Needs your attention** (jobs awaiting close, capacity) + company tiles + charts |
| `/admin/jobs` | AdminJobs | Every job, any status; search + status/owner filters |
| `/admin/jobs/:id` | AdminJobDetail | Read-only pipeline board + evaluations + exam results (no import); **Finalize close** |
| `/admin/candidates` | FindCandidates | The same page for the whole company's applicants (B13b) |
| `/admin/recruiters` | Recruiters | **Team** tab (create with temp password once / edit / reset / disable / enable / delete) + **Access requests** tab (approve / reject with reason, with warnings) |
| `/admin/recruiters/:id` | RecruiterDetail | One recruiter: profile, status, jobs, same actions |
| `/admin/users` | UserManagement | The company's team + its applicants (read-only); disable/enable recruiters; Create recruiter |
| `/admin/analytics` | OrgAnalytics | Company charts + recruiter breakdown table |
| `/admin/company` | CompanyProfile | Profile (saved at once) + verified name/website/LinkedIn (change request) |
| `/admin/audit` | AuditLogPage | The company's audit rows |
| `/admin/notifications` | NotificationsPage | Access requests, close requests, capacity, hires, reassignment |

### Super-admin (`/super/*`) — amber accent, hidden gate only

| Route | Page | What it does |
|---|---|---|
| `/super` | SuperDashboard | Platform counts only |
| `/super/requests` | SuperRequests | New companies + detail changes; approve / reject with reason |
| `/super/companies` | SuperCompanies | Disable (reason) / enable companies |
| `/super/industries` | SuperIndustries | Add / rename / hide industries |
| `/super/templates` | SuperTemplates | Global pipeline templates |
| `/super/audit`, `/super/notifications` | AuditLogPage, NotificationsPage | All audit rows; review notices |

### Everywhere inside the app — the command palette (B13a)

**Ctrl+K / ⌘K**, or the search button in the top bar: `components/shared/CommandPalette.tsx`, mounted once in `layouts/AppShell.tsx`.

| Group | What | From |
|---|---|---|
| Recent | the last 5 pages / jobs opened through the palette | `lib/recent.ts` (this browser only; wiped at sign-out) |
| Pages | the role's pages | `NAV[role]` in `navConfig.tsx` — the sidebar's own list |
| Actions | *Create job* · *Add recruiter* · *Log out* + the open page's own | a page registers its actions with `usePageActions` (`hooks/usePalette.ts`) |
| Jobs | up to 8 jobs | `searchJobs(q)` in `lib/api/search.ts` → `GET /api/search/jobs` |

A page with unsaved work calls `useUnsavedWork(dirty)`: the palette then asks "Discard your changes?" before leaving. Search adapters: `lib/api/search.ts`; hooks: `hooks/useSearch.ts`.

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
                 ├──> final stage reaches vacancies ──> "capacity reached" to owner + company admin
                 │                                       (job stays open)
                 ├──> exam column → [Import results] → preview → confirm
                 │        (results attached to THAT stage; no card moves)
                 └──> [Close] ──> status "closing" ──> the company's admin notified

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
lib/api/x.ts             ← THE BOUNDARY: one function per endpoint, through lib/api/http.ts
   ↓                        fetch(`${VITE_API_BASE_URL}/...`) with the session cookie
server/                  ← Express API → PostgreSQL (in tests: MSW → src/test/fake-server/)
   ↑
   └─ back up the chain ─> <StateWrapper> renders loading | empty | error | success
```

**The rules:**
- A page must **never** import the seed data (`shared/demo/*`). Always go through `lib/api/*`.
- Server data lives in **TanStack Query**. UI state lives in **Zustand**. Never mix.
- Every fetch renders one of the **4 states** via `<StateWrapper>`.
- **Business rules live in `shared/`** (`shared/pipeline.ts` for moves, capacity and closing) and are
  enforced by the adapters (the backend imports the same files). The UI calls the same functions only to *explain* a move before trying it.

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
   │            reached the final stage? → "candidate-hired" alert to the company's admin
   │            syncCapacity(job) → one "capacity-reached" notice per crossing (never closes)
   └─ FAILURE → onError() restores the snapshot → card rolls back → error toast
```

Since B15 some events also send an email in the same transaction (Gmail SMTP): a candidate's receipt and selection, close requested, capacity reached and the closing report. The super-admin can switch the candidate group or the company group off for everyone (`/super/email`); codes and account emails always go.

### Example: importing exam results (separate concerns, human confirm)

```
Recruiter clicks "Import results" under Exam 1
   ↓
extractExamFile(file)            read locally (progress bar); .xlsx/.xls/.csv → SheetJS (no OCR)
                                 .pdf → uploaded, read on the server (its own text, or OCR)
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
                                                              board still workable; the company's admin notified)
           cancelJobCloseRequest(id)  closing → published   (the company's admin notified)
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

## 8. Access control and auth

**Frontend role-gating is UX only — it is NOT security.** `RoleRoute` redirects a user who
lands on the wrong role's route. Real enforcement is the server (`server/src/middleware/requireAuth.ts`:
session, role and company checked on every route), because anyone can call the API directly.

**Score privacy.** Candidate-facing adapters (`getMyApplications`, `getApplication`) pass
every record through `toCandidateApplication()`, which strips `matchScore`,
`matchFeedback` and `latestScore`. The candidate sees only their own *general* resume score.

**Tenancy.** Admin adapters take the acting admin's id (hooks pass the signed-in user; the
backend will read it from the cookie) and work only inside that admin's company.

**Accounts.** Candidates and company admins sign up; recruiters sign up (matched to a
company, approved by its admin) or are created by their admin with a temporary password
(first login = email code + own password). Every account enters a 6-digit email code before
it can log in — the code arrives by real email (since B7; with `EMAIL_MODE=log` it is printed in the server terminal instead).

**Login is real since B5.** `signInWithPassword` posts to `/api/auth/login`; the server sets an
httpOnly session cookie, and a page load restores the session with `GET /api/auth/me`
(`RoleRoute` shows a small loader meanwhile). There are **no demo logins**: the 1-click buttons
and the role switcher were removed — log in by typing a demo email (e.g. `amit@hirelens.com`)
and the `DEMO_PASSWORD` from `server/.env`, with the API server running. The super-admin:
draw a circle around the lens logo on `/login` and enter the passphrase whose bcrypt hash is
in `server/.env` (`SUPERADMIN_PASSPHRASE_HASH`). In tests, the same adapters are answered by
the fake server (`client/src/test/fake-server/auth.ts`), where seeded accounts accept any
password of 6+ characters.

---

## 9. AI resume scoring

| Score | Where | Who sees it | When |
|---|---|---|---|
| **General** 0–100 + 2–3 tips | Profile resume card; inline preview in signup | The candidate | Every upload/replace (stored on the resume); signup preview is not stored |
| **Match** 0–100 + feedback vs. one job | Kanban card pill, Evaluation panel, admin job view | Recruiter + admin only | Once, when the application is submitted |

`shared/scoring.ts` is a **deterministic heuristic** (same input → same score): the general
score hashes the file; the match score compares keywords from the job's title, requirements
and responsibilities with the candidate's headline, skills, cover note and file name.
Files under 3 KB are treated as unreadable (like a scanned PDF) → a non-retryable message.
The board's **score filter** (All / 80–100 / 60–79 / Below 60 / Not scored) and sort
(newest / AI match score / recruiter score) use `scoreBand()`.

The backend replaces the inside of the same adapter calls with Gemini — spec in
`docs/architecture.md` §9.1 (`POST /api/resumes/score-general`, `pdf-parse`,
`gemini-3.5-flash-lite`, strict JSON, retry once on 429, `GEMINI_API_KEY` server-only).

---

## 10. Running, testing and reviewing it

```bash
cd PROJECT/shared && bun install   # once — client and server both import shared/
cd ../client
bun install          # if you haven't
bun run dev          # http://localhost:5173
bun run test         # Vitest + React Testing Library (all tests)
bun run typecheck    # tsc -b
bun run build        # tsc -b && vite build
bun run lint
```

**Tests** (jsdom; `src/test/setup.ts` resets the fake server's store before each test):

| Level | Files |
|---|---|
| Pure rules | in `shared/`, run by the client's Vitest: `pipeline.test.ts`, `scoring.test.ts`, `demo/scoring.test.ts`, `company/company.test.ts`, `exam/exam.test.ts`; in the client: `lib/gesture/gesture.test.ts` (mapping, normalization, scoring, matching, eligibility, preview, simulated OCR), `lib/exam/extract.test.ts` (real spreadsheet bytes, bad files, PDF routing) |
| Rules, through the adapters and the fake server | `test/fake-server/applications.test.ts`, `jobs.test.ts`, `users.test.ts`, `analytics.test.ts`, `exams.test.ts` (isolation, attempts, eligibility, edit guard), `auth.test.ts`, `platform.test.ts` (signups, approvals, tenancy, expiry, the gate) |
| Components / pages | `features/exam/examUi.test.tsx` (exam controls, full import flow, builder toggle), `features/jobs/PipelineBuilder.test.tsx`, `pages/recruiter/JobForm.test.tsx`, `pages/recruiter/KanbanBoard.test.tsx`, `pages/admin/adminFlows.test.tsx`, `pages/candidate/candidateViews.test.tsx`, `features/auth/LoginForm.test.tsx`, `features/auth/authFlows.test.tsx`, `routes/roleAccess.test.tsx`, `test/confirmUndo.test.tsx` |
| Whole system | `test/system.test.ts` (one hiring lifecycle across all roles), `test/pages.smoke.test.tsx` (every page renders for its role) |

**Seeded scenarios worth opening** (log in with a demo email and `DEMO_PASSWORD`):
1. `/#/recruiter/jobs/job-1/board` — Standard pipeline, room left (1/3).
2. `/#/recruiter/jobs/job-2/board` — Technical pipeline, 4/5 confirmed.
3. `/#/recruiter/jobs/job-5/board` — at capacity (3/3), notice already sent, still open.
4. `/#/admin` → job-4 is **closing** and over capacity (3/2) → finalize it to see the keep-all / pick-exactly-2 choice.
5. `/#/admin/recruiters` — Farhan Ali is disabled; try delete with reassignment.
6. `/#/app/profile` — Priya's AI resume score; replace the resume to re-score.
7. `/#/recruiter/jobs/job-8/board` — **Graduate Engineer Trainee**: Exam 1 → Technical Interview → Exam 2, two applicants both named Aarav Kumar. Import files from `Resources/Testing Docs/OCR test/files/` — `Resources/` is the folder next to `PROJECT/`, outside the git repo (the folder's README lists the expected preview for each).
8. `/#/recruiter/jobs/job-5/board` — QA Engineer's single exam stage (no max marks, no pass mark).

**To test error states:** DevTools → Network → **Offline** (or stop the API server) — every
page shows a human-readable error with a Retry button. **Slow 4G** shows the loading states.
(The old console switch `__hirelensFailureRate` left with the in-app mock in B16.)

---

## 11. What's left for the backend phase

Everything below the adapter boundary. **No page component needs to change.** The full plan, phase
by phase, is [docs/phases.md](docs/phases.md) (B0–B20). Where it stands:

| Step | State |
|---|---|
| Server skeleton (Express 5, env check, error shape, `/api/health`) | ✅ B1 |
| Rules, types and Zod schemas shared by client and server (`shared/`) | ✅ B2 |
| Database: Prisma 7 schema — 28 tables (the 28th, `Embedding`, since B13b) incl. `PipelineStage`, `ExamResult`/`ExamImport`, the score fields — migrations, base + demo seeds, tests for every table | ✅ B3 ([architecture.md §6.1](docs/architecture.md)) |
| Client HTTP layer + MSW fake server for the tests | ✅ B4 ([architecture.md §3.1](docs/architecture.md)) |
| Real auth (JWT in an httpOnly cookie), sessions, RBAC + company scope → `sessionStore` restores from `/api/auth/me` | ✅ B5 |
| Files: presigned uploads to **Backblaze B2** replace `upload.ts`'s simulated progress; server checks, "upload anyway?" (`features/upload/useFileUpload`), preview / download (`features/upload/StoredResume`) | ✅ B6 |
| Real emails (Gmail SMTP), hashed codes, the three signups; the Dev inbox is deleted; Turnstile on signups and "send code" | ✅ B7 |
| Approvals, company profile, super-admin, templates, audit, notifications, server-side gate | ✅ B8 |
| Team management · jobs & pipelines · applications, moves, evaluations · analytics | ✅ B9–B12 |
| Gemini (`gemini-3.5-flash-lite`) replaces the heuristic; real PDF text + OCR on the server (`lib/exam/mockOcr.ts` is deleted) | ✅ B13–B14 |
| Event emails next to each `notify()` (incl. closing stats to the company's admin); retry, sending accounts that take turns, the weekly health check, AI keys from the app; the super-admin's update-email switches | ✅ B15, B15b, 2026-10-08 |
| The mock left the app bundle and lives on as the tests' fake server (`client/src/test/fake-server/`); `bun run build` checks it | ✅ B16 |
| Login, sessions, RBAC + company scope, invited setup, the server-side gate; demo logins removed | ✅ B5 |
| Password reset/change (B17), Turnstile on every form + hardening + pages on demand (B18, built 2026-10-09, awaiting review) | ✅ B17, B18 |
| Deployment | ✅ B19 — live at https://hire-lens-wheat.vercel.app (2026-10-17) |

Each domain phase swaps that domain's `lib/api/*` function bodies from mock to `fetch()` —
signatures stay identical. The server enforces the rules by importing the same `shared/` files the
UI uses to explain them.

---

## 12. Deviations from UML

The UML set in `Resources/UML` (use case, activity, sequence and class diagrams, 2026-09-20) is the reference design. The `.drawio` files are **not** edited; the build deliberately differs from them here:

| # | UML says | Built | Why |
|---|---|---|---|
| 1 | Fixed stages Applied → Screening → Interview → Offer → Hired, plus Rejected/Withdrawn | **Per-job pipelines**: templates (rows of a PipelineTemplate table — global incl. non-IT ones like *Walk-in / Store staff*, plus each company's own) or custom stages; Applied locked first; final stage locked last (renamable); Rejected / Withdrawn / Offer declined are system columns | Different roles and industries hire differently |
| 2 | **Auto-Close Job** `<<extend>>` Move Application Stage `[all vacancies filled]`; hiring blocked once vacancies are filled | **No automatic close.** Reaching vacancies sends one "capacity reached" notice to the owner + the company's admin; moves over capacity are allowed after a warning confirm | Closing must always be a human decision |
| 3 | Recruiter's Close Job includes Auto-Reject + Notify; Offers stay pending | **Two-step close**: the recruiter *requests* (status `closing`), the company admin *finalizes* (auto-reject open applicants, notify). Over capacity → keep all or keep exactly `vacancies`. Admins can also close directly | Admin oversight of every close |
| 4 | Job lifecycle: Publish, Unpublish, Reopen, Delete `[no applicants]` | Only Save as draft / Publish / Close. No unpublish, reopen or delete | Fewer states; "closed" is final |
| 5 | Move rule: one step ±, Reject from anywhere, **Hired**/Rejected/Withdrawn final | Same rule, on each job's own order; a final-stage card can only go to **Offer declined** (frees the seat). Moves into final/Rejected/Offer declined need a confirm, then a 10-second **Undo** before anything is saved or sent | Offers get turned down in real life |
| 6 | Candidate notified on stage change | Same, plus candidates moved because a stage was removed, and applicants rejected at close (with a reason) | Follows #1 and #3 |
| 7 | Resume scoring not modelled | **AI scoring**: a general score (candidate-visible) and a per-application match score (recruiter/admin only) with a score filter | New requirement |
| 8 | Guest diagram: no public recruiter signup; admin creates recruiters | **Company-aware recruiter signup** *and* admin creation: a signup is matched to an active or pending company (website → name → LinkedIn page; no match = refused), verified by an email code and approved by **that company's admin**, with impersonation flags; an admin-created recruiter verifies their email and sets their own password at first login | Companies bring their own team; the admin stays in control |
| 9 | Email verification before login; no demo accounts | **Email verification built** (6-digit code, 10 min, 5 tries, resend after 60 s) for every account; the code arrives by real email since B7 (Gmail SMTP; at most 5 codes an hour to one inbox). **No demo logins:** the 1-click buttons and the role switcher were removed when login moved to the server (B5) — the dev database's demo accounts log in by typing their password; never one for the super-admin | S1 — stops email squatting |
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | Not built yet (Change Password planned in B17) | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup emails are real since B7 (Gmail SMTP, branded HTML); approval, rejection and company-disabled emails since B8; hiring-event emails since B15 (a candidate's receipt and selection, close requested, capacity reached, the closing report) | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. Since B14 results are stored on the server and a PDF is really read (its own text, OCR for a scan) | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |

---

## 13. Quick reference — where to make common changes

| I want to… | Edit this |
|---|---|
| Change a hiring rule (moves, capacity, close) | `shared/pipeline.ts` (+ `shared/pipeline.test.ts`) |
| Add or change a GLOBAL pipeline template | It is data, not code: the super-admin page `/super/templates`; the seeded ones are `GLOBAL_TEMPLATES` in `shared/demo/baseData.ts` |
| Change the AI scoring | `server/src/services/scoring.ts` (prompts and rules); the tests' stand-in is `shared/demo/scoring.ts` |
| Change company matching or the impersonation flags | `shared/company/matching.ts`, `shared/company/normalize.ts` (+ `shared/company/company.test.ts`) |
| Recognise another exam export's column name | the `variants` in `EXAM_FIELDS` (`shared/exam/columns.ts`) + a test in `shared/exam/exam.test.ts` |
| Change exam matching / scoring / categories | `shared/exam/matching.ts` / `shared/exam/scoring.ts` (defaults: `defaultExamConfig`) |
| Change how a PDF of exam results is read | `server/src/lib/files/examFile.ts` (its own text) and `server/src/services/exams.ts` (OCR through the AI) — done in B14 |
| Change a color / spacing / the glass look | `styles/glass.css` |
| Add a nav item | `components/shared/navConfig.tsx` |
| Add a route | `App.tsx` |
| Change demo data | `shared/demo/mockData.ts`, `shared/demo/mockPlatform.ts` (the server's demo seed reads the same files) |
| Change a form's validation | `shared/validation/*.ts` |
| Change a table, a constraint or the seeds | `server/prisma/schema.prisma`, `server/prisma/migrations/`, `server/prisma/seed/` — see `docs/env-setup.md` §8 |
| Change how a page fetches | its hook in `hooks/`, not the page |
| Connect a domain to the real backend | the function bodies in `client/src/lib/api/*` — nothing else (order: `docs/phases.md` §3) |
| Adjust a table's mobile layout | `components/ui/DataTable.tsx` (one place, both views) |
