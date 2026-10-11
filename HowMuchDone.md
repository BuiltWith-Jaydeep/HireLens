# About HireLens 👁️🔍

Welcome to **HireLens**, a recruitment SaaS application designed to replace messy hiring spreadsheets with a visual, structured candidate pipeline.

This document is the developer manual for the whole project: what is built, where it lives, how each page and rule works, and what is still planned — so that both **humans** and **AIs** can grasp the codebase quickly. For a code-level map see [FRONTEND-GUIDE.md](FRONTEND-GUIDE.md); for requirements and design see [docs/](docs/).

> **Last updated:** 2026-10-11 (audit batch F7: status rows brought up to B18 and the audit fixes — password reset, hardening, the sweep, signup identity; test, table and CHECK counts; the full re-check of this file is still phase B20) · 2026-10-08 (status rows brought up to B15b: exams, event emails, email reliability, the update-email switches; test and table counts) · 2026-10-04 (after B13a + B13b: the backend rows, the table / constraint / test counts and the search features — the full re-check of this file is phase B20) · 2026-10-02 (backend status after B3 — server skeleton + database built; file paths after the move to `shared/`; routes, seed counts and notices re-checked against the code) · 2026-09-28

---

## 📍 How much is done

| Area | Status |
| :--- | :--- |
| Landing page, intro gate, About / Contact / Help, 404 | ✅ Built |
| Login, **three signups** (candidate · recruiter · company admin), **email codes**, invited-recruiter setup, forgot password | ✅ Built. **On the server since B5:** login, sessions, invited-recruiter setup, the hidden gate (no demo logins). **On the server since B7:** the three signups and email verification (real emails, Turnstile, per-inbox limits) |
| **Multi-company platform**: companies as tenants, company approval by the HireLens super-admin, recruiter approval by their company admin, impersonation flags, company profile with locked key fields, audit log, hidden super-admin gate | ✅ Built, on the server since B8 — [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md) |
| Super-admin portal (overview, requests, companies, industries, pipeline templates, audit log) | ✅ Built, on the server since B8 |
| Terms of Use + Privacy Policy (India, DPDP Act 2023) | ✅ Built |
| Public job board + job detail | ✅ Built |
| Candidate portal (dashboard, applications, detail + withdraw, profile + AI resume score, notifications) | ✅ Built, on the server since B6–B11 |
| Recruiter portal (dashboard, jobs, one-page job form with pipeline builder, per-job Kanban, analytics, notifications) | ✅ Built, on the server since B10–B12 |
| Company admin portal (dashboard, jobs, job detail + finalize close, recruiters + **access requests**, recruiter detail, users, company analytics, **company profile**, **audit log**, notifications) | ✅ Built, on the server since B8–B12 — scoped to the admin's company |
| Per-job pipelines, vacancies + capacity notice, two-step manual close | ✅ Built (rules in `shared/pipeline.ts`) |
| AI resume scoring | ✅ Real since B13 — Gemini, Groq as backup (the old heuristic lives on in `shared/demo/scoring.ts`, for the demo seed and the client tests' fake server) |
| Exam stages + exam result import (Excel/CSV, preview, matching, categories, attempts) | ✅ On the server since B14 — results are stored, a PDF is really read (its own text, OCR for a scan of up to 3 pages), every imported file is kept until the job closes, import history with Remove |
| Tests | ✅ Client: Vitest + React Testing Library — 473 tests in 40 files (rule tests, a whole-system test and page tests, all answered by the test-only fake server through MSW; run 2026-10-11). ✅ Server: `bun test` — 804 tests in 38 files (one full run on 2026-10-11: all pass) (normal + edge scenarios for every database table; the auth routes: every login state, RBAC matrix, company scope; uploads: every generated test file through the checks, compression, access to files, one real Backblaze round trip) |
| Shared code (`shared/`) | ✅ Types, Zod schemas, pipeline / company-matching / exam / scoring rules and the seed data — one copy used by client and server |
| Backend — server skeleton (Express 5, env check, error shape, `/api/health` with a database ping) | ✅ Built (phase B1) |
| Backend — database (Prisma 7, 29 tables on Neon PostgreSQL, enums, constraints, base + demo seeds) | ✅ Built (phase B3) — [docs/architecture.md](docs/architecture.md) §6.1 |
| Backend — auth (login, logout, httpOnly session cookie, RBAC + company scope, rate limit, invited setup, hidden gate) | ✅ Built (phase B5) — [docs/architecture.md](docs/architecture.md) §9.1b |
| Backend — uploads (B6), real emails + the three signups (B7), approvals / templates / audit / notifications (B8), team (B9), jobs & pipelines (B10), applications & evaluations (B11), analytics (B12), AI scoring with Gemini + Groq (B13) | ✅ Built — [docs/phases.md](docs/phases.md) |
| Ctrl+K command palette (B13a) and search by meaning — exact words in a resume, then meaning — on the Kanban board, Find candidates, the job board, the candidate dashboard and a job's page (B13b) | ✅ Built (2026-10-04) — [docs/architecture.md](docs/architecture.md) §9.1c |
| Backend — exam results + real PDF text / OCR (B14), event emails with the redesigned emails (B15), email retry + sending accounts that take turns + the weekly health check + AI keys from the app (B15b) | ✅ Built (2026-10-04) — [docs/phases.md](docs/phases.md) |
| Super-admin: switch candidate or company update emails off for everyone (`/super/email`) | ✅ Built (2026-10-08) — codes and account emails always go |
| The in-app mock retired (B16): the app bundle holds no mock code or demo data, and `bun run build` fails if it does | ✅ Built (2026-10-08) |
| Password reset (a 6-digit code) and change password on an Account page, the super-admin's matching lists and timers (B17) | ✅ Built (2026-10-08) — **admin transfer and S2 were dropped by the owner** |
| Hardening (B18): the robot check on every public form, every limit counted before it is allowed, a real Remember Me, pages on demand, a 30 s statement timeout, the 110-line security checklist | ✅ Built (2026-10-09, commit `f408fc3`) — [docs/security-checklist.md](docs/security-checklist.md) |
| Audit fixes (2026-10-11): no stranger can lock a password reset or the gate, the emailed code alone signs nobody in, a closed signup's files are deleted, a guarded daily sweep, the email budget, client error states | ✅ Built, **uncommitted** — [docs/phases.md](docs/phases.md) B18 "Added by the audit"; the six dropped candidate-wizard fields (D4) are not built |
| Deployment (B19), final docs (B20) | ⏳ Planned — [docs/phases.md](docs/phases.md). The daily sweep has no scheduler until B19 |
| Demo-login removal | ✅ Done in B5 (buttons and role switcher) |

All app data is in **PostgreSQL** (Neon) since B14 — nothing resets on reload. The in-memory mock is left only as the client tests' fake server (`client/src/test/fake-server/`); since B16 none of it is in the app bundle.

---

## 🛠️ Technology Stack

### 1. Frontend (`client/`)
*   **Library:** React 19 (TypeScript).
*   **Build Tool:** Vite.
*   **Package manager:** **bun** only (`bun install`, `bun run …`, `bunx …`). No npm.
*   **Styling:** Tailwind CSS v4 (`@import "tailwindcss"` in `index.css`) + vanilla CSS for landing animations + `styles/glass.css` (the light glassmorphism design system of the app, scoped to `.hl-app`).
*   **Animation:** Framer Motion.
*   **Server state:** TanStack Query (caching, optimistic Kanban moves with rollback).
*   **Client state:** Zustand (session, toasts; `sessionStorage` persistence for the signup wizards).
*   **Forms & Validation:** React Hook Form + Zod.
*   **Drag & drop:** @dnd-kit. **Charts:** Recharts. **Icons:** Lucide React + an inline icon set.
*   **Routing:** React Router with **HashRouter** (`/#/jobs`).
*   **Tests:** Vitest + React Testing Library (jsdom).

### 2. Backend (`server/`) — built through B18 (deployment is B19)
*   **Framework:** Express 5 (TypeScript, ESM). **bun** runs it locally (`bun run dev`, `bun test`); production runs on Node as Vercel Functions (Singapore).
*   **Built:** env check (`src/config.ts`, Zod), one error shape (`src/lib/errors.ts`), `helmet`, `cookie-parser`, request log, `validate` middleware, `GET /api/health` (pings the database).
*   **Database (built):** PostgreSQL 18 on Neon + Prisma 7 with `@prisma/adapter-pg` — 29 tables, 22 enums, 7 partial unique indexes, 71 CHECK constraints, pgvector, twelve migrations; base seed (every environment) + demo seed (dev and tests).
*   **Auth and limits (B5, B17, B18):** `bcryptjs` + `jsonwebtoken`; every limit is a counter in Postgres, counted before the action is allowed (architecture.md §9.1d).
*   **Built (B6):** Backblaze B2 uploads for resumes and logos — presigned PUT, server-side checks (real PDF / image, not encrypted, no scripts, ≤ 5 pages; "upload anyway?" for a scan or a non-resume), compression, preview + download through `/api/files`.
*   **Built since:** Cloudflare Turnstile (every public form, login after 3 wrong tries, the gate — B18). **Planned:** Resend once a domain is verified. No `cors` package: the site and `/api` share one origin.

### 3. Shared (`shared/`)
*   Pure TypeScript used by both sides (`@shared/…`): types, Zod schemas, `pipeline.ts`, `scoring.ts`, `company/`, `exam/`, and the seed data in `demo/`. Its own `package.json` (zod) — run `bun install` there once.

---

## 📂 Project Directory Structure

```text
PROJECT/
├── shared/                           # Used by BOTH client and server (imported as @shared/…)
│   ├── types/                        # user, company, access, platform, template, job, application,
│   │                                 #   evaluation, exam, notification, analytics
│   ├── validation/                   # Zod schemas (jobSchema, formSchemas, names)
│   ├── pipeline.ts                   # Per-job pipeline rules (pure, + pipeline.test.ts)
│   ├── scoring.ts                    # Score bands, colours, verdicts (+ scoring.test.ts)
│   ├── company/                      # normalize.ts, matching.ts (company matching + impersonation flags) + company.test.ts
│   ├── exam/                         # columns, normalize, matching, eligibility, scoring, preview + exam.test.ts
│   └── demo/                         # Seed data: baseData (every environment), mockData + mockPlatform (demo world),
│                                     #   scoring.ts (stand-in scores for the seed and the tests) — never imported by the app
│
├── client/
│   ├── public/                       # Static assets (feature-card videos, logo images)
│   ├── src/
│   │   ├── app/QueryProvider.tsx     # TanStack Query client
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── intro/ landing/                # Intro gate and the landing sections
│   │   │   ├── site/                          # Shared public navbar, footer, page transitions
│   │   │   ├── shared/               # navConfig, NotificationBell, JobCard
│   │   │   └── ui/                   # Design system: Button, Card, Badge, Modal, DataTable,
│   │   │                             #   StateWrapper, EmptyState, ErrorState, Banner, CapacityMeter …
│   │   ├── features/
│   │   │   ├── auth/                 # AuthLayout, LoginForm, LensGate, OtpInput, RoleSelector, authStore,
│   │   │   │                         #   CandidateSignupForm, RecruiterSignupForm, CompanySignupForm, signup/SignupKit
│   │   │   ├── access/               # RequestCard, RejectRequestModal
│   │   │   ├── legal/                # LegalDocument
│   │   │   ├── apply/                # ApplyModal
│   │   │   ├── jobs/                 # PipelineBuilder, ListEditor, RemoveStagesDialog, SaveTemplateModal, CloseRequestModal
│   │   │   ├── exam/                 # ExamStageConfig, ExamImportModal, ExamResultsSection, ExamBits
│   │   │   ├── kanban/               # PipelineBoard, StageColumn, CandidateCard, EvaluationPanel,
│   │   │   │                         #   MoveConfirmModal, ScoreFilterBar, boardModel
│   │   │   ├── admin/                # RecruiterFormModal, TempPasswordModal, DeleteRecruiterModal,
│   │   │   │                         #   ReassignJobsField, FinalizeCloseModal
│   │   │   ├── ai/                   # ResumeScoreCard, SignupResumeScore
│   │   │   └── analytics/            # Charts + chartData
│   │   ├── hooks/                    # TanStack Query hooks per domain (+ usePlatform, useLatest)
│   │   ├── layouts/                  # AppShell, role layouts (4 roles), public job-board layout
│   │   ├── lib/
│   │   │   ├── api/                  # Adapters: one function per server endpoint, through http.ts
│   │   │   ├── exam/                 # extract.ts (SheetJS; a PDF is read on the server since B14) + its test
│   │   │   ├── gesture/ crypto/      # The hidden super-admin gate (circle gesture, SHA-256)
│   │   │   ├── config.ts             # Public env values
│   │   │   ├── utils/format.ts
│   │   │   └── utils.ts              # cn()
│   │   ├── pages/
│   │   │   ├── public/ candidate/ recruiter/ admin/ super/ legal/ shared/
│   │   │   ├── LandingPage, DashboardRouter, DashboardPage, VerifyEmailPage, SetupAccountPage,
│   │   │   │   ForgotPasswordPage, NotFoundPage
│   │   ├── routes/RoleRoute.tsx
│   │   ├── stores/                   # sessionStore, uiStore
│   │   ├── styles/glass.css
│   │   ├── test/                     # setup, fixtures, render helper, system + smoke + confirm/undo tests
│   │   ├── App.tsx                   # Route tree
│   │   └── main.tsx                  # HashRouter mount
│   ├── .env.example
│   ├── package.json                  # Scripts: dev, build, lint, preview, test, typecheck
│   ├── vite.config.ts                # @shared alias, /api dev proxy
│   └── vitest.config.ts
│
├── server/                           # Express 5 API — skeleton + database built
│   ├── src/
│   │   ├── config.ts                 # The only reader of process.env (Zod-checked)
│   │   ├── app.ts, local.ts          # App factory; local entry (port 5000)
│   │   ├── lib/                      # errors, db (Prisma client), pgUrl, enums (mapper), ids
│   │   ├── middleware/               # validate, requestLog
│   │   ├── routes/                   # index, health
│   │   └── generated/prisma/         # Prisma client (generated, git-ignored)
│   ├── prisma/                       # schema.prisma, migrations/, seed/ (base, demo, guard, reset…)
│   ├── prisma.config.ts
│   ├── api/index.ts                  # Vercel function entry
│   ├── test/                         # bun test + Supertest (helpers/db.ts, helpers/factory.ts)
│   ├── .env.example                  # Every server variable (see docs/env-setup.md)
│   ├── package.json                  # Scripts: dev, test, typecheck, db:migrate, db:deploy, db:seed,
│   │                                 #   db:seed:base, db:reset:dev, db:studio
│   └── tsconfig.json
│
├── docs/                             # prd, architecture, rules, design, pages-and-dataflow, phases, memory,
│                                     #   signup-and-approval-flow, env-setup
├── FRONTEND-GUIDE.md
├── HIRELENS_A_TO_Z_SYSTEM_DOCUMENTATION.md
├── HowMuchDone.md                    # This file
├── use_case_diagrams.md
└── README.md
```

---

## 🧭 Page Routing Architecture

Routes are declared in [App.tsx](client/src/App.tsx). App pages sit behind [RoleRoute.tsx](client/src/routes/RoleRoute.tsx) (UX-only guard; real RBAC belongs to the backend).

| Path | Component | Access | Description |
| :--- | :--- | :--- | :--- |
| `/` | [LandingPage](client/src/pages/LandingPage.tsx) | Public | Marketing landing page (intro gate, camera pixel-grid hero, timeline, role stories, signup doors, team, signatures) |
| `/about`, `/contact`, `/help` | [pages/public](client/src/pages/public/) | Public | What HireLens is, how to reach the team (Instagram, GitHub), and an FAQ |
| `/login` | [LoginForm](client/src/features/auth/LoginForm.tsx) | Public | Login for candidates, recruiters and company admins (on the server since B5; no demo logins); every account state handled (code needed, setup, pending, rejected, disabled, company disabled); the hidden super-admin gate |
| `/signup` | [RoleSelector](client/src/features/auth/RoleSelector.tsx) | Public | Three cards: candidate · recruiter · company |
| `/signup/candidate` | [CandidateSignupForm](client/src/features/auth/CandidateSignupForm.tsx) | Public | 3-step candidate wizard with inline AI resume score preview |
| `/signup/recruiter` | [RecruiterSignupForm](client/src/features/auth/RecruiterSignupForm.tsx) | Public | 3-step recruiter wizard: matched to a company (website → name → LinkedIn), email code, approved by that company's admin |
| `/signup/company` | [CompanySignupForm](client/src/features/auth/CompanySignupForm.tsx) | Public | The CEO/owner registers the company; email code; HireLens approves |
| `/verify-email`, `/setup-account` | [VerifyEmailPage](client/src/pages/VerifyEmailPage.tsx), [SetupAccountPage](client/src/pages/SetupAccountPage.tsx) | Public | 6-digit email code; an invited recruiter's first login (code + own password) |
| `/terms`, `/privacy` | [pages/legal](client/src/pages/legal/) | Public | Terms of Use and Privacy Policy |
| `/forgot-password` | [ForgotPasswordPage](client/src/pages/ForgotPasswordPage.tsx) | Public | Password recovery request (toast confirmation) |
| `/dashboard` | [DashboardRouter](client/src/pages/DashboardRouter.tsx) | After login | Sends a signed-in user to their role home |
| `/jobs`, `/jobs/:id` | [PublicJobList](client/src/pages/public/PublicJobList.tsx), [JobDetail](client/src/pages/public/JobDetail.tsx) | Public | Job board (published jobs only) and job detail with Apply |
| `/app`, `/app/applications`, `/app/applications/:id`, `/app/profile`, `/app/notifications` | [pages/candidate](client/src/pages/candidate/) | Candidate | Candidate portal |
| `/recruiter`, `/recruiter/jobs`, `/recruiter/jobs/new`, `/recruiter/jobs/:id/edit`, `/recruiter/jobs/:id/board`, `/recruiter/analytics`, `/recruiter/notifications` | [pages/recruiter](client/src/pages/recruiter/) | Recruiter | Recruiter portal |
| `/admin`, `/admin/jobs`, `/admin/jobs/:id`, `/admin/recruiters`, `/admin/recruiters/:id`, `/admin/users`, `/admin/analytics`, `/admin/company`, `/admin/audit`, `/admin/notifications` | [pages/admin](client/src/pages/admin/) | Company admin | Company admin portal (own company only) |
| `/super`, `/super/requests`, `/super/companies`, `/super/industries`, `/super/templates`, `/super/audit`, `/super/notifications` | [pages/super](client/src/pages/super/) | Super-admin | HireLens platform portal (hidden gate only) |
| `*` | [NotFoundPage](client/src/pages/NotFoundPage.tsx) | Public | Animated 404 |

---

## 🧠 Core Hiring Rules (how the app behaves)

All rules live in [shared/pipeline.ts](shared/pipeline.ts) (pure, unit-tested; the server imports the same file). The server enforces them ([server/src/services](server/src/services/)); the UI uses the same functions to explain a move before it is tried.

### 1. Every job has its own pipeline
*   Templates: **Standard** (Applied → Screening → Interview → Offer → Hired), **Quick exam** (Applied → *Exam* → Selected), **Technical** (Applied → Technical Interview → Coding Round → HR Interview → Selected), **Full corporate** (Applied → Resume Screening → Technical Interview → Manager Interview → Offer → Hired), **Two exams** (Applied → *Exam 1* → Interview 1 → *Exam 2* → Interview 2 → Selected) plus **Walk-in / Store staff**, **Skilled trade** and **Creative / portfolio** — eight global templates stored as data (managed by the super-admin), and each company's own saved templates — or a custom pipeline of 2–10 stages. *Italic* = created as an exam stage.
*   **Applied** is always first and locked. The **final (hiring) stage** is always last; it can be renamed but not moved or removed. Middle stages can be added, removed, renamed and reordered at any time.
*   **Rejected**, **Withdrawn** and **Offer declined** are system outcome columns at the end of every board. Only the candidate can withdraw; the record is kept as Withdrawn.
*   Removing a stage that still holds candidates requires choosing an open destination stage; those candidates move and are notified. Stage ids are stable, so renames and reorders never touch applications.

### 2. Moving candidates
*   One step forward or back in the job's order, or **Reject** from any open stage.
*   A card in the final stage can only be marked **Offer declined** (by the candidate or the recruiter; it frees the seat). Rejected, Withdrawn and Offer declined cards cannot move. A closed job's board is read-only.
*   Moving into the final stage, Rejected or Offer declined asks for confirmation, then shows a 10-second **Undo** (nothing is saved or sent until it ends). Every move notifies the candidate; reaching the final stage also alerts the company's admin.

### 3. Vacancies and capacity — never an automatic close
*   *Confirmed* = applications in the final stage. The capacity meter shows confirmed / vacancies.
*   When confirmed reaches vacancies, the owner and the company's admin get **one** "capacity reached" notification (`capacityNotifiedAt`; it can fire again only after the count drops below and crosses again).
*   The job stays open. A move that goes over capacity is allowed after a warning in the confirm.
*   Lowering vacancies below the confirmed count is allowed with a warning.

### 4. Closing is manual and two-step
1.  **Recruiter → Close:** status becomes **closing** — hidden from the job board, no new applications, the board is still workable. The company's admin is notified. The recruiter can **withdraw the request** (back to published; the admin is notified).
2.  **Company admin → Finalize close:** every applicant in an open stage is rejected with "This position has been closed." and notified. If confirmed > vacancies the admin **must choose**: keep all, or pick **exactly** `vacancies` to keep (with a score filter and sort); the rest are rejected with "The position has been filled." The owner is notified; the job is **closed** and read-only. Admins can also close a published job directly. There is no reopen.
3.  Since B15 the closing report (counts only, no candidate names) is emailed to the admin who closed the job and to its owner recruiter.

### 5. Companies, signups and recruiter management
*   Full rules: [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md).
*   **Company admin (CEO)** registers the company at `/signup/company` → email code → a **HireLens super-admin approves** it. One admin per company, one company per website.
*   **Recruiters** sign up at `/signup/recruiter` → matched to an active or pending company (website → name → LinkedIn; no match = refused) → email code → **their company's admin approves** under Recruiters › Access requests, seeing warnings such as "same name and mobile as an existing colleague". Or the admin **creates** them (name, email, designation, mobile — the company is always the admin's own) → *invited* + a **temporary password shown once**; first login = email code + own password.
*   **Edit**, **Reset password** (back to invited), **Disable / Enable**, **Delete** (soft): disabling or deleting is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active** recruiter of the same company, who is notified. Closed jobs stay as history. Everything is written to the audit log.

