# HireLens — Architecture

> Companion to [prd.md](prd.md). Describes the app flow, tech stack, folder/file
> structure, data model, and how the frontend-first build slots the backend in
> cleanly later.
> **Last updated:** 2026-09-27 (per-job pipelines, two-step manual close, admin recruiter management, AI resume scoring, tests)

---

## 1. Tech stack (with the "why" for each)

### Frontend (building NOW)
| Layer | Choice | Why |
|---|---|---|
| Framework | **React 19** | Component model, resume-relevant standard |
| Build tool | **Vite** | Fast dev server, only rebuilds changed files (never CRA) |
| Language | **TypeScript** | Types now become the DB schema blueprint later; catches shape bugs at compile time |
| Styling | **Tailwind CSS + shadcn/ui** | Tailwind = utility classes; shadcn = accessible components copied into repo. **Restyled to glassmorphism** — see [design.md](design.md) |
| Client state | **Zustand** | UI-only state (modals, filters, drag state, mock auth) |
| Server state | **TanStack Query** | Fetching, caching, background refetch, **optimistic updates** (Kanban) |
| Forms | **React Hook Form + Zod** | Perf + one schema validates form AND (later) backend |
| Drag & drop | **@dnd-kit/core** | Kanban board; actively maintained (NOT react-beautiful-dnd, deprecated) |
| Charts | **Recharts** | Analytics; no D3 knowledge needed |
| Routing | **React Router** (HashRouter) | Standard, Vite-compatible; role-based protected routes |
| Spreadsheets | **SheetJS (`xlsx`)** — from the official CDN tarball, lazy-loaded | Reads exam exports (.xlsx, .xls, .csv) in the browser; only downloaded when a recruiter imports results |
| Tests | **Vitest + React Testing Library** (jsdom) | Module-by-module unit/integration tests + one whole-system test |
| Package manager | **bun** | Installs and scripts — no npm, no `package-lock.json` |

### Backend (planned — slots in LATER)
| Layer | Choice | Why |
|---|---|---|
| Runtime/framework | **Node + Express + TypeScript** | Minimal routing; share types with frontend |
| ORM | **Prisma** | Typed queries + migrations from a `.prisma` schema |
| Database | **PostgreSQL (Neon)** | Relational data (roles, stages, foreign keys) |
| Auth | **Custom JWT (httpOnly cookie) + bcryptjs** | Learn fundamentals; httpOnly cookie avoids XSS token theft |
| File storage | **Cloudflare R2** | Presigned URLs; Render free tier has no persistent disk |
| Email | **Resend** | Transactional email free tier; not Gmail SMTP |
| AI resume scoring | **Google Gemini** `gemini-2.0-flash-lite` | Cheap, fast, strict-JSON output; called only from the backend (`GEMINI_API_KEY` never reaches the browser) |

### Hosting
Vercel (frontend, no cold start) · Render (backend, free tier sleeps after 15 min idle) · Neon (Postgres) · Cloudflare R2 (files) · GitHub (source).

---

## 2. System flow — how everything talks

```
  Browser (React app on Vercel)
        │  HTTPS, JWT sent as httpOnly cookie
        ▼
  Express backend (Render)  ── Prisma ──▶  PostgreSQL (Neon)   [all data except file bytes]
        │
        │  issues presigned URL
        ▼
  Browser ── uploads/downloads file bytes DIRECTLY ──▶  Cloudflare R2   [resume never passes through backend]
        │
  On stage-change event:
     Express writes a Notification row (Postgres)  AND  calls Resend API (email)  ── one event, two side effects
```

**Frontend-phase flow (NOW):** React → mock API adapter (`lib/api/*`) → mock data arrays. No network. The adapter's function signatures are identical to the future real ones, so when the backend exists, only the *inside* of each adapter function changes (mock return → `fetch`), and **no page component changes.**

---

## 3. The mock-API adapter pattern (the key to frontend-first)

This is the single most important architectural decision. Write the data layer as functions that today return mock data, tomorrow call the real API — components never know the difference.