### 6. Exam stages and exam results
*   Any **middle** stage can be an **exam stage** (a job may have none, one or several). Each keeps its own settings: exam name, **maximum marks** (used when the file has no Total), **pass mark %**, **who can receive results** (only candidates in this stage · in it or past it · any application of the job) and **editable categories** (default Excellent 90 · Good 75 · Average 60 · Low 0).
*   **Import results** (owner recruiter; published or closing jobs) reads the exam software's export: `.xlsx` / `.xls` / `.csv` via SheetJS (no OCR). Since B14 a `.pdf` is uploaded and read on the server: its own text when it has any, OCR (at most 3 pages) for a scan. A picture-only workbook is refused with "save it as a PDF".
*   **Column mapping** recognises common header variants (Name / Candidate Name / Student Name, Email / E-mail ID, Roll No / Enrollment No, Marks / Score / Obtained Marks, Total / Max Marks / Out Of, Percentage / %, Result / Status / Pass/Fail, Attendance, Correct / Incorrect, Rank, Category, Exam, Attempt, First + Last name). Unclear columns are **left unmapped** with an error; the recruiter can remap any field.
*   **Matching** only within the same job: HireLens application/candidate ID → email → exact name (case, spacing, punctuation and word order ignored). Several possible applicants, an ID/email disagreement or the same applicant twice in the file → **Needs review** (never auto-assigned). Unknown or ineligible people → **Unmatched** with the reason. Bad values → **Invalid**.
*   **Scoring:** total = file Total → else stage max marks → else an error (never guessed); % = marks ÷ total (or the file's %); pass/fail = stage pass mark → else the file's Result column; category = the stage's own bands. "AB"/"Absent" rows are stored as **Absent** attempts.
*   **Preview first, then confirm.** Nothing is saved until **Import N results**. The adapter re-checks every row. Each import adds a new **attempt** (older ones kept; the latest is shown). **Importing never moves a card.**
*   Results are keyed by job + stage **id** + application, so "Exam 1" of one job never shows another job's results. An exam stage with results can't be removed or switched back to normal.
*   Recruiters and admins see results (card line in the exam column, column summary, "Exam results" in the panel). **Candidates never see them.**

### 7. AI resume scoring
*   **General score** (0–100 + 2–3 tips), judged on the resume alone: runs on every resume upload/replace on the Profile page (stored) and as an inline preview in the signup wizard (not stored). Visible to the candidate.
*   **Match score** (0–100 + feedback) against one job: computed once when the candidate applies. Visible to **recruiters and admins only**; candidate screens strip it.
*   Real since B13: Gemini (`gemini-3.5-flash-lite`) on the server, Groq as backup ([docs/architecture.md](docs/architecture.md) §9.1). The old deterministic heuristic is [shared/demo/scoring.ts](shared/demo/scoring.ts) — demo seed and tests only.

---

## 👥 The Four Portals

### Candidate (coral)
*   **Dashboard** — tiles (active / in progress / selected) and recent applications.
*   **My applications** — filter by progress (Applied / In progress / Selected / Rejected / Withdrawn), which works across jobs with different pipelines.
*   **Application detail** — a stepper of the job's real stages ("Stage 2 of 5"), a dated timeline, the rejection reason when rejected, and **Withdraw** with a confirm. No scores or notes ever.
*   **Profile & resume** — profile form, resume upload with progress (real, to Backblaze B2, since B6), **Preview / Download**, warning badges, and the **AI resume score card** (analyzing state, score ring, verdict, tips, retry on retryable errors).
*   **Apply** — from a job's detail page: resume + optional cover note, upload progress, one application per job.

### Recruiter (purple)
*   **Dashboard** — open jobs, new applicants, in progress, confirmed; jobs with capacity meters.
*   **Manage jobs** — status (draft / published / closing — awaiting admin / closed), capacity, Board / Edit / Close / Withdraw close request.
*   **Job form** — one page with sections and a sticky summary rail: basics, company (prefilled), vacancies, optional salary, responsibilities and requirements lists, and the **pipeline builder**. **Save as draft** (title only) or **Publish**.
*   **Kanban board** — the job's own columns + Rejected/Withdrawn; drag or card actions; confirms; banners (capacity reached / closing / closed); **score filter** (All / 80–100 / 60–79 / Below 60 / Not scored) and sort (newest / AI match score / recruiter score); Evaluation panel with the AI match, exam results, stage actions, score (1–10) + note and history. **Exam columns** show an "Exam" tag, a summary (results · awaiting · attended · absent · passed · failed), **Import results**, and each card's latest result.
*   **Import exam results** — file → progress → parsing → detected columns (remappable) → preview with filters (Detected / Matched / Needs review / Unmatched / Invalid / Excluded) and per-row fixes → confirm → summary.
*   **Analytics** — progress buckets across all their jobs, time per bucket, applicants per job, trend, and "One job's pipeline".
*   **Notifications** — new applicants, withdrawals, capacity reached, job closed, jobs reassigned.

### Company admin (teal) — one per company, sees only that company
*   **Dashboard** — recruiters waiting for approval, **Needs your attention** (jobs awaiting their close, capacity reached), company tiles, charts, per-recruiter cards.
*   **Company profile** — logo, industry, size, city, founded, about; name/website/LinkedIn only via a HireLens-approved change request.
*   **Audit log** — the company's approvals, account and profile changes.
*   **Jobs / Job detail** — every job with owner, applicants and capacity; the read-only pipeline, evaluations and exam results (no import); **Finalize close**.
*   **Recruiters / Recruiter detail** — Team and **Access requests** tabs; all recruiter actions above.
*   **User management** — the company's team plus candidates who applied to its jobs (read-only); disable/enable recruiters.
*   **Company analytics** — the company's charts and a recruiter breakdown table.
*   **Notifications** — access requests, close requests and withdrawals, capacity reached, candidates selected, reassignments.

### Super-admin (amber) — the HireLens platform owner
*   Reached only through a **hidden gate**: draw a circle around the lens logo on the login page, then enter the passphrase (checked on the server; only its bcrypt hash is stored, in `server/.env`).
*   **Overview** (counts only), **Requests** (new companies + name/website/LinkedIn changes, with warnings), **Companies** (disable with a reason / enable), **Industries**, **Pipeline templates** (global), **Audit log**, **Notifications**. Never sees a company's candidates.

---

## 🗄️ Data Layer

*   **Pages → hooks → adapters → server.** Pages call TanStack Query hooks ([hooks/](client/src/hooks/)); hooks call adapter functions ([lib/api/](client/src/lib/api/)), one per REST endpoint; every adapter calls the API server through `lib/api/http.ts`. In the client tests the same calls are answered by a fake server ([test/fake-server/](client/src/test/fake-server/)) seeded from [shared/demo/](shared/demo/) — the same rows the server's demo seed writes to PostgreSQL.
*   **Demo seed data (dev database and tests only):** 5 companies (HireLens Labs, Threadline Apparel, Brew & Bloom Cafe — active; GreenLeaf Organics, Sunrise Tutors — waiting for HireLens review), 5 company admins (Neha for HireLens Labs), 8 recruiters (Rajesh invited, Farhan Ali disabled, two waiting for approval — one of them the impersonation demo), 16 candidates, the super-admin, 11 jobs with different pipelines and scenarios (job-1 1/3 confirmed; job-2 4/5; job-5 3/3 with the capacity notice sent; job-4 *closing* and over capacity 3/2; a draft; a closed job; job-8 with two exam stages; three jobs of the other two companies), 47 applications, 4 access requests, notifications, audit rows.
*   **Errors:** adapters throw human-readable `ApiError`s. To review error states, use DevTools → Network → Offline or stop the API server (the old console switch left with the mock in B16).
*   **Backend swap (done, B5–B16):** only the inside of each adapter changed (mock → `fetch`), one domain per phase; no page changed for it. The mock left the app in B16 — `bun run build` fails if demo data or test code reaches the bundle (`client/scripts/checkBundle.mjs`).

---

## 🎨 Landing Page Experience (`/`)

The landing page and the auth screens use a **dark** theme; the app portals use the light glass theme (scoped to `.hl-app`), so the two never clash.

#### A. The Animated Intro ([IntroGate.tsx](client/src/components/intro/IntroGate.tsx), [intro.css](client/src/components/intro/intro.css), [introSound.ts](client/src/components/intro/introSound.ts))
*   **Behavior:** Plays once per tab session on `/` (`sessionStorage` key `hirelens_intro_seen`). The hero's "Watch intro" button and the navbar menu replay it.
*   **Sequence (~6s, no video):** cyan circuit traces draw in → the owl mark (inline SVG traced from the logo) draws and fills → a glass panel forms → **HIRELENS** and **PRECISION TALENT** rise letter by letter (masked windows onto `noBgColor.png`, the image the navbar already loads) → *"Hiring, brought into focus."* → the loading counter's **"100%"** travels to the centre and zooms, revealing the page through its digits while the hero rises in.
*   **Implementation:** CSS keyframes on transform/opacity; `IntroGate` only toggles phase classes. The wordmark phase waits for the logo to decode, and the handoff waits for fonts and page `load`, up to a 2.5s cap; the intro never covers the page for longer than 10s.
*   **Controls:** Skip (also `Esc`) and an optional synthesised sound (Web Audio, off by default).
*   **While it plays:** the hero canvas loop is paused; it resumes once the intro hands off.
*   **Reduced motion:** a still brand card that fades in, holds, and crossfades to the page. On low-power devices it plays with fewer traces and no backdrop blur.

#### B. Navbar and page changes ([SiteNav.tsx](client/src/components/site/SiteNav.tsx), [navigation.ts](client/src/components/site/navigation.ts))
*   A fixed pill (Menu, logo, Sign in, Get started) that widens and drops a three-part menu panel. A line in the pill shows scroll progress and a tag under it names the section on screen.
*   The app uses `HashRouter`, so sections are reached by scrolling, never by `#` links. Page changes use the View Transitions API with a plain navigate as the fallback.
*   The same navbar is used on `/about`, `/contact`, `/help`, the job board and the legal pages. On the job board a signed-in user still gets the bell and "My dashboard".

#### C. Camera pixel-grid hero ([Hero.tsx](client/src/components/landing/Hero.tsx) & [LensGrid.tsx](client/src/components/landing/LensGrid.tsx))
*   **Design:** the headline *"Ditch the spreadsheets. Hire faster."* over a canvas of square cells tinted with the logo gradient.
*   **Idle:** a slow wave field; cells brighten and lift under the pointer.
*   **Camera (opt-in):** "Turn on your lens" asks for the camera. Each cell takes the brightness of that part of the picture and lifts where the picture changes. Nothing is recorded or sent; the stream stops on scroll-away or tab switch.
*   **Performance:** fixed buffers, a pre-built colour table, camera sampling capped at 30 fps, runs only while visible.

#### D. Statement, timeline, stories and doors
*   [Statement.tsx](client/src/components/landing/Statement.tsx): one sentence that lights up word by word with the scroll.
*   [HowItWorks.tsx](client/src/components/landing/HowItWorks.tsx): six steps of a hire, each with the old way, the HireLens way and a coded mini-screen; sticky titles and a beam that follows the scroll.
*   [Stories.tsx](client/src/components/landing/Stories.tsx): five role stories in a draggable row; hover reveals a real screenshot (`public/photoes/stories/`). Written from product behaviour, not customer quotes.
*   [RoleDoors.tsx](client/src/components/landing/RoleDoors.tsx): three doors to the candidate, recruiter and company signup pages.

#### E. Team and signatures ([Team.tsx](client/src/components/landing/Team.tsx), [teamPortrait.ts](client/src/components/landing/teamPortrait.ts), [SignOff.tsx](client/src/components/landing/SignOff.tsx))
*   Each cut-out photo (`public/photoes/team/`) becomes about 11,000 WebGL points; switching member blends every point into the next face. Raw WebGL, no Three.js. If WebGL is unavailable the photo itself is shown.
*   A round cursor steers previous/next, an 8-second bar auto-advances, and names resolve through a scramble effect (Jaydeep Prajapati, Het Pagi, Harshil Lalluvadiya).
*   The three names are then drawn as signatures from paths pre-generated from the Lastoria font ([signaturePaths.ts](client/src/components/landing/signaturePaths.ts)).

#### F. Footer ([SiteFooter.tsx](client/src/components/site/SiteFooter.tsx), [VectorWordmark.tsx](client/src/components/site/VectorWordmark.tsx))
*   Links only to pages that exist (landing sections, job board, About, Help, Contact, sign in, the three signups, terms, privacy), plus Instagram and GitHub.
*   The giant "hirelens" turns into a dotted outline inside a disc around the cursor.
*   A crosshair click effect ([ClickEffects.tsx](client/src/components/site/ClickEffects.tsx)) fires on the landing page only.

---

## 🔐 Authentication & Forms

#### A. Role Selector ([RoleSelector.tsx](client/src/features/auth/RoleSelector.tsx))
Three cards: **Candidate** → `/signup/candidate`, **I recruit for a company** → `/signup/recruiter`, **I run a company** → `/signup/company`.

#### B. Shared Auth Layout ([AuthLayout.tsx](client/src/features/auth/AuthLayout.tsx))
Two panes: a glass form card on the left and a dark brand banner on the right.

#### C. Candidate Signup Wizard ([CandidateSignupForm.tsx](client/src/features/auth/CandidateSignupForm.tsx))
*   **Step 1 — Credentials:** first name, surname, father's name, email, mobile; the password checklist (8+ characters, a number, a symbol) ticks from red to green live.
*   **Step 2 — Professional profile:** location, job title, experience level (Fresher / 1-2 Year / 3-5 Year / 5+ Year), skill tags (type + Enter; removable).
*   **Step 3 — Attachments:** profile image with preview; resume drag-and-drop (≤ 5 MB) with View (new tab) / Download links **and an inline AI resume score preview** (score + tips; not stored); LinkedIn/portfolio, work preference, terms.
*   **Submit:** creates the account, then `/verify-email` (6-digit code) → signed in. Names like *D'Souza* are accepted.

#### D. Recruiter Signup Wizard ([RecruiterSignupForm.tsx](client/src/features/auth/RecruiterSignupForm.tsx))
*   Step 1: name, work email, mobile, password with checklist. Step 2: company name, size (`1-10`, `11-50`, `51-200`, `201-500`, `501-1000`, `1000+`), designation, industry (from the Industry table + Other), location. Step 3: company website and LinkedIn (both required), about (optional), terms.
*   Submit → matched to a company (website → name → LinkedIn) → email code → the company admin approves. No match → "ask your company's admin to register it first" with a link to company signup.

#### D2. Company Signup Wizard ([CompanySignupForm.tsx](client/src/features/auth/CompanySignupForm.tsx))
*   Same 3-card design (shared [SignupKit.tsx](client/src/features/auth/signup/SignupKit.tsx)). You (name, work email, mobile, password, designation) · Company (logo, name, industry, size, HQ city, founded) · Web presence (website, LinkedIn, about 50–1,000 chars, terms) → email code → HireLens review.

#### D3. Verify email / Set up account ([VerifyEmailPage.tsx](client/src/pages/VerifyEmailPage.tsx), [SetupAccountPage.tsx](client/src/pages/SetupAccountPage.tsx))
*   Six code boxes (paste works), 60 s resend countdown, attempts left; the code arrives by real email (since B7).

#### E. Login ([LoginForm.tsx](client/src/features/auth/LoginForm.tsx))
*   Live validation indicators, show/hide password.
*   **Real login since B5:** the server checks the password (bcrypt) and sets an httpOnly session cookie (1 day); a refresh keeps you signed in; Sign out ends the session on every device (and waits for the server — a failed call keeps you signed in and offers a retry); 5 wrong tries lock the email for 15 minutes, 60 per network (since B18; from the 3rd the robot check is asked); "Remember me" unticked ends the session with the browser. **No demo logins** — the 1-click buttons and the role switcher were removed. No super-admin button (hidden gate only).
*   Pending, rejected, unverified, invited and company-disabled accounts get a message or are routed to the code / setup screen.
*   The dev database's demo accounts (e.g. `amit@hirelens.com`, `neha@hirelens.com`, `priya@example.com`) log in with the one `DEMO_PASSWORD` from `server/.env`, typed by hand.
*   A **disabled or deleted** account is refused with a clear message (checked after the credentials match).
*   Since B7 a signup creates a real account in Postgres (email code first). Approving a company or recruiter is on the server since B8.

#### F. Password Recovery ([ForgotPasswordPage.tsx](client/src/pages/ForgotPasswordPage.tsx))
*   Zod-validated email; on submit a toast says *"An email with reset instructions has been sent."* (auto-closes after 5 s). No email is actually sent yet.

#### G. Wizard persistence ([authStore.ts](client/src/features/auth/authStore.ts))
*   Zustand with **`sessionStorage`** so wizard inputs survive a refresh but not the tab. Actions: `setCandidateStep1/2/3`, `setRecruiterStep1/2/3`, `resetCandidate`, `resetRecruiter`.
*   The signed-in user (from `GET /api/auth/me`) lives in [sessionStore.ts](client/src/stores/sessionStore.ts).

---

## 🦉 Interactive 404 Page ([NotFoundPage.tsx](client/src/pages/NotFoundPage.tsx))

*   **Step 0:** the large `"404"` fades in.
*   **Step 1 (1.2 s):** an owl flies in from the left.
*   **Step 2 (3.5 s):** the owl lands, tilts its head and a magnifier enlarges the `'0'`.
*   **Step 3 (6.5 s):** a card slides up with links to `/` and `/dashboard`.
*   Blinking eyes, twinkling sparkles and pulsing background glows via Framer Motion.

---

## 💻 Backend (`server/`) — what exists today

*   **Server skeleton (B1):** [src/app.ts](server/src/app.ts) builds the Express 5 app (helmet → request log → JSON 1 MB → cookies → `/api` → 404 → error handler); [src/config.ts](server/src/config.ts) is the only reader of `process.env` and stops at start-up with a readable message when a variable is missing; [src/lib/errors.ts](server/src/lib/errors.ts) gives every error the shape `{ error: { message, action?, code?, data? } }`; `GET /api/health` answers `{ ok, db, time }` after pinging the database.
*   **Database (B3):** [prisma/schema.prisma](server/prisma/schema.prisma) — 29 tables (people and tenants, signup and security, platform data, hiring, logs, AI). Fixed value sets are real PostgreSQL enums; [src/lib/enums.ts](server/src/lib/enums.ts) converts between the shared spelling (`full-time`) and Prisma's (`full_time`). New rows get prefixed ids from [src/lib/ids.ts](server/src/lib/ids.ts). The database enforces the core rules itself: one live account per email, one live company per website, one application per job and candidate, a card sits in a stage of its own job **or** in an outcome, exam results can't leave their job, status and date columns must agree — 71 CHECK constraints in all.
*   **Seeds:** [prisma/seed/](server/prisma/seed/) — the base seed (super-admin, industries, global templates, settings, lookups) runs in every environment; the demo seed writes the demo world (`shared/demo/`) into the dev database only. Both refuse to touch a production database.
*   **Commands** (inside `server/`, after `bun install`): `bun run dev` · `bun test` · `bun run typecheck` · `bun run db:migrate` · `bun run db:deploy` · `bun run db:seed` · `bun run db:seed:base` · `bun run db:reset:dev` · `bun run db:studio`.
*   **Environment:** [server/.env.example](server/.env.example) lists every variable; [docs/env-setup.md](docs/env-setup.md) explains each one and where its value comes from. Secrets are server-only — never a `VITE_*` variable.
*   **API routes:** all built (auth, uploads, signups, approvals, team, jobs, applications, analytics, AI, search, exams, emails, passwords, lookups and timers); what is left is **deployment (B19)** and the final docs (B20). The plan with tests and manual scenarios per phase is [docs/phases.md](docs/phases.md); the data model is [docs/architecture.md](docs/architecture.md) §6.1, the routes §9, the limits and the daily sweep §9.1d.

---

## 🧪 Commands & Tests

```bash
cd shared && bun install     # once — both client and server import shared/

cd ../client
bun install
bun run dev         # http://localhost:5173  (HashRouter: /#/jobs)
bun run test        # Vitest + React Testing Library (473 tests in 40 files)
bun run typecheck   # tsc -b
bun run build       # tsc -b && vite build
bun run lint        # also lints shared/

cd ../server        # needs server/.env — docs/env-setup.md
bun install         # also generates the Prisma client
bun run dev         # http://localhost:5000/api/health
bun test            # 804 tests in 38 files, ~45 min from Singapore — they WIPE and re-seed the Neon TEST branch (never dev)
bun run typecheck
```

**Exam import test files:** `../Resources/Testing Docs/OCR test/` holds 40 generated exports (normal cases, header variants, ambiguous / unmatched / wrong-job rows, absent and invalid values, broken files, PDFs) and a README with the expected preview for each. Log in as Amit and use **Graduate Engineer Trainee** (job-8) or **QA Engineer** (job-5).

Tests go module by module (pipeline rules, scoring, adapters, pipeline builder, job form, Kanban, exam import — mapping, normalization, matching, scoring, extraction, adapter isolation and the full UI flow — admin flows, candidate views, login, role access) and then the whole system ([test/system.test.ts](client/src/test/system.test.ts): one hiring lifecycle across every role; [test/pages.smoke.test.tsx](client/src/test/pages.smoke.test.tsx): every page renders for its role).

---

## 💡 Developer Guidelines for AI and Humans

### 1. Style
*   Tailwind CSS v4 (`@import "tailwindcss";`).
*   **Landing/auth:** keep the dark premium theme (`#0a0a0a`, `bg-neutral-950`, cyan glows, dark glass).
*   **App portals:** use the light glass system in `styles/glass.css` and the role accent (`--role`). One theme, no dark/light toggle.

### 2. Data & rules
*   Pages never call `fetch` or import demo data; go through hooks → `client/src/lib/api/*`.
*   Rules used by both sides live in `shared/` and are imported as `@shared/…` — never copied.
*   Hiring rules belong in `shared/pipeline.ts` — never hard-code a stage list; every job has its own pipeline.
*   Exam import concerns stay separate (`shared/exam/*`, plus `client/src/lib/exam/extract.ts`; a PDF is read by the server's `lib/files/examFile.ts`): extraction, mapping, normalization, matching, scoring/categorisation, preview, adapter commit. Add new exam-export column names to `EXAM_FIELDS`; never map a column silently; never auto-assign an ambiguous row; never move a card on import.
*   Never show exam results to candidates.
*   Never show match scores, recruiter scores or notes to candidates.
*   Jobs never close automatically.
*   Server: every enum value crosses `server/src/lib/enums.ts`; ids come from `newId()`; validate whole numbers with Zod `.int()` before Prisma (it silently cuts fractions); every table has normal + edge tests in `server/test/db.tables.*.test.ts`.

### 3. State
*   Server data → TanStack Query. UI state → Zustand. Wizard inputs → `authStore` (`sessionStorage`, not `localStorage`).

### 4. Tooling & hygiene
*   **bun only.** Keep `bun run test`, `bun run typecheck` and `bun run build` passing in `client/`, and `bun test` + `bun run typecheck` in `server/`.
*   Keep existing code comments; comment the *why* of new rules.
*   No placeholder files or blank images; media links must point to real assets.

---

## 🧩 Deviations from UML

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
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | Change Password built in B17 (the others are not built) | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup emails are real since B7 (Gmail SMTP, branded HTML); approval, rejection and company-disabled emails since B8; hiring-event emails since B15 (a candidate's receipt and selection, close requested, capacity reached, the closing report) | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. Since B14 results are stored on the server and a PDF is really read (its own text, OCR for a scan) | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |

---
*HireLens developer manual — originally written 2026-07-14, rewritten 2026-09-27.*