```typescript
// client/src/types/job.ts  — written NOW, before any backend exists
export interface Job {
  id: string;
  title: string;
  description: string;
  location: string;
  salaryMin: number | null;          // salary is optional
  salaryMax: number | null;
  vacancies: number;                  // reaching it notifies — never closes
  pipeline: PipelineStage[];          // this job's own stages, ordered
  status: "draft" | "published" | "closing" | "closed";
  postedByRecruiterId: string;
  createdAt: string;
}
```

```typescript
// client/src/lib/api/jobs.ts
import type { Job } from "../../types/job";
import { mockJobs } from "./mockData";

export async function getJobs(): Promise<Job[]> {
  // TODO(backend): replace with fetch(`${import.meta.env.VITE_API_URL}/api/jobs`)
  await new Promise(r => setTimeout(r, 400)); // simulate latency so loading states are real
  return mockJobs;
}
```

Components and TanStack Query hooks call `getJobs()` and never care whether it's mock or real. When the backend lands, you change the *inside* of `getJobs()` only. This is the **repository / adapter pattern** — standard, not a shortcut.

> **Bonus:** the `types/*.ts` interfaces you write now become an almost 1:1 draft of the future Prisma schema. You're doing database design disguised as frontend typing.

---

## 4. Folder / file structure

Monorepo from day one (backend folder empty for now), so the backend slots in without restructuring. This is the tree **as built** (frontend phase):

```
PROJECT/
├── client/                         ← React app (built)
│   ├── src/
│   │   ├── types/                  ← THE KEY FOLDER — defined first
│   │   │   ├── user.ts             User, Role, UserStatus, CandidateProfile, ResumeFile (+ AI general score)
│   │   │   ├── job.ts              Job, JobStatus (draft|published|closing|closed), PipelineStage, JobInput
│   │   │   ├── application.ts      Application (stageId + derived StageInfo), StageEvent, progress buckets
│   │   │   ├── evaluation.ts       Evaluation (score + note, tagged with the stage)
│   │   │   ├── exam.ts             StageType, ExamConfig, ExamResult (attempts), ExamImport
│   │   │   ├── notification.ts     AppNotification + NotificationKind
│   │   │   └── analytics.ts
│   │   ├── lib/
│   │   │   ├── pipeline.ts         ← pure per-job pipeline rules (templates, move rules, capacity, close plan)
│   │   │   ├── scoring.ts          ← mock AI scoring (general + job match), score bands
│   │   │   ├── exam/               ← exam import, one concern per file (pure except extract.ts)
│   │   │   │   ├── extract.ts      file inspection + SheetJS reading; PDFs/image-only → mockOcr
│   │   │   │   ├── mockOcr.ts      SIMULATED PDF text / OCR (frontend stand-in) + text → table
│   │   │   │   ├── columns.ts      header normalization + column mapping + mapping validation
│   │   │   │   ├── normalize.ts    cells → typed row values ("45/50", "84%", "AB", Pass/Fail)
│   │   │   │   ├── matching.ts     rows → this job's applications (ID → email → name)
│   │   │   │   ├── eligibility.ts  who may receive a result for an exam stage
│   │   │   │   ├── scoring.ts      %, pass/fail, categories, stage stats (per-stage config)
│   │   │   │   └── preview.ts      combines the steps into the import preview
│   │   │   ├── api/                ← one function per future endpoint (mock-backed now)
│   │   │   │   ├── jobs.ts, applications.ts, users.ts, evaluations.ts, exams.ts,
│   │   │   │   ├── notifications.ts, analytics.ts, upload.ts
│   │   │   │   ├── internal.ts     shared helpers (notify, capacity sync, move) — not exported
│   │   │   │   ├── store.ts        in-memory "database" (resets on reload)
│   │   │   │   └── mockData.ts     ← all seed arrays live here
│   │   │   ├── validation/         ← Zod schemas (reusable on the backend later)
│   │   │   └── utils/              ← formatters
│   │   ├── hooks/                  ← TanStack Query hooks: useJobs(), useApplications()...
│   │   ├── stores/                 ← Zustand: sessionStore (mock auth), uiStore
│   │   ├── components/ui/          ← glass design-system primitives
│   │   ├── components/shared/      ← navConfig, NotificationBell, JobCard
│   │   ├── features/               ← feature-scoped composites
│   │   │   ├── jobs/               PipelineBuilder, ListEditor, RemoveStagesDialog, CloseRequestModal
│   │   │   ├── exam/               ExamStageConfig, ExamImportModal, ExamResultsSection, ExamBits
│   │   │   ├── kanban/             PipelineBoard, StageColumn, CandidateCard, EvaluationPanel,
│   │   │   │                       MoveConfirmModal, ScoreFilterBar, boardModel.ts
│   │   │   ├── admin/              RecruiterFormModal, TempPasswordModal, DeleteRecruiterModal, FinalizeCloseModal
│   │   │   ├── ai/                 ResumeScoreCard, SignupResumeScore
│   │   │   ├── analytics/, apply/, auth/
│   │   ├── layouts/                ← AppShell + CandidateLayout, RecruiterLayout, AdminLayout, PublicAppLayout
│   │   ├── pages/                  ← one thin component per page (see prd.md inventory)
│   │   ├── routes/                 ← RoleRoute
│   │   ├── test/                   ← Vitest setup, fixtures, render helper, page smoke + whole-system tests
│   │   ├── App.tsx
│   │   └── main.tsx                (HashRouter)
│   ├── vite.config.ts, vitest.config.ts
│   └── package.json                (bun: dev / build / lint / test / typecheck)
├── server/                         ← scaffold only (package.json, tsconfig.json) — filled in the backend phase
└── README.md
```

### Structural rules
- **Pages are thin.** A page composes components + calls a hook; no data-fetching logic inline.
- **One layout shell per role** (Candidate / Recruiter / Admin) + a Public layout. Nav adapts per role; shared bits (logo, notifications bell) are reused components.
- **Never import mock data directly in a page** — always go through `lib/api/*` (so the swap to real backend is one place).
- **Finish one role's full flow before starting the next** (Candidate → Recruiter → Admin). Don't build three half-finished dashboards in parallel.

---

## 5. Routing & access control (frontend)

```
<Routes>
  <Route element={<PublicLayout />}>
    <Route path="/"            element={<Landing />} />
    <Route path="/jobs"        element={<PublicJobList />} />
    <Route path="/jobs/:id"    element={<JobDetail />} />
    <Route path="/login"       element={<Login />} />
    <Route path="/signup"      element={<CandidateSignup />} />   {/* candidate only */}
  </Route>

  <Route element={<RoleRoute role="candidate"><CandidateLayout /></RoleRoute>}>
    <Route path="/app"                 element={<CandidateDashboard />} />
    <Route path="/app/applications"    element={<MyApplications />} />
    <Route path="/app/applications/:id" element={<ApplicationDetail />} />
    <Route path="/app/profile"         element={<Profile />} />
    <Route path="/app/notifications"   element={<Notifications />} />
  </Route>

  <Route element={<RoleRoute role="recruiter"><RecruiterLayout /></RoleRoute>}>
    <Route path="/recruiter"                 element={<RecruiterDashboard />} />
    <Route path="/recruiter/jobs"            element={<ManageJobs />} />
    <Route path="/recruiter/jobs/new"        element={<JobForm />} />
    <Route path="/recruiter/jobs/:id/edit"   element={<JobForm />} />
    <Route path="/recruiter/jobs/:id/board"  element={<KanbanBoard />} />
    <Route path="/recruiter/analytics"       element={<RecruiterAnalytics />} />
    <Route path="/recruiter/notifications"   element={<NotificationsPage />} />
  </Route>

  <Route element={<RoleRoute role="admin"><AdminLayout /></RoleRoute>}>
    <Route path="/admin"                  element={<AdminDashboard />} />
    <Route path="/admin/jobs"             element={<AdminJobs />} />
    <Route path="/admin/jobs/:id"         element={<AdminJobDetail />} />     {/* read-only pipeline + finalize close */}
    <Route path="/admin/recruiters"       element={<Recruiters />} />
    <Route path="/admin/recruiters/:id"   element={<RecruiterDetail />} />
    <Route path="/admin/users"            element={<UserManagement />} />
    <Route path="/admin/analytics"        element={<OrgAnalytics />} />
    <Route path="/admin/notifications"    element={<NotificationsPage />} />
  </Route>

  <Route path="*" element={<NotFound />} />
</Routes>
```

- `RoleRoute` reads the current user from the Zustand `authStore` and redirects to `/login` (or a "not authorized" screen) if the role doesn't match.
- **Frontend role-gating is UX only.** Real security is backend RBAC middleware later. Document this in viva answers. See [rules.md](rules.md).

---

## 6. Data model (draft — becomes the Prisma schema later)

```
User            { id, name, email, passwordHash, role: 'candidate'|'recruiter'|'admin',
                  status: 'active'|'invited'|'disabled', phone?, company?, designation?,
                  deletedAt?, createdAt }
Resume          { key, fileName, sizeBytes, uploadedAt,
                  generalScore?: 0-100, generalFeedback?: string[], scoredAt? }      ← AI general score
Job             { id, title, description, responsibilities[], requirements[], company, location, type,
                  salaryMin?, salaryMax?, vacancies, status: 'draft'|'published'|'closing'|'closed',
                  postedByRecruiterId, createdAt, closeRequestedAt?, closedAt?, capacityNotifiedAt? }
PipelineStage   { id, jobId, name, order, type: 'normal'|'exam', exam?: ExamConfig }  ← one row per stage of ONE job
ExamConfig      { examName?, maxMarks?, passPercent?, eligibility: 'in-stage'|'reached'|'any',
                  categories: { id, name, minPercent }[] }                      ← per exam stage (JSON column)
Application     { id, jobId, candidateId, resumeKey, coverNote?, stageId, rejectionReason?,
                  matchScore?: 0-100, matchFeedback?: string[], createdAt, updatedAt }
                  stageId = a PipelineStage id of the same job, or the system ids 'rejected' | 'withdrawn'
StageEvent      { id, applicationId, stageId, stageName, kind, label, at }   ← timeline (stage name snapshot)
Evaluation      { id, applicationId, recruiterId, score: 1-10, note, stageId, stageName, createdAt }
ExamImport      { id, jobId, stageId, stageName, fileName, source: 'excel'|'csv'|'pdf-text'|'ocr',
                  rowCount, imported, unmatched, needsReview, excluded, invalid, importedBy, createdAt }
ExamResult      { id, jobId, stageId, applicationId, candidateId, importId, attempt,
                  absent, obtained?, total?, percentage?, fileResult?: 'pass'|'fail', fileCategory?,
                  correct?, incorrect?, rank?, externalId?, attemptLabel?, source, sourceRow, createdAt }
                  ← one row per ATTEMPT; unique (applicationId, stageId, attempt). Pass/fail and category
                    are DERIVED from the stage's current ExamConfig, never stored
Notification    { id, userId, kind, message, read: boolean, href?, jobId?, createdAt }
                  kind = stage-change | new-applicant | application-withdrawn | job-closed | capacity-reached |
                         close-requested | close-cancelled | candidate-hired | job-reassigned | account
```

Relationships: a `Job` has many `PipelineStage`s and many `Application`s; an `Application` belongs to one `Job` and one candidate `User`, sits in one stage of **its own job's** pipeline, and has many `Evaluation`s, `StageEvent`s and `ExamResult`s (each tied to one exam `PipelineStage` of the same job and one `ExamImport`); a `User` has exactly one `role`. This is textbook relational (foreign keys) — the reason Postgres is chosen over Mongo.

**Pipeline invariants** (enforced in `lib/pipeline.ts` now, in the API later): the first stage is `applied`, the last is `final` (renamable); 2–10 stages; stage ids are stable, so renaming or reordering never touches an application; a stage that still holds applications can only be removed together with a destination for them. **Confirmed** = applications in the final stage. **Capacity** = confirmed vs. `vacancies`; `capacityNotifiedAt` makes the notice fire once per crossing.

**Exam invariants:** only middle stages can be exam stages; a job can have any number of them. Results are keyed by `(jobId, stageId, applicationId)` — never by stage name — so "Exam 1" of one job never sees another job's "Exam 1". An exam stage that holds results can't be removed or switched back to normal. A re-import adds attempt N+1 (older attempts kept; the latest is shown). Importing never moves a card.

---

## 7. State ownership (Zustand vs TanStack Query)

- **TanStack Query = server state.** Anything that comes from (or saves to) the API/mock adapter: jobs, applications, pipeline, notifications, analytics. Handles caching + optimistic updates (Kanban drag updates UI instantly, rolls back on failure).
- **Zustand = client state.** Only browser-local UI: is a modal open, which filter is selected, mock-auth current user, which card is being dragged.
- **Rule:** if it comes from the API, it's TanStack Query. If it's pure UI interaction, it's Zustand. Never dump server data into Zustand — it defeats caching (the #1 beginner mistake).

---

## 8. Error handling architecture (frontend)

- **Per-section boundaries:** every major section owns its data, loading, and error (graceful degradation — see [rules.md](rules.md) Rule 1). One failing widget must not blank the page.
- **React Error Boundaries:** wrap each role layout (and ideally each heavy section like the Kanban board) in an Error Boundary so a render crash shows a friendly recover-able message, not a white screen.
- **TanStack Query error/loading states:** each `useQuery` exposes `isLoading` / `isError` / `data` — feed these into a shared `<StateWrapper>` that renders loading / empty / error / success consistently.
- **Mock errors on purpose:** the mock API should be able to simulate failures and latency so error/loading states are actually built and testable in the frontend phase.

---

## 9. How the backend slots in (later, with professor)

1. Fill `server/` with Express + Prisma; define the Prisma schema from the `types/*.ts` drafts.
2. Reuse the **same Zod schemas** from `client/src/lib/validation/` on the server to validate request bodies (one source of truth).
3. Change each `lib/api/*` function's body from returning mock data to a real `fetch` to `VITE_API_URL`. **No page component changes.**
4. Add backend RBAC middleware (JWT role check on every protected route), `helmet`, `cors` (exact Vercel domain), `express-rate-limit` on login.
5. Wire R2 presigned uploads for resumes and Resend for stage-change emails.
6. Wire **AI resume scoring** (spec below).
7. Deploy in order: GitHub → Neon → R2 → Render (backend) → Vercel (frontend) → fix CORS to the Vercel domain.

### 9.1 AI resume scoring — backend spec (not built; the frontend uses a mock today)

The frontend already calls these through the adapter (`scoreResume`, `updateResume`, `rescoreResume` in `lib/api/users.ts`; the match score is computed inside `applyToJob`). The mock is a **deterministic heuristic** in `lib/scoring.ts`: same input → same score.

| What | Endpoint | Who sees it | When |
|---|---|---|---|
| **General score** (0–100 + 2–3 feedback bullets), judged on the resume alone | `POST /api/resumes/score-general` (multipart PDF) | The candidate | On every resume upload/replace (stored on the Resume); inline in the signup wizard (preview only, not stored) |
| **Match score** (0–100 + feedback) of the resume against one job's title, requirements and responsibilities | Computed inside `POST /api/applications` | Recruiter + admin only — **never** returned to the candidate | Once, at submission |

- **Text extraction:** `pdf-parse`. Empty text (scanned PDF) → `422` "We couldn't read any text in this PDF." — not retryable; the upload itself still succeeds. (The mock treats files under 3 KB as unreadable.)
- **Model:** `gemini-2.0-flash-lite`, prompt asks for strict JSON `{ "score": number, "feedback": string[] }`; validate with Zod, clamp to 0–100, keep 2–3 bullets.
- **Rate limit:** on HTTP 429 retry **once** after a short back-off, then fail with a retryable error ("Scoring is busy — try again"). A scoring failure never blocks the upload or the application; the score is simply missing and can be re-run.
- **Secrets:** `GEMINI_API_KEY` in `server/.env` only. It must never be a `VITE_*` variable or reach the browser.
- **Prisma fields:** `Resume.generalScore Int?`, `Resume.generalFeedback String[]`, `Resume.scoredAt DateTime?`; `Application.matchScore Int?`, `Application.matchFeedback String[]`.
- **RBAC:** candidate-facing application responses strip `matchScore`/`matchFeedback` (the mock does this in `toCandidateApplication`).

### 9.2 Job lifecycle endpoints (mirrors the mock adapters)

```
POST   /api/jobs                           create (status draft | published) with pipeline + vacancies
PATCH  /api/jobs/:id                       edit; body may carry stageMoves { removedStageId: targetStageId }
PATCH  /api/jobs/:id/close-request         owner → status "closing"; all admins notified
DELETE /api/jobs/:id/close-request         owner withdraws → "published"; admins notified
PATCH  /api/admin/jobs/:id/close           admin finalize; body { mode: "keep-all" } or { mode: "select", keepIds[] }
                                            (choice required only when confirmed > vacancies)
GET    /api/admin/jobs, /api/admin/jobs/:id
POST   /api/admin/recruiters               → { user, temporaryPassword }  (shown once)
PATCH  /api/admin/recruiters/:id           edit;  POST …/:id/reset-password
PATCH  /api/admin/users/:id/status         active | disabled
DELETE /api/admin/recruiters/:id?reassignTo=… soft delete; required reassignment of published/closing jobs
PATCH  /api/applications/:id/stage         move rules enforced server-side; capacity notice once per crossing
PATCH  /api/applications/:id/withdraw      candidate; record kept as Withdrawn
```

### 9.3 Exam results (mirrors `lib/api/exams.ts`)

```
GET    /api/jobs/:jobId/exam-results                  owner recruiter / admin — every attempt of that job
GET    /api/jobs/:jobId/exam-imports                  the import batches, newest first
POST   /api/jobs/:jobId/stages/:stageId/exam-imports  owner only; job published|closing; the stage must be an
                                                      exam stage of THIS job; body = the rows the recruiter
                                                      confirmed ({ applicationId, absent, obtained, total,
                                                      percentage, fileResult, … }). Every row is re-checked:
                                                      application in this job, eligible for this stage, once per
                                                      batch, marks in range. All-or-nothing.
```

- **Parsing today** happens in the browser (`lib/exam/*`) so the preview is instant; the server re-validates the confirmed rows. The backend may later accept the raw file and run the same parser server-side.
- **PDF / OCR:** today `lib/exam/mockOcr.ts` returns **simulated** text — the PDF's real content is not read. Planned: `pdf-parse` for text-layer PDFs and an OCR engine (e.g. Tesseract on the server, or a cloud OCR API) for scanned pages. Both return plain text that goes through the same `parseTextTable → columns → matching` flow, so only `mockOcr.ts` is replaced.
- **Persistence:** the frontend mock keeps results in memory, so a browser reload resets them together with all other demo data. **In the real (backend) build, imported results MUST survive a page refresh** — they are `ExamResult` / `ExamImport` rows.
- **RBAC:** candidate-facing responses never include exam results (same rule as evaluations).

**Future (decided later):** when an admin finalizes a close, email the closing stats to the admins (a `TODO(backend)` marks the spot in `finalizeJobClose`).

> The frontend never needs to be rewritten because the adapter boundary was drawn correctly on day one.

---

## 10. Testing

Vitest + React Testing Library (jsdom), run with **bun**:

```bash
cd client
bun run test        # vitest run — all tests
bun run typecheck   # tsc -b
bun run build       # tsc -b && vite build
bun run lint
```

- **Exam test files:** `Resources/Testing Docs/OCR test/` holds 40 generated exam exports (normal files, variant headers, ambiguous/unmatched/wrong-job rows, bad values, broken files, PDFs) with a README of the expected preview for each — see §9.3.
- `src/test/setup.ts` resets the in-memory store and turns simulated latency off before every test, so tests are fast and independent.
- **Module tests:** `lib/pipeline.test.ts`, `lib/scoring.test.ts`, `lib/api/{applications,jobs,users,exams}.test.ts` (adapters enforce the rules like the backend will), `lib/exam/exam.test.ts` (mapping, normalization, scoring, matching, eligibility, preview, simulated OCR), `lib/exam/extract.test.ts` (real .xlsx/.xls/.csv bytes, bad files, PDF routing), `features/exam/examUi.test.tsx` (board controls, the full import flow, the builder's exam toggle), `features/jobs/PipelineBuilder.test.tsx`, `pages/recruiter/{JobForm,KanbanBoard}.test.tsx`, `pages/admin/adminFlows.test.tsx`, `pages/candidate/candidateViews.test.tsx`, `features/auth/LoginForm.test.tsx`, `routes/roleAccess.test.tsx`.
- **Whole-system:** `test/system.test.ts` runs one hiring lifecycle across all three roles (recruiter created → two jobs with different pipelines → applications with match scores → capacity notice without auto-close → pipeline edit → close request → admin finalize over capacity → candidate outcome → analytics). `test/pages.smoke.test.tsx` renders every page for its role.

---

## 11. Deviations from UML

The UML set in `Resources/UML` (use case, activity, sequence and class diagrams, 2026-09-20) is the reference design. The `.drawio` files are **not** edited; the frontend deliberately differs from them here:

| # | UML says | Built (frontend phase) | Why |
|---|---|---|---|
| 1 | Fixed stages Applied → Screening → Interview → Offer → Hired, plus Rejected/Withdrawn | **Per-job pipelines**: templates or custom stages; Applied locked first; final stage locked last (renamable); Rejected / Withdrawn / Offer declined are system columns | Different roles hire differently (exam-only vs. multi-round) |
| 2 | **Auto-Close Job** `<<extend>>` Move Application Stage `[all vacancies filled]`; hiring blocked once vacancies are filled | **No automatic close.** Reaching vacancies sends one "capacity reached" notice to the owner + all admins; moves over capacity are allowed after a warning confirm | Closing must always be a human decision |
| 3 | Recruiter's Close Job includes Auto-Reject + Notify; Offers stay pending | **Two-step close**: the recruiter *requests* (status `closing`), an admin *finalizes* (auto-reject open applicants, notify). Over capacity → the admin must keep all or keep exactly `vacancies`. Admins can also close directly | Admin oversight of every close |
| 4 | Job lifecycle: Publish, Unpublish, Reopen, Delete `[no applicants]` | Only Save as draft / Publish / Close. No unpublish, reopen or delete | Fewer states; "closed" is final |
| 5 | Move rule: one step ±, Reject from anywhere, **Hired**/Rejected/Withdrawn final | Same rule, on each job's own order; "Hired" is the job's final stage, whatever it is named. A final-stage card can only go to **Offer declined** (candidate or recruiter, optional reason, only while the job isn't closed), which frees the seat. Moves into final/Rejected/Offer declined need a confirm, then get a 10-second **Undo** before anything is saved or sent | Follows #1; offers get turned down in real life |
| 6 | Candidate notified on stage change | Same, plus candidates moved because a stage was removed, and applicants rejected at close (with a reason) | Follows #1 and #3 |
| 7 | Resume scoring not modelled | **AI scoring added**: a general score (candidate-visible; profile + signup preview) and a per-application match score (recruiter/admin only) with a score filter | New requirement |
| 8 | Guest diagram: no public recruiter signup | `/signup/recruiter` is now a **request-access** page: it creates no account and tells the person to ask their admin. Candidate signup creates a real (in-memory) candidate account; `/dashboard` has no role picker | Recruiters come only from an admin (prd.md §3) |
| 9 | Email verification before login; no demo accounts | Not built; the **1-click demo logins are kept** (they go through the same login checks, so a disabled demo account is refused), and so is the in-app demo role switcher | Auth cleanup deferred until the backend is built |
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | Not built yet | Out of this phase's scope |
| 11 | Notifications in-app only | In-app only; emailing the closing stats to admins is future work | To be decided later |
| 12 | No exams and no result import | **Exam stage type**: any middle stage can be an exam (per-stage max marks, pass %, editable categories, eligibility). "Import results" reads Excel/CSV (SheetJS) with a column-mapping layer, matches rows to THIS job's applicants (ID → email → exact name), previews and needs a confirm; attempts are kept; nothing auto-moves. PDF text extraction / OCR is **simulated** in the frontend phase | New requirement (campus/exam hiring) |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling a recruiter who owns published/closing jobs requires reassigning them (drafts stay). Delete reassigns active **and** draft jobs. Invited recruiters can receive jobs | Every live board keeps an owner who can work it |
