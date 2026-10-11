# HireLens 👁️🔍 — Complete End-to-End System Master Documentation (A to Z)

> **Document Type:** Master System Architectural & Functional Specification
> **Platform Name:** HireLens (Recruitment SaaS)
> **Version:** 1.4.0 (Frontend and backend built through B18; deployment (B19) and the final rewrite of this document (B20) are open — see the note under the status labels)
> **Last updated:** 2026-10-04 — after B13a + B13b: the table / constraint / test counts and the phase list (the Ctrl+K command palette (B13a) and search by meaning — exact words in a resume, then meaning — on the Kanban board, Find candidates, the job board, the candidate dashboard and a job's page (B13b); see [docs/architecture.md](docs/architecture.md) §9.1c — the full "as built" rewrite is phase B20). Earlier: 2026-10-03 — backend phase B5: login, sessions, RBAC + company scope, an invited recruiter's setup and the hidden gate run on the server; demo logins and the role switcher removed (facts updated where they changed; the full "as built" rewrite is phase B20). Earlier: 2026-10-02 — every statement re-checked against the code after backend phase B3: backend status and stack (Vercel, Neon, Backblaze B2, Gmail SMTP, Gemini 3.5), file paths after the move to `shared/`, four roles and company tenancy, notification kinds, the database schema as built (§7), routes, the server folder and commands. Earlier: 2026-09-28 — exam stages + exam result import (Excel/CSV, column mapping, matching, categories, attempts; simulated PDF text/OCR). Earlier (2026-09-27): per-job pipelines, vacancies & manual two-step closing, admin recruiter management, AI resume scoring, tests, bun
> **Audience:** Developers, Architects, Project Evaluators, System Administrators, and Product Managers
> **Status labels used in this document:** ✅ **Built** (frontend on in-memory mock data, unless the line says "server" or "database") · 🚧 **In progress** · ⏳ **Planned** (backend phase, not built yet)
> **Read this first (2026-10-11):** the sections of this document written before phase B5 still describe the app as running on an in-memory mock; since B16 it does not — **every screen reads from and saves to the API server** and the mock lives only in the client tests (`client/src/test/fake-server/`). Where a passage here disagrees with [docs/architecture.md](docs/architecture.md) (§6.1 database, §9 routes, §9.1d limits and the daily sweep), [docs/phases.md](docs/phases.md) ("As built" under each phase) or [docs/security-checklist.md](docs/security-checklist.md), **those are right**. The full "as built" rewrite of this document is phase B20; this pass (audit batch F7) corrected the status lines, the counts and the phase list only.
> **Where the code is:** `client/` (React app) · `shared/` (types, Zod schemas, pipeline / matching / exam / scoring rules, seed data — used by client and server) · `server/` (Express API, Prisma schema, seeds). Paths like `lib/api/*` or `features/…` are under `client/src/`.

---

## 📑 Table of Contents

1. [Executive Summary & System Overview](#1-executive-summary--system-overview)
2. [System Architecture & Technical Stack](#2-system-architecture--technical-stack)
3. [User Roles & Access Control Matrix (RBAC)](#3-user-roles--access-control-matrix-rbac)
4. [Detailed System Modules Breakdown (A to Z)](#4-detailed-system-modules-breakdown-a-to-z)
   - [Module 1: Authentication, Onboarding & Identity Management](#module-1-authentication-onboarding--identity-management)
   - [Module 2: Public Job Board & Discovery Engine](#module-2-public-job-board--discovery-engine)
   - [Module 3: Per-Job Pipelines, Applications & the Kanban Board](#module-3-per-job-pipelines-applications--the-kanban-board)
   - [Module 4: Candidate Evaluation, Scoring & AI Resume Scoring](#module-4-candidate-evaluation-scoring--ai-resume-scoring)
   - [Module 5: Event-Driven Notification Engine](#module-5-event-driven-notification-engine)
   - [Module 6: Role-Scoped Analytics & Intelligence Suite](#module-6-role-scoped-analytics--intelligence-suite)
   - [Module 7: Secure File Handling & Resume Pipeline](#module-7-secure-file-handling--resume-pipeline)
   - [Module 8: Interactive Landing Experience & Cyber Physics Engine](#module-8-interactive-landing-experience--cyber-physics-engine)
   - [Module 9: Glassmorphism UI Design System & Component Library](#module-9-glassmorphism-ui-design-system--component-library)
   - [Module 10: Job Lifecycle, Vacancies & Two-Step Closing](#module-10-job-lifecycle-vacancies--two-step-closing)
   - [Module 11: Admin Console & Recruiter Management](#module-11-admin-console--recruiter-management)
   - [Module 12: Exam Stages & Exam Result Import](#module-12-exam-stages--exam-result-import)
5. [End-to-End User Workflows & Data Flow Scenarios](#5-end-to-end-user-workflows--data-flow-scenarios)
6. [State Management & Data Architecture](#6-state-management--data-architecture)
7. [Database Schema & Data Model Specification](#7-database-schema--data-model-specification)
8. [Complete Page Inventory & Routing Hierarchy](#8-complete-page-inventory--routing-hierarchy)
9. [Backend Architecture, Security & REST API Specification](#9-backend-architecture-security--rest-api-specification)
10. [Step-by-Step Backend Integration & Migration Guide](#10-step-by-step-backend-integration--migration-guide)
11. [Installation, Environment Setup, Testing & Developer Guidelines](#11-installation-environment-setup-testing--developer-guidelines)
12. [Deviations from UML](#12-deviations-from-uml)
13. [Conclusion & Architectural Summary](#13-conclusion--architectural-summary)

---

## 1. Executive Summary & System Overview

### 1.1 What is HireLens?
**HireLens** is a recruitment SaaS platform built to replace static hiring spreadsheets with a visual, candidate-centric pipeline. It covers the hiring lifecycle — public job discovery, resume submission, **per-job** Kanban stage progression, private candidate scoring, AI resume scoring, in-app notifications, manual job closing with admin oversight, and role-scoped analytics.

The frontend is fully built for all four roles of a **multi-company platform** (candidate · recruiter · company admin · HireLens super-admin — see [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md)) and is **built end to end on the server**: Express 5 + PostgreSQL (29 tables on Neon, Prisma 7), sessions and role / company guards, Backblaze B2 uploads, real email, Gemini / Groq scoring, search by meaning, exam results with PDF reading, hardening (phases B1–B18, [docs/phases.md](docs/phases.md)). No page holds mock data any more (B16); the one frozen demo on Vercel still does (it is replaced in B19). What is left: deployment (B19) and this document's rewrite (B20).

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                               HIRELENS ECOSYSTEM                                │
├────────────────────────┬───────────────────────────────┬────────────────────────┤
│      CANDIDATES        │          RECRUITERS           │     ADMINISTRATORS     │
├────────────────────────┼───────────────────────────────┼────────────────────────┤
│ • Browse & Search Jobs │ • Post Jobs + Own Pipelines   │ • Org-Wide Analytics   │
│ • 3-Step Wizard Signup │ • Vacancies & Capacity Notice │ • Manage Recruiters    │
│ • Resume Upload + Apply│ • Per-Job Kanban Board        │ • Oversee All Jobs     │
│ • Job's Real Stages    │ • Private Scoring + AI Match  │ • Finalize Job Closes  │
│ • AI Resume Score      │ • Request Job Close           │ • Read-Only Pipelines  │
│ • Withdraw + Alerts    │ • Role-Scoped Analytics       │ • Notifications        │
└────────────────────────┴───────────────────────────────┴────────────────────────┘
```

### 1.2 The Core Problem Statement
Small to mid-sized companies and scaling startups typically track hiring using unstructured spreadsheets and disconnected email threads. This traditional approach suffers from critical points of failure:
- **No Single Source of Truth:** Spreadsheets get duplicated, emailed out of sync, and abandoned.
- **Zero Pipeline Transparency:** Recruiters cannot quickly visualize bottlenecks or determine where candidates are stalled.
- **Scattered Candidate Attachments:** Resumes sit scattered across various email inboxes rather than being unified with applicant profiles.
- **Lost Evaluation History:** Candidate interview feedback and scorecards are communicated informally via chat, resulting in unrecorded hiring decisions.
- **Candidate Communication Black Hole:** Job seekers have zero real-time visibility into their application review status.

HireLens resolves these vulnerabilities through a unified, role-isolated web application backed by an adapter-based data architecture.

---

## 2. System Architecture & Technical Stack

### 2.1 High-Level Architecture Diagram

```mermaid
flowchart TB
    subgraph ClientApp ["Client Application (React 19 + Vite)"]
        direction TB
        UI["UI Layer\n(Glassmorphism / Tailwind v4)"]
        Router["Router & RoleRoute Guards\n(react-router-dom)"]
        TanStack["Server State & Cache\n(TanStack Query v5)"]
        Zustand["Client UI State\n(Zustand Stores)"]
        Adapter["API Adapter Layer\n(lib/api/*)"]
        
        UI --> Router
        Router --> UI
        UI --> TanStack
        UI --> Zustand
        TanStack --> Adapter
    end

    subgraph AdapterModes ["Data Source Transition"]
        direction LR
        MockDB[("In-Memory Store\n(store.ts, seeded from shared/demo)")]
        RealAPI["Express Backend API\n(TypeScript / Node.js)"]
        Adapter -.->|Frontend Phase| MockDB
        Adapter ===>|Production Phase| RealAPI
    end

    subgraph BackendInfra ["Backend & Infrastructure (built through B18; deployment is B19)"]
        direction TB
        AuthSec["Security & Middlewares\n(Helmet, JWT cookie, rate limits, Turnstile — built)"]
        PrismaORM["Prisma 7 Client (built)"]
        PostgresDB[("PostgreSQL 18 on Neon\n(29 tables, built)")]
        R2Storage[("Backblaze B2\n(Resume & Logo Storage)")]
        EmailSvc["Gmail SMTP\n(Email, built; Resend later)"]
        Gemini["Google Gemini\n(AI Resume Scoring)"]

        RealAPI --> AuthSec
        AuthSec --> PrismaORM
        PrismaORM --> PostgresDB
        RealAPI --> R2Storage
        RealAPI --> EmailSvc
        RealAPI --> Gemini
    end
```

### 2.2 Frontend Technology Stack (`client/`) — ✅ Built
| Category | Technology | Version / Tool | Architectural Justification |
| :--- | :--- | :--- | :--- |
| **Core Framework** | React | 19.x | Component-driven declarative UI. |
| **Build & Tooling** | Vite | 8.x | Fast HMR dev server and production bundling. |
| **Package Manager** | bun | 1.x | The only package manager in the repo (`bun install`, `bun run …`); no npm, no `package-lock.json`. |
| **Language** | TypeScript | 6.x | Compile-time type safety; the types (now in `shared/types`) were the draft of the Prisma schema. |
| **Styling & Theme** | Tailwind CSS v4 | `@import "tailwindcss"` | Utility-first styling combined with the glassmorphism tokens in `glass.css`. |
| **Animation** | Framer Motion | 12.x | Landing-page timeline beam, scroll-lit statement and signature drawing. |
| **Server State Cache** | TanStack Query | v5 | Caching, background refetching, optimistic updates with rollback (Kanban moves). |
| **Client UI State** | Zustand | 5.x | Mock session + toasts; `sessionStorage` persistence for the signup wizards and the demo session. |
| **Forms & Schemas** | React Hook Form + Zod | Latest | Uncontrolled inputs with runtime schema validation. |
| **Routing** | React Router | 7.x (HashRouter) | Role layouts and `RoleRoute` guards. |
| **Drag & Drop** | `@dnd-kit/core` | 6.x | Accessible drag and drop for the Kanban board. |
| **Data Visualization** | Recharts | 3.x | Analytics charts. |
| **Spreadsheet parsing** | SheetJS (`xlsx`) | 0.20.x (official CDN tarball) | Reads exam exports (.xlsx, .xls, .csv) in the browser; lazy-loaded only when importing exam results. |
| **Icons** | Lucide React + inline set | Latest | Vector icons. |
| **Testing** | Vitest + React Testing Library | Vitest 5.x, jsdom | 473 tests in 40 files: module tests, page tests and a whole-system test (`bun run test`; 2026-10-11). |

### 2.3 Backend Technology Stack (`server/`) — ✅ built through B18
| Category | Technology | Package | State · Architectural Justification |
| :--- | :--- | :--- | :--- |
| **Runtime & Server** | Express 5 + TypeScript (ESM) | `express` v5.x | ✅ Skeleton built. **bun** runs it locally; production runs on Node as Vercel Functions (Singapore). |
| **Data Layer & ORM** | Prisma 7 + PostgreSQL 18 (Neon) | `prisma`, `@prisma/client`, `@prisma/adapter-pg` | ✅ Built: 29 tables, 22 enums, 7 partial unique indexes, 71 CHECK constraints, migrations, seeds. |
| **Shared code** | `shared/` | `zod` | ✅ Built: types, Zod schemas and rules imported by client and server (`@shared/…`). |
| **Authentication** | JWT + `bcryptjs` | `jsonwebtoken`, `bcryptjs` | ✅ Built (B5): bcrypt (cost 12), httpOnly cookie sessions (1 day), `tokenVersion` logout-everywhere; role, company and status re-read from the database on every request. |
| **Security Shield** | Helmet, rate limits, Turnstile | `helmet` | ✅ Helmet · ✅ (B5) login and gate rate-limit / lockout counters in Postgres (functions share no memory), a same-origin check on every write · ✅ (B7, B18) Cloudflare Turnstile on every public form and a limit on every public write, each counted before the action is allowed (architecture.md §9.1d). No `cors` package — the site and `/api` share one origin. |
| **Object Storage** | Backblaze B2 | AWS SDK v3 (S3-compatible) | ⏳ Presigned direct-to-storage uploads (resumes, logos). |
| **Email Service** | Gmail SMTP (Resend once a domain is verified) | Nodemailer | ⏳ Signup/approval emails, then hiring-event emails. |
| **AI Resume Scoring** | Google Gemini | `gemini-3.5-flash-lite` | ⏳ Strict-JSON resume scores and exam OCR; key (`GEMINI_API_KEY`) kept server-side only. |
| **Testing** | `bun test` + Supertest | — | ✅ 804 tests in 38 files (all pass, 2026-10-11) against the Neon `test` branch (normal + edge scenarios for every table; the auth routes: every login state, RBAC matrix, company scope; uploads, file checks, compression and file access). |
| **Hosting** | Vercel (frontend + backend), Neon, Backblaze B2 | — | ✅ Frontend live · ⏳ API deployment in the last phases. |

What exists in `server/` today: `src/` (app factory, env check, error shape, health route, the Prisma client, the enum mapper, the id helper, and since B5 the auth routes, services, guards and their helpers), `prisma/` (schema, migrations, seeds), `api/index.ts` (Vercel entry) and `test/`. See §9.1.

### 2.4 The Mock-API Adapter Boundary Pattern
A foundational architectural strength of HireLens is the **Adapter Boundary Pattern** (`client/src/lib/api/*`). Rather than coupling React components directly to raw `fetch` calls or static mock files:
1. Every business domain exposes dedicated asynchronous adapter functions (e.g., `getJobs()`, `applyToJob()`, `updateApplicationStage()`, `addEvaluation()`).
2. UI components and TanStack Query hooks invoke *only* these adapter contracts.
3. During the current frontend phase, adapter functions interact with an in-memory reactive data store (`store.ts`) and simulate real network latency (`client.ts`).
4. **The rules are shared:** `shared/pipeline.ts` holds the pure hiring rules (move rules, capacity, close plan), next to the company-matching and exam rules in `shared/company/` and `shared/exam/`. The adapters enforce them exactly as the backend will (the server imports the same files); the UI uses the same functions only to explain a move before trying it.
5. **Zero Frontend Rewrite:** Connecting the live backend — one domain per phase — requires altering only the inner function bodies within `lib/api/*` to call `fetch(`${VITE_API_BASE_URL}/...`)`. Not a single UI component or custom hook requires modification.

---

## 3. User Roles & Access Control Matrix (RBAC)

HireLens implements a **4-role** access model: the three roles below share the login page, and the fourth — the **HireLens super-admin** (platform owner, amber `#d97706`) — enters only through a hidden gate on that page and governs companies without ever seeing their candidates. "Administrator" below always means the **company admin** (the company's CEO/owner, exactly one per company), and everything they see is limited to **their own company**. Full rules: [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md).

```
                         ┌─────────────────────────────┐
                         │   HIRELENS AUTHENTICATION   │
                         │   (/login & /signup)        │
                         └──────────────┬──────────────┘
                                        │
             ┌──────────────────────────┼──────────────────────────┐
             ▼                          ▼                          ▼
   ┌───────────────────┐      ┌───────────────────┐      ┌───────────────────┐
   │     CANDIDATE     │      │     RECRUITER     │      │   ADMINISTRATOR   │
   │  Accent: #f97362  │      │  Accent: #8b5cf6  │      │  Accent: #2da8b8  │
   └─────────┬─────────┘      └─────────┬─────────┘      └─────────┬─────────┘
             │                          │                          │
             ▼                          ▼                          ▼
   • Public Job Board         • Jobs + Own Pipelines     • Org-Wide Analytics
   • 3-Step Wizard Signup     • Per-Job Kanban Board     • Recruiter Management
   • Resume Apply + Withdraw  • Scores, Notes, AI Match  • All Jobs (read-only)
   • Job's Real Stage Steps   • Request Job Close        • Finalize Job Closes
   • AI Resume Score          • Scoped Analytics         • User Enable/Disable
```

### 3.1 Role Comparison & Isolation Matrix

| Capability / Resource | Public Guest | Candidate | Recruiter | Administrator |
| :--- | :---: | :---: | :---: | :---: |
| **Accent Theme** | Neutral Slate | Coral (`#f97362`) | Purple (`#8b5cf6`) | Teal (`#2da8b8`) |
| **Account origin** | N/A | Public self-registration + email code | Signup matched to a company + email code + **company admin approval**, or created by the company admin | Company admin: registers the company + email code + **super-admin approval**. Super-admin: seeded, hidden gate |
| **Browse / Search Published Jobs** | ✅ | ✅ | ✅ | ✅ |
| **Apply to a Job** | ❌ (sent to Login) | ✅ (resume + cover note) | ❌ | ❌ |
| **View Own Applications / Withdraw** | ❌ | ✅ (job's real stages) | ❌ | ❌ |
| **Profile, Resume & General AI Score** | ❌ | ✅ | ❌ | ❌ |
| **Create / Edit Jobs & Pipelines** | ❌ | ❌ | ✅ (own jobs) | ❌ |
| **Request Job Close / Withdraw Request** | ❌ | ❌ | ✅ (own jobs) | ❌ |
| **Finalize Job Close (incl. over-capacity choice)** | ❌ | ❌ | ❌ | ✅ |
| **View Applicant Pipeline** | ❌ | ❌ | ✅ (own jobs, editable) | ✅ (own company's jobs, read-only) |
| **Move Applications Between Stages** | ❌ | ❌ | ✅ | ❌ |
| **Submit Scores (1–10) & Notes** | ❌ | ❌ | ✅ | ❌ |
| **Import Exam Results (preview + confirm)** | ❌ | ❌ | ✅ (own jobs, published/closing) | ❌ |
| **View Exam Results** | ❌ | 🚫 **Never** | ✅ | ✅ (read-only) |
| **View Scores, Notes & AI Match Score** | ❌ | 🚫 **Never** | ✅ | ✅ |
| **Role-Scoped Analytics** | ❌ | ❌ | ✅ (own jobs) | ✅ (own company) |
| **Create / Edit / Reset / Disable / Delete Recruiters** | ❌ | ❌ | ❌ | ✅ (exclusive) |
| **Enable / Disable Users** | ❌ | ❌ | ❌ | ✅ (own recruiters only) |
| **Approve / Reject Recruiter Join Requests** | ❌ | ❌ | ❌ | ✅ (own company) |
| **Company Profile & Audit Log** | ❌ | ❌ | ❌ | ✅ (own company) |

**Super-admin (not in the table):** reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global pipeline templates, reads the full audit log and platform counts. No access to any company's candidates, resumes, scores, notes or boards.

### 3.2 The Critical Recruiter-Creation Security Rule
Letting users pick a privileged role at open registration is a privilege-escalation bug. HireLens' design:
- **Candidates self-register** via the public wizard (`/signup/candidate`) and prove their email with a 6-digit code.
- **A company is created only by its admin** (CEO/owner) at `/signup/company`; a **HireLens super-admin approves** it. One admin per company, one company per website.
- **Recruiters** either sign up at `/signup/recruiter` — the API matches them to an existing company (website → name → LinkedIn; no match = refused, nothing created) and **that company's admin approves**, seeing impersonation warnings — or are **created by their company admin** with a temporary password shown once (first login = email code + own password).
- **The super-admin is seeded**, never self-registers, and logs in only through the hidden gate.
- **No role dropdown anywhere**; one email = one account; every account verifies its email before it can log in.
- `RoleRoute.tsx` redirects wrong-role navigation (UX only). ✅ Real enforcement is the server's middleware (`requireAuth` → `requireRole` / company guards → `assertSameCompany`, B5), applied to every protected endpoint as each domain is built.
- Candidate-facing API responses **strip** evaluation scores, notes and the AI match score (done today by `toCandidateApplication()` in the mock layer).

---

## 4. Detailed System Modules Breakdown (A to Z)

```mermaid
graph TD
    subgraph PlatformModules ["HireLens Complete Functional Architecture"]
        M1["Module 1: Authentication & Onboarding"]
        M2["Module 2: Public Job Discovery Engine"]
        M3["Module 3: Kanban Pipeline & Applications"]
        M4["Module 4: Candidate Evaluation & Scoring"]
        M5["Module 5: Event Notification Engine"]
        M6["Module 6: Analytics & Intelligence Suite"]
        M7["Module 7: Secure File & Resume Storage"]
        M8["Module 8: Interactive Landing & Physics"]
        M9["Module 9: Glassmorphism Design System"]
        M12["Module 12: Exam Stages & Result Import"]
    end

    M3 --> M12

    M1 --> M2
    M2 --> M3
    M3 --> M4
    M3 --> M5
    M3 --> M6
    M7 --> M3
    M7 --> M4
    M9 --- M1
    M9 --- M2
    M9 --- M3
    M9 --- M6
    M8 --- M9
```

---

### Module 1: Authentication, Onboarding & Identity Management

#### 1. Role Selection Hub (`RoleSelector.tsx`)
- Presents prospective users with an interactive, glassmorphic three-card choice interface:
  - **Candidate Card** ("I am looking for a job"): `/signup/candidate`.
  - **Recruiter Card** ("I recruit for a company"): `/signup/recruiter`.
  - **Company Card** ("I run a company"): `/signup/company`.
- Features animated icon hover states, SVG badges, and role explanation tooltips.

#### 2. Candidate 3-Step Registration Wizard (`CandidateSignupForm.tsx`)
Prevents user drop-off by segmenting extensive profile creation across three structured stages:
- **Step 1: Account Credentials & Identity:**
  - Full Name, Father's Name, Surname, Email, Phone Number, and Password.
  - **Live Password Strength Analyzer:** Evaluates minimum 8 characters, at least one number, and one special character in real-time. Indicators switch dynamically from red warning icons to green checkmarks.
- **Step 2: Professional Profile & Skills:**
  - Current Title, Primary Location, Experience Level selector (`Fresher`, `1-2 Years`, `3-5 Years`, `5+ Years`).
  - **Dynamic Skill Tag Manager:** Users input custom skills and press `Enter` to spawn dismissible skill pill badges.
- **Step 3: Verification Attachments & Social Presence:**
  - **Profile Avatar Uploader:** Live image preview with automatic aspect ratio scaling.
  - **Resume Drag-and-Drop Uploader:** Accepts `.pdf`, validates `< 5MB`, and offers View (new tab) / Download links.
  - **Inline AI resume score preview:** "Analyzing your resume…" then a 0–100 score with 2–3 tips. Preview only — not stored; an unreadable (scanned) PDF shows a non-retryable message. Signup continues either way.
  - Work Preference selector (`Remote`, `Hybrid`, `Onsite`), LinkedIn / Portfolio URL inputs, and Terms agreement.

#### 3. Recruiter 3-Step Registration Wizard (`RecruiterSignupForm.tsx`) — company-matched request (§12 #8)

> **2026-09-30:** submitting now matches the company (website → name → LinkedIn), sends an email code and creates a request the company admin approves. A matching **Company signup wizard** (`CompanySignupForm.tsx`, `/signup/company`) registers a company; `/verify-email` and `/setup-account` complete the flows; the login page hides the super-admin gate (`LensGate.tsx`).
- **Step 1: Recruiter credentials:** Full Name, Work Email, Mobile, and Password with the live checklist.
- **Step 2: Company & role:** Company Name, Company Size (`1-10`, `11-50`, `51-200`, `201-500`, `501-1000`, `1000+`), Designation (HR / Recruiter / Hiring Manager / Founder / Talent Acquisition), Industry (from the Industry table + Other), Company Location. What is typed here is used only to **find** the company and is shown to its admin — it never changes the company.
- **Step 3: Web presence:** Company Website and LinkedIn (both required), About (optional), Terms. Submit → matched company → email code → the company admin approves. No match → "your company's admin has to register it first" with a link to the company signup.

#### 3b. Company 3-Step Registration Wizard (`CompanySignupForm.tsx`)
- **You** (name, work email, mobile, password, designation: Founder / Co-founder / CEO / Owner / Managing Director / Director) · **Company** (logo optional ≤ 1 MB, name, industry, size, head-office city, founded year optional) · **Web presence** (website, LinkedIn, about 50–1,000 characters, terms).
- Submit → pending admin + pending company + email code → HireLens review queue. A website that already has a company is refused (one admin per website).

#### 3c. Verify Email & Set Up Account (`VerifyEmailPage.tsx`, `SetupAccountPage.tsx`)
- Six code boxes (paste works), resend after 60 s, 5 tries per code, 10-minute codes. Since B7 the code arrives by real email (Gmail SMTP); the Dev inbox is gone.
- An invited recruiter's first login: code + their own password (not the temporary one).

#### 4. Unified Login Gate (`LoginForm.tsx`)
- Serves as the single authentication portal for Candidates, Recruiters, and Company Admins; the HireLens super-admin uses the hidden gesture gate on the same page (`LensGate.tsx`): trace a circle around the lens logo, then enter the passphrase.
- Implements real-time email schema validation, password masking toggle (Show/Hide), disabled-until-valid submit states, and humanized inline error handling.
- **Every account state gets its own answer** after the credentials match: unverified → the code screen; invited → the setup screen; pending → "waiting for approval"; rejected → the reason and when to retry; disabled or deleted, or a disabled company → a clear refusal.
- ✅ **Real login since B5:** the server compares the password with a bcrypt hash, sets an httpOnly session cookie (1 day) and restores the session on refresh (`GET /api/auth/me`); 5 wrong tries lock the email for 15 minutes; Sign out ends the session on every device. **There are no demo logins** — the 1-click buttons and the role switcher were removed; the dev database's demo accounts (e.g. `amit@hirelens.com`) log in with the `DEMO_PASSWORD` from `server/.env`, typed by hand.
- An invited recruiter's first login (temporary password → email code + own password) is on the server too. ✅ Since B7 the three signups and email verification run on the server too: a new account is a row in Postgres and can log in. (Approving a company or a recruiter is still on the mock until B8.)

#### 5. Password Recovery Engine (`ForgotPasswordPage.tsx`)
- Zod-validated email submission form; shows a self-dismissing 5-second toast on submit.
- ⏳ No email is actually sent and there is no reset screen yet (backend phase).

#### 6. Form & Session State Persistence (`authStore.ts` & `sessionStore.ts`)
- Both use Zustand. `authStore` caches multi-step wizard progress in `sessionStorage` so a refresh keeps the inputs.
- `sessionStore` holds the signed-in user the server reported and **persists nothing** (B5): the session is an httpOnly cookie, and a page load asks `GET /api/auth/me`.

---

### Module 2: Public Job Board & Discovery Engine

#### 1. Public Job Listings Grid (`PublicJobList.tsx`)
- Job catalog accessible without authentication. Only **published** jobs are listed (drafts, *closing* and closed jobs are hidden).
- **Multi-Filter Controls:** Instant filtering by Job Type (`Full-time`, `Part-time`, `Internship`, `Contract`) and Location.
- **Dynamic JobCard Primitives:** Renders job title, company name, location pill, employment type, formatted salary range in ₹ (e.g. `₹6L – ₹9L`, or "Salary not disclosed" — salary is optional), and relative posting timestamp (`timeAgo`).

#### 2. Fuzzy Search & "Did You Mean?" Query Recovery
- Integrated search input filtering job titles, descriptions, and companies.
- Employs a custom Levenshtein distance string similarity algorithm (`format.ts`). If a search yields zero matches, the system suggests alternative keywords (e.g., searching for *"reactt"* prompts *"Did you mean **react**?"*).

#### 3. Comprehensive Job Detail View (`JobDetail.tsx`)
- Structured layout displaying comprehensive company metadata, salary compensation ranges, and full job descriptions.
- Markdown-style breakdown of Key Responsibilities and Required Qualifications.
- **Sticky Glass Apply Bar:** Floats along the viewport bottom; authenticated candidates open the application modal directly, while unauthenticated users are guided through login and returned. A job that isn't published shows "Applications closed".

---

### Module 3: Per-Job Pipelines, Applications & the Kanban Board

**Every job owns its own hiring pipeline** — there is no global stage list. Example, the "Standard" template:

```
  ┌──────────┐     ┌───────────┐     ┌───────────┐     ┌─────────┐     ┌──────────────┐
  │ Applied  │ ◀─▶ │ Screening │ ◀─▶ │ Interview │ ◀─▶ │  Offer  │ ──▶ │ Hired (final)│
  └────┬─────┘     └─────┬─────┘     └─────┬─────┘     └────┬────┘     └──────────────┘
       └─────────────────┴────── Reject ───┴────────────────┘
                                   ▼                         system columns (every job):
                             ┌──────────┐                    ┌──────────┐  ┌───────────┐
                             │ Rejected │                    │ Rejected │  │ Withdrawn │
                             └──────────┘                    └──────────┘  └───────────┘
```

#### 1. Core Application Data Model ✅
- One application per `(jobId, candidateId)` — duplicates are refused.
- `stageId` points into **the application's own job pipeline**, or to the system outcomes `rejected` / `withdrawn` / `declined` (offer declined). Screens derive a `StageInfo` (name, kind, position) from it. (In the database these are two columns — a stage of the job **or** an outcome, exactly one; §7.)
- Each application keeps a timeline of `StageEvent`s (stage name snapshot, date, label) and, when rejected, a `rejectionReason`.

#### 2. Pipeline Templates & the Pipeline Builder ✅ (`shared/pipeline.ts`, `PipelineBuilder.tsx`)
| Template | Stages |
| :--- | :--- |
| **Standard** | Applied → Screening → Interview → Offer → Hired |
| **Quick exam** | Applied → *Exam* → Selected |
| **Technical** | Applied → Technical Interview → Coding Round → HR Interview → Selected |
| **Full corporate** | Applied → Resume Screening → Technical Interview → Manager Interview → Offer → Hired |
| **Two exams** | Applied → *Exam 1* → Interview 1 → *Exam 2* → Interview 2 → Selected |
| **Walk-in / Store staff** | Applied → Interview → Trial day → Selected |
| **Skilled trade** | Applied → Phone screen → Practical test → Selected |
| **Creative / portfolio** | Applied → Portfolio review → Interview → Selected |

*Italic* = created as an **exam stage** (Module 12). These eight **global** templates are rows of the `PipelineTemplate` table (managed by the super-admin; "Standard" is the default); each company can also save its own templates, visible only inside that company.

- Or a custom pipeline: 2–10 stages, names up to 40 characters. Any middle stage can be made an exam stage.
- **Applied** is always first and locked. The **final (hiring) stage** is always last — it can be renamed, not moved or removed. Middle stages can be added, removed, renamed and reordered **at any time**, even after candidates applied.
- Stage ids are stable: renaming or reordering never touches an application.
- Removing a stage that still holds candidates opens *Move candidates before removing*: the recruiter picks an open destination stage; those candidates move, get a timeline event and are notified.

#### 3. Move Rules ✅ (enforced by the adapter, explained by the UI)
- One step **forward or back** in the job's own order, or **Reject** from any open stage.
- A card in the final stage can only be marked **Offer declined** (by the candidate or the recruiter, while the job isn't closed) — that frees the seat. **Rejected**, **Withdrawn** and **Offer declined** cards cannot move. **Withdrawn** is set only by the candidate.
- Moving into the final stage, Rejected or Offer declined requires confirmation, then shows a 10-second **Undo** — nothing is saved or sent until it ends. A move that puts the job **over capacity** adds a warning to the confirm — it is allowed (Module 10).
- A *closing* job's board stays workable; a *closed* job's board is read-only.

#### 4. The Kanban Board ✅ (`KanbanBoard.tsx`, `PipelineBoard.tsx`)
- Built on `@dnd-kit/core`; columns = the job's pipeline + the Rejected, Withdrawn and Offer declined system columns, colored by the stage's role (Applied grey, final green, Rejected red, Withdrawn muted, middle stages blue/purple/amber by position).
- **CandidateCard:** name, applied date, **AI match score pill**, latest evaluation score.
- **Header:** capacity meter (confirmed / vacancies) and banners — capacity reached · closing, awaiting admin · closed (read-only).
- **Score filter** (All / 80–100 / 60–79 / Below 60 / Not scored, with counts) and **sort** (newest / AI match score / recruiter score).
- **Exam columns** (Module 12): "Exam" tag, result summary, **Import results**, and each card's latest result for that stage.
- **Optimistic UI with rollback:** a drop moves the card instantly; if the adapter refuses or fails, the card snaps back with an explanatory toast. Cards can also be moved with the stage actions in the Evaluation panel.
- **Responsive:** desktop/tablet scroll horizontally (few stages stretch to fill); mobile shows one stage at a time with a picker.

#### 5. Candidate View of Their Application ✅ (`ApplicationDetail.tsx`, `MyApplications.tsx`)
- A **stepper of the job's real stages** ("Stage 2 of 5") and a dated timeline.
- **Withdraw** (with confirmation) from any open stage — the record is kept as *Withdrawn* and the recruiter is notified.
- Rejected applications show the rejection reason (e.g. "This position has been closed.").
- My Applications filters by **progress bucket** — Applied / In progress / Selected / Rejected / Withdrawn — which works across jobs whose stages differ.
- **Zero evaluation leakage:** no scores, notes or AI match scores are ever returned to the candidate.

---

### Module 4: Candidate Evaluation, Scoring & AI Resume Scoring

```
┌─────────────────────────────────────────────────────────────┐
│                 CANDIDATE EVALUATION MODAL                  │
├─────────────────────────────────────────────────────────────┤
│ Candidate: Priya Sharma         Job: Senior React Engineer  │
│ Resume: [📄 priya_resume.pdf]  [Download]                   │
│ AI match: 82 / 100 — "Relevant overlap: react, typescript…" │
│ Stage actions: [◀ Applied]  [Coding Round ▶]  [Reject]      │
├─────────────────────────────────────────────────────────────┤
│ 1. Numeric Score (1 - 10):                                  │
│    [ ★ ★ ★ ★ ★ ★ ★ ★ ☆ ☆ ]  (8 / 10)                        │
│                                                             │
│ 2. Private Recruiter Notes (Internal Only):                 │
│    ┌───────────────────────────────────────────────────┐    │
│    │ Strong understanding of React 19 hooks and        │    │
│    │ TanStack Query optimistic mutations. Passed code  │    │
│    │ test with distinction.                            │    │
│    └───────────────────────────────────────────────────┘    │
│    Character Count: 142 / 500                               │
├─────────────────────────────────────────────────────────────┤
│ Prior Evaluations:                                          │
│ • Technical Interview (Amit Verma): 8/10 — "Great profile"  │
├─────────────────────────────────────────────────────────────┤
│ [ Cancel ]                                [ Save Feedback ] │
└─────────────────────────────────────────────────────────────┘
```

#### 1. Recruiter Evaluation Panel (`EvaluationPanel.tsx`)
- Opens as an interactive modal directly from any candidate card on the Kanban board.
- Displays candidate details, the resume (🟡 the Download button is a placeholder until file storage on Backblaze B2 exists — phase B6), the **AI match** section and the allowed **stage actions**.
- Read-only for admins and on closed jobs.

#### 2. Structured Multi-Factor Scorecard
- **Numeric Rating (1–10):** Validated integer input capturing objective candidate performance.
- **Private Text Note (Max 500 characters):** Rich text area with real-time character counters and remaining capacity warnings.
- **Evaluation history:** all previous evaluations, each tagged with the stage name it was given in, the evaluator and the time. Evaluations can't be edited or deleted.

#### 3. Denormalized Score Surfacing & Data Privacy
- Saving an evaluation updates the application's `latestScore`, shown on the Kanban card.
- **Strict Data Isolation:** evaluations, `latestScore` and the AI match score are stripped from candidate-facing responses.

#### 4. AI Resume Scoring ✅ mock · ⏳ Gemini
| Score | What it judges | Who sees it | When |
| :--- | :--- | :--- | :--- |
| **General score** (0–100 + 2–3 tips) | The resume on its own (no job context) | The candidate | Every resume upload/replace on the Profile page (stored: `generalScore`, `generalFeedback`, `scoredAt`); inline preview in the signup wizard (not stored) |
| **Match score** (0–100 + feedback) | The resume against one job's title, requirements and responsibilities | Recruiter + admin only | Once, when the application is submitted (stored: `matchScore`, `matchFeedback`) |

- **Now:** `shared/scoring.ts` is a deterministic heuristic (same input → same score). Files under 3 KB are treated as unreadable, like a scanned PDF.
- **Score bands** used by the board filter and colors: 80–100 (green) · 60–79 (amber) · below 60 (red) · not scored.
- The score **informs** the recruiter; it never moves, rejects or hides a candidate by itself.
- ⏳ **Backend:** `POST /api/resumes/score-general` (the PDF is uploaded to Backblaze B2 first; the request carries only its key — Vercel caps request bodies at 4.5 MB) → `pdf-parse` → empty text returns `422` "We couldn't read any text in this PDF." (not retryable; the upload still succeeds) → Gemini `gemini-3.5-flash-lite` with a strict-JSON prompt `{ "score": number, "feedback": string[] }`, validated with Zod and clamped → on HTTP 429 **retry once**, then a retryable "try again" error. The match score is computed inside `POST /api/applications`. `GEMINI_API_KEY` lives only in `server/.env`.

---

### Module 5: Event-Driven Notification Engine

```mermaid
sequenceDiagram
    autonumber
    actor Recruiter
    participant Kanban as Kanban Board
    participant Engine as Stage Change (adapter)
    participant InApp as In-App Notification Store
    participant Resend as Email (built — Gmail SMTP)
    actor Candidate
    actor Admins

    Recruiter->>Kanban: Moves Priya from "Applied" to "Screening"
    Kanban->>Engine: updateApplicationStage(appId, stageId)
    Engine->>InApp: notify(candidate, "stage-change")
    Engine-->>Resend: email the candidate
    InApp-->>Candidate: Unread badge + list item
    Engine->>InApp: final stage reached? notify(the company's admin, "candidate-hired")
    Engine->>InApp: confirmed reached vacancies (first time)? notify(owner + company admin, "capacity-reached")
```

#### 1. Event Trigger & Fanout ✅ in-app · ⏳ email
- Every hiring event creates in-app notification rows (`userId`, `kind`, message, unread, deep link, `jobId`).
- ⏳ In the backend phase (B15) the same handlers also send an email — Gmail SMTP now, Resend once a domain is verified (one event, two side effects), including the closing stats to the company's admin. Signup emails (codes, "request received", "new request to review", "expired") are real since B7; approval emails follow with B8.
- **Company events go only to that company's admin** — never to another company's.

#### 2. Notification Kinds ✅
| Kind | Sent to | When |
| :--- | :--- | :--- |
| `stage-change` | Candidate | Moved to another stage (incl. because a stage was removed) |
| `new-applicant` | Job owner | A candidate applied |
| `application-withdrawn` | Job owner | A candidate withdrew |
| `offer-declined` | Job owner (when the candidate declines) + the company's admin | A final-stage candidate declined the offer. When the recruiter marks it instead, the candidate gets a `stage-change` notice |
| `capacity-reached` | Owner + the company's admin | Confirmed reached vacancies — once per crossing; the job stays open |
| `close-requested` / `close-cancelled` | The company's admin | The owner requested / withdrew a close |
| `job-closed` | Affected candidates + owner | An admin finalized the close (with the reason) |
| `candidate-hired` | The company's admin | A candidate reached a job's final stage |
| `job-reassigned` | Receiving recruiter | A disabled or deleted recruiter's non-closed jobs were moved to them |
| `access-requested` | The reviewer: the company's admin (a recruiter asks to join) or every super-admin (a new company, a company-details change) | A verified request is waiting |
| `account` | The user | Account events |

#### 3. Notification Bell & Page ✅ (`NotificationBell.tsx`, `NotificationsPage.tsx`)
- Bell with unread badge in every role's shell; dropdown of recent alerts; **Mark all as read** (optimistic).
- The page lists every alert with its kind label and deep link; each role has its own route (`/app`, `/recruiter`, `/admin`, `/super` + `/notifications`).
- **Achievement empty state:** *"You're all caught up 🎉"*. ⏳ Filter by kind is not built yet.

---

### Module 6: Role-Scoped Analytics & Intelligence Suite

Because every job has different stages, cross-job charts use **progress buckets**: each stage maps to **Applied**, **In progress** (middle stages), **Selected** (the final stage), **Rejected** or **Withdrawn**.

#### 1. Recruiter Analytics ✅ (`RecruiterAnalytics.tsx`)
Scoped to the recruiter's own jobs:
- **Summary tiles** (open jobs, total applications, in progress, confirmed) and **applications per progress bucket**.
- **Average time per bucket**, **applicants per job**, and an **application trend**.
- **One job's pipeline:** pick a job to see counts for its **real stages** (plus Rejected/Withdrawn) and its confirmed vs. vacancies (`getJobPipelineAnalytics`).

```
┌────────────────────────────────────────────────────────────────────────┐
│                      RECRUITER ANALYTICS OVERVIEW                      │
├───────────────────┬───────────────────┬────────────────┬───────────────┤
│    OPEN JOBS      │TOTAL APPLICATIONS │  IN PROGRESS   │   CONFIRMED   │
├───────────────────┴───────────────────┴────────────────┴───────────────┤
│  PROGRESS BUCKETS (all jobs)            ONE JOB'S PIPELINE (QA Eng.)   │
│   Applied      [████████]               Applied      [███]             │
│   In progress  [██████]                 Exam         [██]              │
│   Selected     [███]                    Selected     [███]  3/3 ✔      │
│   Rejected     [████]                   Rejected     [█]               │
│   Withdrawn    [█]                      Withdrawn    [ ]               │
└────────────────────────────────────────────────────────────────────────┘
```
*(Illustrative bar lengths; the per-job stage names come from that job's pipeline — here the seeded QA Engineer job, Quick exam template.)*

#### 2. Administrator Organization Analytics ✅ (`OrgAnalytics.tsx`)
- Company-wide tiles and progress-bucket charts across all of **the admin's company's** recruiters and jobs, plus an application trend.
- **Recruiter breakdown table:** jobs posted, applications and hires per recruiter.

#### 3. Strict Query-Level Scoping
- Recruiter analytics are computed only from jobs where `postedByRecruiterId` = the recruiter; a per-job view of someone else's job is refused.
- A company admin gets the aggregates of their own company only; the super-admin gets platform counts (companies by status, people by role, jobs) — never candidate data.

---

### Module 7: Secure File Handling & Resume Pipeline

```
  ┌─────────────────┐       1. Select File       ┌────────────────────────┐
  │ Candidate Client│ ─────────────────────────▶ │ Client Validation (5MB)│
  └────────┬────────┘                            └───────────┬────────────┘
           │                                                 │ 2. Valid PDF
           │ 3. Request Presigned URL                        ▼
           ▼                                     ┌────────────────────────┐
  ┌─────────────────┐ 4. Return Presigned Upload │ In-Browser PDF Preview │
  │ Express Backend │ ─────────────────────────▶ │  (Iframe / Embed)      │
  └────────┬────────┘                            └────────────────────────┘
           │
           │ 5. Direct PUT Upload (Bypasses Backend Memory Buffer)
           ▼
  ┌───────────────────────────────────────────────────────────────────────┐
  │               Backblaze B2 Object Storage Bucket (built, B6)            │
  │               (Storage Key: <prefix>/resumes/<owner>/<random>)        │
  └───────────────────────────────────────────────────────────────────────┘
```

#### 1. Upload Validation ✅ (`upload.ts`)
- **Type:** PDF only (`application/pdf`, `.pdf`).
- **Size:** at most **5 MB**.
- **Instant feedback:** an inline error ("please upload a PDF under 5 MB") before any transfer starts.

#### 2. Progress-Tracked Uploads ✅ (`ApplyModal.tsx`, `CandidateProfile.tsx`)
- A simulated progress bar today; ⏳ real XHR progress events against Backblaze B2 later — phase B6 (same callback signature).
- A profile upload/replace is followed by the AI general score (Module 4).

#### 3. Direct-to-Storage Presigned Backblaze B2 Architecture ✅ Built (phase B6)
1. The client requests a presigned upload URL from Express (`POST /api/uploads/presign`; type and size re-checked on the server).
2. The browser `PUT`s the file directly to Backblaze B2 (S3-compatible) — file bytes never pass through the API.
3. Only the metadata (`key`, `fileName`, `sizeBytes`) is saved in the database (the `Resume` and `Upload` tables already exist). Downloads go through `GET /api/files/:key`, which checks access and redirects to a short-lived presigned GET.

---

### Module 8: Interactive Landing Experience & Cyber Physics Engine

#### 1. Animated Intro Gate (`IntroGate.tsx`)
- A full-screen animated intro (about 6 seconds, **no video** — CSS keyframes and inline SVG: circuit traces, the owl mark, the HIRELENS wordmark, a loading counter that zooms into the page) shown on first visit to `/`.
- Uses `sessionStorage` (`hirelens_intro_seen`) to prevent repetitive playback on page refresh.
- Includes an optional synthesised sound (Web Audio, off by default), an instant "Skip" (also `Esc`) and a still brand card for reduced-motion users.

#### 2. Camera Pixel-Grid Hero (`landing/Hero.tsx` & `LensGrid.tsx`)
- One 2D `<canvas>` of square cells tinted with the logo gradient (green → cyan → blue). Idle, it is a slow wave field whose cells lift under the pointer.
- **Opt-in camera:** the "Turn on your lens" button calls `getUserMedia`; the video is drawn into a canvas the size of the grid and each cell takes that pixel's brightness. Frame-to-frame change lifts the cell, so movement raises the pixels. Nothing is recorded or sent, and the stream stops when the hero leaves the screen or the tab is hidden.
- **Cost control:** fixed typed-array buffers, a pre-built colour table, camera sampling capped at 30 fps, and the loop runs only while the hero is visible and the intro is not covering it.

#### 3. Scroll Sections (`Statement.tsx`, `HowItWorks.tsx`, `Stories.tsx`, `RoleDoors.tsx`)
- **Statement:** one sentence whose words light up from a single scroll-driven CSS variable.
- **How it works:** a six-step timeline (post, move, score, resume, capacity, close) with sticky titles, a gradient beam that follows the scroll, and a small coded copy of the real screen per step. No video.
- **Stories:** five role stories (candidate, recruiter, company admin) in a draggable row; hovering a card lifts a real screenshot out from behind it. They describe what the product does and are not customer quotes.
- **Role doors:** three links straight to `/signup/candidate`, `/signup/recruiter` and `/signup/company`.

#### 4. Dot-Portrait Team & Signatures (`Team.tsx`, `teamPortrait.ts`, `SignOff.tsx`)
- Each member's cut-out photo is sampled into about 11,000 points and drawn as WebGL points (raw WebGL, no library); brightness sets point size and glow. Clicking, or the 8-second timer, blends every point into the next face.
- A round cursor steers previous/next, names resolve through a scramble effect, and the team is **Jaydeep Prajapati**, **Het Pagi** and **Harshil Lalluvadiya**.
- **Signatures:** the three names are drawn letter by letter from paths generated once from the Lastoria font (`signaturePaths.ts`), so no font file or font parser ships.

#### 4b. Shared Site Chrome (`components/site/`)
- `SiteNav` (a pill that widens and drops a menu panel, with scroll progress), `SiteFooter` (every link opens a real page; cursor-revealed dotted wordmark), `ClickEffects` (crosshair on click, landing only) and page changes through the View Transitions API.
- Used by the landing page, `MarketingLayout` (`/about`, `/contact`, `/help`) and `PublicAppLayout` (job board, terms, privacy). Lenis provides smooth scrolling on the dark pages.

#### 5. Interactive 404 Experience (`NotFoundPage.tsx`)
- Multi-step animated recovery sequence:
  - **Step 0:** Large glowing `"404"` watermark fades in.
  - **Step 1 (1.2s):** A vector Owl character flies into the viewport.
  - **Step 2 (3.5s):** The Owl perches beside the digits, blinks its eyes, and deploys a magnifying glass over the `'0'`.
  - **Step 3 (6.5s):** A recovery card slides up with clear navigation pathways back to safety.

---

### Module 9: Glassmorphism UI Design System & Component Library

#### 1. Glass Design Tokens (`styles/glass.css`)
HireLens employs a signature frosted-glass visual aesthetic scoped strictly under `.hl-app`:
- `.glass`: Main UI surfaces (`rgba(255, 255, 255, 0.55)` with `backdrop-filter: blur(16px)`).
- `.glass-strong`: High-priority modals and dialogs (`rgba(255, 255, 255, 0.72)` with `backdrop-filter: blur(24px)`).
- `.glass-subtle`: Inner containers and Kanban columns (`rgba(255, 255, 255, 0.38)` with `backdrop-filter: blur(10px)`).
- `.glass-hover`: Interactive elements with smooth 2px elevation lift and amplified drop shadows.

#### 2. Dynamic Role Theming
CSS custom property `--role` dynamically rebinds based on the authenticated user:
- Candidate View: `.role-candidate` → `--role: #f97362` (Coral)
- Recruiter View: `.role-recruiter` → `--role: #8b5cf6` (Purple)
- Company Admin View: `.role-admin` → `--role: #2da8b8` (Teal)
- Super-admin View: `.role-superadmin` → `--role: #d97706` (Amber)

#### 3. The Reusable UI Primitives (`components/ui/`)
1. **`Button`**: primary, secondary, outline, ghost and destructive variants with loading spinners.
2. **`Card`**: frosted glass container.
3. **`Badge`**: role, status and stage badges (`StageBadge` takes the job's stage info; `MatchScoreBadge` for AI scores).
4. **`Field`**: input wrapper with label, helper text, error and character counter.
5. **`Avatar`**: picture with an initials fallback.
6. **`Progress`**: animated progress bar in the role accent.
7. **`Skeleton`**: shimmer placeholders matching the target layout.
8. **`Modal`**: focus-trapped dialog (unique title id per modal, so stacked dialogs stay accessible) + `ConfirmModal`.
9. **`DataTable`**: a real `<table>` on desktop/tablet, stacked cards on mobile, from one column definition.
10. **`StateWrapper`**: enforces the 4-state rule (Loading / Empty / Error / Success).
11. **`EmptyState`**: Standard, NoResults and Achievement variants.
12. **`ErrorState`**: what happened + why + a Retry action.
13. **`ErrorBoundary`**: keeps a render crash inside one section.
14. **`Toaster`**: global toast host.
15. **`Banner`**: inline status strip (capacity reached, closing, closed).
16. **`CapacityMeter`**: confirmed / vacancies bar with normal, at-capacity and over-capacity states.

---

### Module 10: Job Lifecycle, Vacancies & Two-Step Closing

```
   Save as draft ──▶ DRAFT ──Publish──▶ PUBLISHED ──Recruiter: Close──▶ CLOSING ──Admin: Finalize──▶ CLOSED
                                            ▲                              │
                                            └──── Recruiter: Withdraw ─────┘
                     Admin can also close a PUBLISHED job directly. No unpublish, reopen or delete.
```

#### 1. The One-Page Job Form ✅ (`JobForm.tsx`)
- Sections with a **sticky summary rail** (live summary + what's missing): Basics (title, type, location, description) · Company (prefilled from the recruiter) · Hiring (**vacancies**, optional salary min/max) · Responsibilities and Requirements (list editors) · **Hiring pipeline** (templates + builder, Module 3).
- **Save as draft** needs only a title; **Publish** needs the whole form valid.
- Editing: lowering vacancies below the confirmed count is allowed with a warning; a closed job can't be edited.

#### 2. Vacancies & the Capacity Notice ✅
- **Confirmed** = applications in the job's final stage. Capacity = confirmed / vacancies, shown by `CapacityMeter` on the dashboard, Manage Jobs, the board and the admin screens.
- When confirmed reaches vacancies, the owner and **the company's admin** get **one** `capacity-reached` notification. `capacityNotifiedAt` prevents repeats and is cleared when the count drops below vacancies, so a new crossing notifies again.
- **The job never closes automatically**, and moves are never blocked — going over capacity only adds a warning to the move confirm.

#### 3. Step 1 — the Recruiter Requests the Close ✅
- **Close** (with a confirm explaining both steps) sets the status to **closing**: the job disappears from the public board, new applications are refused, and the board stays workable. The company's admin is notified.
- The recruiter can **Withdraw close request** → back to published (the admin is notified).

#### 4. Step 2 — the Company Admin Finalizes ✅ (`FinalizeCloseModal.tsx`)
- Every applicant still in an **open stage** is rejected with *"This position has been closed."* and notified.
- If **confirmed > vacancies**, a choice is **mandatory**: **Keep all**, or **Pick exactly `vacancies`** candidates to keep (list with score filter and sort; confirm stays disabled until exactly that many are ticked). Unpicked confirmed candidates are rejected with *"The position has been filled."* and notified.
- The owner is notified; the job becomes **closed** and its board read-only.
- ⏳ Future (phase B15): email the closing stats to the company's admin.

---

### Module 11: Admin Console & Recruiter Management

#### 1. Admin Dashboard ✅
- **Needs your attention:** recruiters waiting for approval, jobs *closing — awaiting your close* and jobs at/over capacity, each linking to its page.
- Company tiles, a progress-bucket chart and per-recruiter cards — own company only.

#### 2. Jobs & Job Detail ✅ (`/admin/jobs`, `/admin/jobs/:id`)
- Every job of the admin's company, any status, with owner, applicants and capacity; search plus status and owner filters. Another company's job id answers "not found".
- Job detail: summary, capacity, the **read-only pipeline board** (same columns and score filter as the recruiter's; no moves), read-only evaluations, and **Finalize close** (Module 10).

#### 3. Recruiter Management ✅ (`/admin/recruiters`, `/admin/recruiters/:id`, also `/admin/users`)
| Action | Behaviour |
| :--- | :--- |
| **Access requests** (tab) | Verified signups asking to join the company, each with what they typed, how the company was matched and **warnings** (same name / mobile / LinkedIn as a colleague, Gmail address, found by name only, shared host…). **Approve** (the confirm repeats the warnings) or **Reject** (reason required, emailed) |
| **Create** | Name, email, designation, phone — **no company field** (always the admin's own company) → status *invited* + a **temporary password shown once** (copy button); first login = email code + own password |
| **Edit** | Update the same fields (duplicate emails refused; a changed email must be verified at the next login) |
| **Reset password** | New temporary password, shown once; the recruiter is back to *invited* and sets up again at the next login |
| **Disable / Enable** | A disabled recruiter can't log in. **Disabling is blocked** until every non-closed job they own (published, closing **and draft**) is reassigned to another **active** recruiter of the same company |
| **Delete** | Soft delete, with the same required reassignment of every non-closed job (the receiver is notified). Closed jobs stay under the deleted recruiter as history |

Every one of these actions is written to the company's **audit log** (`/admin/audit`).

#### 4. User Management ✅ (`/admin/users`)
- The company's team plus the candidates who applied to its jobs (candidates read-only), with search and role/status filters; disable/enable recruiters (the admin can't be disabled here; a candidate's account can't be disabled by a company); a Create recruiter button. No admin creation anywhere in the UI — a company's admin exists only through the company signup.

#### 5. Company Profile & Audit Log ✅ (`/admin/company`, `/admin/audit`)
- Profile fields (logo, industry, size, city, founded, about) save at once. **Name, website and LinkedIn** change only through a request the HireLens super-admin approves.
- The audit log lists the company's approvals, rejections, account and profile changes (searchable; never candidate data).

#### 6. Super-admin Portal ✅ (`/super/*`)
- Overview (counts only), Requests (new companies and company-details changes, with warnings; approve / reject with a reason), Companies (disable with a reason / enable), Industries, global Pipeline templates, the full Audit log, Notifications.

---

### Module 12: Exam Stages & Exam Result Import

An **exam is a configurable stage type**, not a global stage. A job may have no exam, one exam, or several (Exam 1 → Interview → Exam 2 …); each exam stage is identified by its own stage **id** and keeps its own settings and results.

```
  Applied ─▶ [Exam 1] ─▶ Technical Interview ─▶ [Exam 2] ─▶ Selected
               │                                  │
         Import results                     Import results       (results keyed by job + stage id
         (its own config)                   (its own config)       + application; never by name)
```

#### 1. Configuring an exam stage ✅ (`PipelineBuilder.tsx`, `ExamStageConfig.tsx`)
- Any **middle** stage has an **Exam** toggle (Applied and the final stage are always normal). The "Quick exam" template creates its *Exam* stage as an exam stage; the **Two exams** template creates *Exam 1* and *Exam 2*.
- Settings per exam stage (`PipelineStage.exam: ExamConfig`):

| Setting | Meaning |
| :--- | :--- |
| Exam name (optional) | e.g. "Technical Aptitude Test" — a file row naming a different exam gets a warning |
| Maximum marks (optional) | Used when the file has no Total column |
| Pass mark % (optional) | When set, pass/fail is calculated; otherwise the file's own Result column is used |
| Who can receive results | *Only candidates in this stage* (default) · *In this stage or past it* · *Any application of the job* |
| Categories | Editable bands (name + minimum %). Default: Excellent 90 · Good 75 · Average 60 · Low 0 — not hard-coded; rename, re-threshold, add or remove |

- An exam stage that already holds results can't be removed or switched back to normal (the row is locked with an explanation; the adapter refuses it too). Its settings can still change — pass/fail and categories are **derived at read time**, so stored results always follow the current settings.

#### 2. Import pipeline ✅ (`shared/exam/*` for the rules, `client/src/lib/exam/{extract,mockOcr}.ts` for reading the file — separate concerns)
```
 file ─▶ extract.ts ──────────────▶ columns.ts ─▶ normalize.ts ─▶ matching.ts ─▶ scoring.ts ─▶ preview.ts ─▶ [confirm] ─▶ lib/api/exams.ts
        .xlsx/.xls/.csv → SheetJS   header row,     "45/50","84%",   THIS job only:   total, %,      counts +        re-checks every row,
        .pdf / image-only xlsx →    variant names,  "AB", Pass/Fail  ID → email →     pass/fail,     per-row          stores attempts,
        mockOcr.ts (SIMULATED)      conflicts →     → typed values   exact name;      category       decisions        never moves a card
        → text → parseTextTable     unmapped        + row errors     eligibility.ts   (stage config)
```
- **Extraction:** `.xlsx`, `.xls`, `.csv` are read by SheetJS (lazy-loaded) — no OCR. A PDF with a text layer goes to (simulated) text extraction; a scanned PDF or a workbook with only images goes to (simulated) OCR. ⏳ Real `pdf-parse` / OCR in the backend; the rest of the flow is unchanged because both return plain text.
- **File checks:** type (images refused), empty, > 10 MB, renamed files (`.xlsx` without a ZIP signature, `.pdf` without `%PDF-`), damaged workbooks, password-protected files, workbooks with no data.
- **Column mapping:** exact matches of known variants after normalising case/spacing/punctuation (Name / Candidate Name / Student Name / Full Name, First + Last name, Email / E-mail ID, Application ID, Candidate ID, Roll No / Enrollment No, Marks / Score / Obtained Marks, Total / Max Marks / Out Of, Percentage / %, Result / Status / Pass/Fail, Attendance, Correct / Incorrect, Rank, Category / Grade, Exam, Attempt). "Percentile" and "S.No" are never used. Two columns for one field → neither is mapped. Blocking errors: no identifier, no marks, marks without any total, one column used twice. Every field can be remapped by hand.
- **Matching (same job only):** HireLens application/candidate ID (a roll-number column counts only if it equals one) → email → exact name (case, spacing, punctuation and **word order** ignored; no fuzzy matching). **Needs review:** several applicants fit, the ID and email disagree, or the same applicant is in two rows. **Unmatched:** nobody in this job, or not eligible for this stage (with "Currently in …").
- **Scoring:** total = file → stage max marks → error (never guessed); % = obtained ÷ total (or the file's %; mismatches warned); pass/fail = stage pass mark → file Result; category = the stage's bands. `AB` / `Absent` / Attendance "A" → an **Absent** attempt with no score.

#### 3. Preview & confirmation ✅ (`ExamImportModal.tsx`)
- Fact strip (job · exam stage · who can receive results · max marks · pass mark), then file → **progress bar** → "Parsing…" → **Detected columns** (select per field, first value, unused columns) → **Import preview**: *Detected · Matched · Needs review · Unmatched · Invalid · Excluded* chips and a row table (file values, matched candidate + how, score, category, pass/fail, status, reasons).
- Per row: choose the applicant (Needs review), assign to an eligible applicant (Unmatched), exclude/include, undo.
- **Nothing is written until "Import N results".** Only Matched rows are sent. The adapter re-checks ownership, job status (published or closing), that the stage id is an exam stage of this job, that each application belongs to this job and is eligible, once per batch, and marks in range — all-or-nothing.

#### 4. On the board ✅
- Exam columns keep the normal Kanban look plus an **Exam** tag, a summary (*results · awaiting · attended · absent · passed · failed*) and **Import results** (owner boards of published/closing jobs only).
- Cards in an exam column show the latest result for **that** stage ("42/50 · 84% · Good · Passed", "#2" for re-attempts) or "Awaiting result". Other cards are unchanged; a job without exam stages shows no exam controls.
- **Attempts:** every import is a batch; each row becomes attempt N+1 for (application, stage). Earlier attempts are kept and listed in the candidate panel's **Exam results** section.
- **No automatic moves.** Importing only stores exam data; recruiters move candidates as usual.
- **Admin:** read-only exam columns and results (no Import). **Candidates never see exam results.**

#### 5. Persistence
- ✅ Frontend phase: results live in the in-memory mock store — they survive navigation and re-renders; a browser reload resets them with all other demo data.
- ⏳ Backend phase (B14): `ExamResult` / `ExamImport` rows — **imported results must survive a page refresh.** The two tables already exist in the database (§7), with the isolation rules enforced by foreign keys.

#### 6. Test files ✅
`Resources/Testing Docs/OCR test/` (`Resources/` is the folder next to `PROJECT/`, outside the git repo) — 40 generated exports (normal files, header variants, title rows and footers, multi-sheet, percentage-only, "45/50" marks, first/last names, ambiguous names, unmatched and ineligible people, wrong-job IDs, roll numbers, absent rows, invalid values, duplicates, ID/email conflicts, missing/ambiguous columns, a second exam stage and a re-attempt, a wrong exam name, 120 rows, text-layer/scanned/blank/fake/encrypted PDFs, fake/damaged/renamed/empty workbooks, an image) with a README giving the expected preview for each, plus the generator script.

---

## 5. End-to-End User Workflows & Data Flow Scenarios

```mermaid
sequenceDiagram
    autonumber
    actor Candidate
    actor Recruiter
    actor Admin
    participant Frontend as HireLens UI
    participant API as Adapter Layer (lib/api)
    participant Store as In-Memory Store (DB later)

    Note over Recruiter, Store: 1. Recruiter posts a job with its own pipeline
    Recruiter->>Frontend: Job form: "Technical" template, vacancies = 2, Publish
    Frontend->>API: createJob(input, recruiterId)
    API->>Store: Job { pipeline, vacancies, status: "published" }

    Note over Candidate, Store: 2. Candidate applies
    Candidate->>Frontend: /jobs/:id → Apply (resume + cover note)
    Frontend->>API: applyToJob({ jobId, resume, coverNote })
    API->>Store: Application in "Applied" + one-time AI matchScore
    API->>Store: notify(candidate), notify(recruiter "new-applicant")

    Note over Recruiter, Store: 3. Kanban moves → capacity notice (job stays open)
    Recruiter->>Frontend: Move card one step (confirm into final stage)
    Frontend->>API: updateApplicationStage(appId, stageId)
    API->>Store: checkMove() → move + timeline + notify(candidate)
    API->>Store: confirmed = vacancies → notify(owner + company admin "capacity-reached") once

    Note over Recruiter, Admin: 4. Two-step close
    Recruiter->>Frontend: Close → confirm
    Frontend->>API: requestJobClose(jobId) → status "closing", the company's admin notified
    Admin->>Frontend: /admin/jobs/:id → Finalize close (keep all / pick exactly N if over capacity)
    Frontend->>API: finalizeJobClose(jobId, adminId, choice)
    API->>Store: reject open applicants + notify; status "closed"; owner notified
```

### Scenario A: Candidate Job Discovery & Application
1. The candidate visits `/jobs` → `useJobs()` → `getJobs()` (published jobs only) with loading skeletons.
2. Location/type filters and search; a typo like *"enginer"* suggests *"engineer"*.
3. `/jobs/:id` → **Apply** opens `ApplyModal`; the PDF is validated (≤ 5 MB) and uploaded with a progress bar.
4. `applyToJob()` creates the application in the job's **Applied** stage and computes the AI **match score once**; the candidate and the recruiter are notified.
5. The candidate follows it on `/app/applications/:id` — a stepper of **that job's** stages — and can withdraw (the record stays as *Withdrawn*).

### Scenario B: Recruiter Pipeline Review & Candidate Progression
1. The recruiter opens `/recruiter/jobs/:id/board`; columns come from the job's `pipeline` plus Rejected/Withdrawn.
2. They filter by AI match score ("80–100"), open a card, read the AI feedback and evaluation history.
3. They move a candidate one step forward. `checkMove()` allows it; the UI moves the card optimistically; `updateApplicationStage()` re-checks the rules, writes the move, adds a timeline event and notifies the candidate. On failure the card snaps back with a toast.
4. Moving into the final stage asks for confirmation; reaching the vacancies sends the one-time capacity notice. The job **stays open**.

### Scenario C: Recruiter Private Candidate Evaluation
1. The Evaluation panel shows the resume, AI match and prior evaluations.
2. The recruiter gives `8/10` with a note (500-character limit, live counter).
3. `addEvaluation()` stores it tagged with the current stage and updates `latestScore` on the card. The candidate never sees it.

### Scenario D: Administrator Recruiter Provisioning & Management
1. The company admin opens `/admin/recruiters` → **Create recruiter** (name, email, designation, phone — the company is always the admin's own).
2. `createRecruiter()` creates a user with `role: "recruiter"`, `status: "invited"`, `companyId` = the admin's company, and returns a **temporary password**, shown once. The recruiter's first login asks for an email code and their own password.
3. Later the admin can edit, reset the password, disable/enable, or delete — disabling and deleting first require reassigning every non-closed job (published, closing and draft) to an active recruiter of the same company, who is notified.
4. The other way in: a recruiter signs up, is matched to the company, verifies their email, and the admin approves the request under **Access requests**.

### Scenario E: Editing a Pipeline That Already Has Candidates
1. The recruiter removes **Screening**, which holds two candidates, and saves.
2. *Move candidates before removing* offers only open stages of the new pipeline; they pick **Applied**.
3. `updateJob(jobId, input, { [screeningId]: "applied" })` saves the pipeline, moves both applications, and notifies both candidates.

### Scenario F: Over-Capacity Close
1. A job has 2 vacancies and 3 candidates in its final stage; the recruiter requests the close.
2. The admin's Finalize modal requires a choice. They pick exactly 2 (filtered by match score).
3. The third confirmed candidate is rejected with "The position has been filled."; open-stage applicants get "This position has been closed."; everyone affected and the owner are notified; the job is closed.

### Scenario G: Importing Exam Results
1. On **Graduate Engineer Trainee** (Applied → Exam 1 → Technical Interview → Exam 2 → Selected) the Exam 1 column shows "0 results · 5 awaiting". The recruiter clicks **Import results**.
2. They drop the exam software's `.xlsx`. It is read locally (progress bar) and parsed by SheetJS — no OCR for a spreadsheet.
3. The header row is found; "Student Name", "E-mail ID", "Marks Obtained (out of 50)" are mapped. An unclear column stays unmapped with an error until they pick it.
4. Rows are matched to **this job's** applicants only; Exam 1's rule (*in it or past it*) and settings (max 50, pass 40%, bands) apply. The preview shows e.g. *Detected 120 · Matched 112 · Unmatched 5 · Needs review 3*.
5. They choose the right "Aarav Kumar" for an ambiguous row, exclude a duplicate, and press **Import 113 results**.
6. `commitExamImport()` re-checks and stores attempt 1 per row. Cards in Exam 1 show "45/50 · 90% · Excellent · Passed"; nobody moves. A later re-test adds attempt 2 and keeps attempt 1.
7. The same file on another job's "Exam 1" can't touch these applications — matching is scoped to that job and the adapter rejects any other job's application id.

---

## 6. State Management & Data Architecture

HireLens establishes a strict architectural boundary between **Server State** and **Client UI State**.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                             STATE DIVISION ARCHITECTURE                     │
├──────────────────────────────────────┬──────────────────────────────────────┤
│      SERVER STATE (TanStack Query)   │        CLIENT UI STATE (Zustand)     │
├──────────────────────────────────────┼──────────────────────────────────────┤
│ • Remote data fetched via adapters   │ • Modal open / closed toggles        │
│ • Jobs, Applications, Evaluations    │ • Active filter & search parameters  │
│ • Notifications & Analytics metrics  │ • Currently dragged Kanban card      │
│ • Automated cache invalidation       │ • Multi-step form wizard persistence │
│ • Rules enforced in adapters (shared)│ • Mock signed-in user (demo session) │
│ • Optimistic UI mutations & rollback │ • Active user session & role toggle  │
│ • SWR (Stale-While-Revalidate)       │ • Transient global toast alerts      │
└──────────────────────────────────────┴──────────────────────────────────────┘
```

### 6.1 The Universal 4-State UX Rule
Every data-driven component implements four explicit states via `<StateWrapper>`:
1. **Loading State:** Displays structural skeleton placeholders matching the exact target geometry (no generic full-page spinners).
2. **Empty State:** Context-specific messaging provided in three distinct variations:
   - *Standard Empty:* "You haven't applied to any jobs yet."
   - *No Results Match:* "No jobs match 'X'. Clear filters or try searching for 'engineer'."
   - *Achievement Empty:* "You're all caught up 🎉 (0 unread notifications)."
3. **Error State:** Humanized explanations diagnosing the issue with an actionable "Retry" button.
4. **Success State:** High-performance render of the requested data payload.

---

## 7. Database Schema & Data Model Specification

✅ **Built (database, phase B3).** The schema is `server/prisma/schema.prisma` — **29 tables** on PostgreSQL 18 (Neon) — 27 from B3, `Embedding` (pgvector, search by meaning) since B13b and `AiKey` (AI keys added from the app) since B15b — created by the migrations in `server/prisma/migrations` and seeded with the same demo world the frontend mock uses. The TypeScript types in `shared/types/*` were its draft; the authoritative description (every table, every difference from the types, every constraint) is [docs/architecture.md](docs/architecture.md) §6.1. The diagram shows the relationships and the key columns.

```mermaid
erDiagram
    COMPANY ||--|| USER : "has one admin"
    COMPANY ||--o{ USER : "employs (recruiters, admin)"
    COMPANY ||--o{ JOB : "owns"
    COMPANY ||--o{ ACCESS_REQUEST : "receives"
    COMPANY ||--o{ PIPELINE_TEMPLATE : "saves own"
    COMPANY ||--o{ AUDIT_LOG : "is about"
    INDUSTRY ||--o{ COMPANY : "classifies"
    USER ||--o| CANDIDATE_PROFILE : "extends (if candidate)"
    USER ||--o{ RESUME : "uploads"
    RESUME ||--o| CANDIDATE_PROFILE : "is current resume of"
    RESUME ||--o{ APPLICATION : "was submitted with"
    USER ||--o{ ACCESS_REQUEST : "applies / reviews"
    USER ||--o{ VERIFICATION_CODE : "proves email"
    USER ||--o{ SETUP_TICKET : "first login"
    USER ||--o{ JOB : "posts (if recruiter)"
    USER ||--o{ APPLICATION : "submits (if candidate)"
    USER ||--o{ EVALUATION : "authors (if recruiter)"
    USER ||--o{ NOTIFICATION : "receives"
    USER ||--o{ UPLOAD : "owns"
    JOB ||--|{ PIPELINE_STAGE : "owns (ordered)"
    JOB ||--o{ APPLICATION : "receives"
    PIPELINE_STAGE ||--o{ APPLICATION : "holds (or an outcome)"
    APPLICATION ||--o{ STAGE_EVENT : "logs timeline"
    APPLICATION ||--o{ EVALUATION : "contains"
    PIPELINE_STAGE ||--o{ EXAM_IMPORT : "receives (exam stages)"
    EXAM_IMPORT ||--|{ EXAM_RESULT : "creates"
    APPLICATION ||--o{ EXAM_RESULT : "has attempts"

    USER {
        string id PK
        string name
        string email "lower-case; unique among non-deleted users"
        string passwordHash "bcrypt; null for the super-admin"
        enum role "candidate | recruiter | admin | superadmin"
        enum status "active | invited | pending | rejected | disabled"
        string companyId FK "recruiters and admins only"
        string phone
        string designation
        string linkedIn
        datetime emailVerifiedAt
        int tokenVersion
        datetime deletedAt "soft delete"
        datetime createdAt
    }

    COMPANY {
        string id PK
        string name
        string nameKey "matching key"
        string website
        string domainKey "unique among non-rejected companies"
        boolean sharedHost
        string linkedInUrl
        string linkedInKey
        string industryId FK "null when Other"
        string industryOther
        enum size "1-10 | 11-50 | 51-200 | 201-500 | 501-1000 | 1000+"
        string hqCity
        int foundedYear
        string about
        string logoKey "B2 object key"
        enum status "pending | active | rejected | disabled"
        string adminUserId FK "unique"
        string rejectionReason
        datetime approvedAt
        datetime disabledAt
    }

    CANDIDATE_PROFILE {
        string userId PK, FK
        string headline
        string location
        string[] skills "max 20"
        string linkedIn
        string portfolio
        string resumeId FK "the candidate's own resume"
    }

    RESUME {
        string id PK
        string candidateId FK
        string key "unique; B2 object key"
        string fileName
        int sizeBytes
        datetime uploadedAt
        int generalScore "0-100, candidate-visible"
        string[] generalFeedback
        datetime scoredAt
    }

    ACCESS_REQUEST {
        string id PK
        enum kind "company-registration | recruiter-join | company-change"
        enum status "unverified | pending | approved | rejected | expired"
        string userId FK
        string companyId FK
        enum matchedBy "website | name | linkedin"
        json submitted
        json changes
        json flags
        datetime verifiedAt
        string reviewerId FK
        datetime reviewedAt
        string rejectionReason
        datetime expiresAt
    }

    JOB {
        string id PK
        string companyId FK
        string title
        string description
        string[] responsibilities
        string[] requirements
        string location
        enum type "full-time | part-time | internship | contract"
        int salaryMin "nullable"
        int salaryMax "nullable"
        int vacancies
        enum status "draft | published | closing | closed"
        string postedByRecruiterId FK
        datetime closeRequestedAt
        datetime closedAt
        datetime capacityNotifiedAt
    }

    PIPELINE_STAGE {
        string jobId PK, FK
        string id PK "stable; 'applied' first, 'final' last; unique inside the job"
        string name
        int order
        enum type "normal | exam (middle stages only)"
        json exam "ExamConfig, only on exam stages"
    }

    APPLICATION {
        string id PK
        string jobId FK
        string candidateId FK
        string stageId FK "a stage of ITS job - or null"
        enum outcome "rejected | withdrawn | declined - or null"
        string resumeId FK
        string coverNote
        string rejectionReason
        string declineReason
        int matchScore "0-100, recruiter/admin only"
        string[] matchFeedback
        datetime createdAt
        datetime updatedAt
    }

    STAGE_EVENT {
        string id PK
        string applicationId FK
        string stageId "snapshot"
        string stageName "snapshot"
        enum kind "applied | active | final | rejected | withdrawn | declined"
        string label
        datetime at
    }

    EVALUATION {
        string id PK
        string applicationId FK
        string recruiterId FK
        int score "1 - 10"
        string note
        string stageId "snapshot"
        string stageName "snapshot"
        datetime createdAt
    }

    EXAM_IMPORT {
        string id PK
        string jobId FK
        string stageId FK "exam stage of the same job"
        string stageName "snapshot"
        string fileName
        enum source "excel | csv | pdf-text | ocr"
        int rowCount
        int imported
        int unmatched
        int needsReview
        int excluded
        int invalid
        string importedById FK
        datetime createdAt
    }

    EXAM_RESULT {
        string id PK
        string jobId FK
        string stageId FK
        string applicationId FK "must belong to the same job"
        string importId FK "must be for the same job and stage"
        int attempt "1..n per (application, stage)"
        boolean absent
        float obtained
        float total
        float percentage
        enum fileResult "pass | fail | null"
        string fileCategory
        float correct
        float incorrect
        string rank
        string externalId "roll no. as in the file"
        string attemptLabel
        enum source "excel | csv | pdf-text | ocr"
        int sourceRow
        datetime createdAt
    }

    PIPELINE_TEMPLATE {
        string id PK
        string name "unique per scope, ignoring case"
        string description
        string[] stages "2-10"
        string[] examStages "middle stages only"
        enum scope "global | company"
        string companyId FK
        string createdById FK
        boolean isDefault "exactly one"
    }

    NOTIFICATION {
        string id PK
        string userId FK
        enum kind "stage-change | new-applicant | application-withdrawn | offer-declined | job-closed | capacity-reached | close-requested | close-cancelled | candidate-hired | job-reassigned | access-requested | account"
        string message
        boolean read
        string href "a path inside the app"
        string jobId FK
        datetime createdAt
    }

    AUDIT_LOG {
        string id PK
        string actorId FK "null = the system"
        string actorName
        enum actorRole "candidate | recruiter | admin | superadmin | system"
        string companyId FK
        string action "e.g. company.approved"
        enum targetType "company | user | request | job | industry | template | session"
        string targetId
        string summary
        datetime createdAt
    }
```

**Also in the schema, without relationships worth drawing:** `VERIFICATION_CODE` (hashed 6-digit codes; one active per user and purpose), `SETUP_TICKET` (an invited recruiter's first login), `SUPERADMIN_GATE` (the hidden gate's failure counter — a single row), `RATE_LIMIT` (login/signup throttling counters), `UPLOAD` (presigned uploads waiting to be claimed), `EMAIL_LOG` (every email sent or logged), `INDUSTRY`, `PLATFORM_SETTING` (the tunable timers), and the four matching lookups `SHARED_HOST`, `SECOND_LEVEL_SUFFIX`, `COMPANY_NAME_STOPWORD`, `FREE_EMAIL_DOMAIN`.

**Never stored (derived when read):** the company name on jobs and users, an application's `latestScore`, the recruiter's name on an evaluation, exam pass/fail and category, an exam result's candidate.

**Invariants — enforced by the database itself** (unique indexes, composite foreign keys and 71 CHECK constraints), on top of the rules in `shared/pipeline.ts`: one live account per email; one live company per website; one admin per company; one application per (job, candidate); an application sits in a stage of **its own job** or in an outcome — never both, never neither; a stage holding applications (or an exam stage holding results) can't be removed; an exam result can only attach to an application and an import batch of the same job; one result per (application, stage, attempt); a resume can only be attached to its own candidate's profile or application; job `closed` ⇄ `closedAt`, `closing` ⇄ `closeRequestedAt`; scores stay in range (resume and match 0–100, evaluation 1–10, exam percentage 0–100); every foreign key is `RESTRICT` — nothing disappears by cascade. Still enforced in code (the API): 2–10 stages per job with `applied` first and `final` last; one step forward/back; `capacityNotifiedAt` set on the first crossing and cleared when confirmed drops below vacancies; only middle stages can be `exam`.

---

## 8. Complete Page Inventory & Routing Hierarchy

The app uses **HashRouter** (`http://localhost:5173/#/jobs`).

### 8.1 Public Routes (No Authentication Required)
| Route Path | View Component | Description & Key Features |
| :--- | :--- | :--- |
| `/` | `LandingPage.tsx` | Marketing landing page: animated intro gate, camera pixel-grid hero, timeline, role stories, signup doors, dot-portrait team, signatures. |
| `/about`, `/contact`, `/help` | `AboutPage.tsx`, `ContactPage.tsx`, `HelpPage.tsx` | Public information pages (what HireLens is, Instagram and GitHub contact, FAQ). |
| `/login` | `LoginForm.tsx` | Login for candidates, recruiters and company admins (on the server since B5; no demo logins); every account state handled; the hidden super-admin gate. |
| `/signup` | `RoleSelector.tsx` | Three cards: candidate · recruiter · company. |
| `/signup/candidate` | `CandidateSignupForm.tsx` | 3-step candidate wizard with live password rules and an AI resume score preview. |
| `/signup/recruiter` | `RecruiterSignupForm.tsx` | 3-step recruiter wizard: matched to a company, email code, approved by that company's admin (§12 #8). |
| `/signup/company` | `CompanySignupForm.tsx` | The CEO/owner registers the company; email code; HireLens approves. |
| `/verify-email` | `VerifyEmailPage.tsx` | 6-digit email code with resend countdown. |
| `/setup-account` | `SetupAccountPage.tsx` | An invited recruiter's first login: code + own password. |
| `/terms`, `/privacy` | `TermsPage.tsx`, `PrivacyPage.tsx` | Terms of Use and Privacy Policy (India, DPDP Act 2023). |
| `/forgot-password` | `ForgotPasswordPage.tsx` | Recovery request form with a toast (no email sent yet). |
| `/dashboard` | `DashboardRouter.tsx` | Post-login entry that routes to the role home. |
| `/jobs` | `PublicJobList.tsx` | Published jobs with location/type filters and "did you mean" search. |
| `/jobs/:id` | `JobDetail.tsx` | Job detail with a sticky Apply bar ("Applications closed" when not published). |
| `*` | `NotFoundPage.tsx` | Animated owl 404. |

### 8.2 Candidate Portal Routes (`/app/*` — Coral `#f97362`)
| Route Path | View Component | Description & Key Features |
| :--- | :--- | :--- |
| `/app` | `CandidateDashboard.tsx` | Tiles (active / in progress / selected) and recent applications. |
| `/app/applications` | `MyApplications.tsx` | All applications; filter by progress bucket; sort. |
| `/app/applications/:id` | `ApplicationDetail.tsx` | Job's real stages as a stepper + timeline; withdraw; rejection reason. No scores. |
| `/app/profile` | `CandidateProfile.tsx` | Profile, skills, resume upload and the AI resume score card. |
| `/app/notifications` | `NotificationsPage.tsx` | Notification feed with the achievement empty state. |

### 8.3 Recruiter Portal Routes (`/recruiter/*` — Purple `#8b5cf6`)
| Route Path | View Component | Description & Key Features |
| :--- | :--- | :--- |
| `/recruiter` | `RecruiterDashboard.tsx` | Tiles and own jobs with capacity meters. |
| `/recruiter/jobs` | `ManageJobs.tsx` | Own jobs by status with Board / Edit / Close / Withdraw close request. |
| `/recruiter/jobs/new` | `JobForm.tsx` | One-page job form with sticky summary rail and pipeline builder; Save as draft / Publish. |
| `/recruiter/jobs/:id/edit` | `JobForm.tsx` | Edit incl. the pipeline (safe stage removal). |
| `/recruiter/jobs/:id/board` | `KanbanBoard.tsx` | The job's own pipeline board with score filter, confirms and the Evaluation panel; exam columns with **Import results** (dialog, not a route). |
| `/recruiter/analytics` | `RecruiterAnalytics.tsx` | Progress buckets + one job's real stages. |
| `/recruiter/notifications` | `NotificationsPage.tsx` | Applicants, withdrawals, capacity, closures, reassignments. |

### 8.4 Company Admin Portal Routes (`/admin/*` — Teal `#2da8b8`, own company only)
| Route Path | View Component | Description & Key Features |
| :--- | :--- | :--- |
| `/admin` | `AdminDashboard.tsx` | Needs your attention (closing / capacity), org tiles, charts, recruiter cards. |
| `/admin/jobs` | `AdminJobs.tsx` | Every job, any status; search and filters. |
| `/admin/jobs/:id` | `AdminJobDetail.tsx` | Read-only pipeline + evaluations + exam results; Finalize close. |
| `/admin/recruiters` | `Recruiters.tsx` | **Team** tab: create / edit / reset password / disable / enable / delete with reassignment. **Access requests** tab: approve / reject recruiters who asked to join. |
| `/admin/recruiters/:id` | `RecruiterDetail.tsx` | One recruiter's profile, status, jobs and actions. |
| `/admin/users` | `UserManagement.tsx` | The company's team and its applicants (read-only); search, role/status filters, disable/enable recruiters; create recruiter. |
| `/admin/analytics` | `OrgAnalytics.tsx` | Company charts and recruiter breakdown table. |
| `/admin/company` | `CompanyProfile.tsx` | Company profile; name/website/LinkedIn via a HireLens-approved change request. |
| `/admin/audit` | `AuditLogPage.tsx` | The company's audit rows. |
| `/admin/notifications` | `NotificationsPage.tsx` | Access requests, close requests, capacity, hires, reassignments. |

### 8.5 Super-admin Portal Routes (`/super/*` — Amber `#d97706`, hidden gate only)
| Route Path | View Component | Description & Key Features |
| :--- | :--- | :--- |
| `/super` | `SuperDashboard.tsx` | Platform counts only (companies by status, people by role, jobs). |
| `/super/requests` | `SuperRequests.tsx` | New companies and company-details changes, with warnings; approve / reject with a reason. |
| `/super/companies` | `SuperCompanies.tsx` | Every company; disable (reason) / enable. |
| `/super/industries` | `SuperIndustries.tsx` | Add, rename, hide industries. |
| `/super/templates` | `SuperTemplates.tsx` | Global pipeline templates. |
| `/super/audit`, `/super/notifications` | `AuditLogPage.tsx`, `NotificationsPage.tsx` | Every audit row; review notices. |

---

## 9. Backend Architecture, Security & REST API Specification

> ✅ **Built (B1–B18).** Every endpoint of the table below runs on the server; the ⏳ marks that remain in it are older than B6 and lag the code — the current route list is [docs/architecture.md](docs/architecture.md) §9.1b–§9.3 and [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md) §16. The endpoints mirror the adapter functions in `client/src/lib/api/*`, whose comments name each future endpoint. **The authoritative plan** — which routes are built in which phase, with their tests — is [docs/phases.md](docs/phases.md) §3; the auth and approval routes are specified in [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md) §16.

### 9.1 The Express Server as Built (`server/`)
```text
server/
├── src/
│   ├── config.ts           # ✅ The ONLY reader of process.env; Zod-checked at start-up
│   ├── app.ts              # ✅ createApp(): helmet → request log → JSON 1 MB → cookies → /api → 404 → error handler
│   ├── local.ts            # ✅ Local entry (bun run dev, port 5000)
│   ├── lib/
│   │   ├── errors.ts       # ✅ HttpError + the one error shape { error: { message, action?, code?, data? } }
│   │   ├── db.ts           # ✅ The one Prisma client (adapter-pg) + pingDb()
│   │   ├── enums.ts        # ✅ Enum mapper: shared spelling ("full-time") ⇄ Prisma identifier (full_time)
│   │   └── ids.ts          # ✅ newId(kind): prefixed random ids for new rows
│   ├── middleware/         # ✅ validate (Zod body/query/params), requestLog, requireAuth (guards + company scope), sameOrigin
│   ├── services/           # ✅ login, setup, gate, accountStatus (B5) — the rules behind the routes
│   ├── routes/             # ✅ index, health, auth, me · ⏳ one router per domain (B6–B14)
│   └── generated/prisma/   # ✅ Prisma client (generated on install; git-ignored)
├── prisma/
│   ├── schema.prisma       # ✅ 29 tables, 22 enums
│   ├── migrations/         # ✅ SQL history (incl. the hand-written CHECK constraints)
│   └── seed/               # ✅ base.ts (every environment), demo.ts (dev + tests), guard.ts (never production)
├── prisma.config.ts        # ✅ Prisma CLI config (migrations use the direct Neon URL)
├── api/index.ts            # ✅ Vercel function entry (wired up at deployment)
├── test/                   # ✅ bun test + Supertest — 804 tests in 38 files
├── .env.example            # ✅ Every server variable (docs/env-setup.md explains each)
├── package.json            # ✅ dev / test / typecheck / db:migrate / db:deploy / db:seed / db:seed:base / db:reset:dev / db:studio
└── tsconfig.json
```

Business rules are not re-written on the server: the routes import them from `shared/` (pipeline rules, close plan, company matching, exam checks, Zod schemas).

### 9.2 REST API Endpoints (✅ = built, everything else ⏳ planned)

```
HEALTH
  GET    /api/health                              ✅ { ok, db, time } — 200 when the database answers, 503 when it doesn't

AUTH & ACCOUNT (public unless noted)
  POST   /api/auth/login                          ✅ Authenticate & set the httpOnly JWT cookie; every account state has its own code; rate-limited
  POST   /api/auth/logout                         ✅ End the session everywhere (tokenVersion bump) and clear the cookie
  GET    /api/auth/me                             ✅ Current session user + company
  POST   /api/auth/signup                         Candidate registration (role set by the API)
  POST   /api/auth/company-signup                 The CEO/owner registers a company (pending → super-admin review)
  POST   /api/auth/recruiter-requests             Recruiter asks to join a matched company (→ company admin review)
  POST   /api/auth/verify-email/send  ·  POST /api/auth/verify-email      6-digit email code
  POST   /api/auth/setup/resend  ·  POST /api/auth/setup                  ✅ Invited recruiter's first login
  POST   /api/auth/superadmin                     ✅ The hidden gate (passphrase checked against a bcrypt hash)
  GET    /api/lookups/signup                      Industries, sizes, designations
  GET    /api/me/account-status                   ✅ Is this session still allowed?

FILES
  POST   /api/uploads/presign  ·  POST /api/uploads/confirm               Presigned upload to Backblaze B2
  GET    /api/files/:key                          Access check → redirect to a short-lived presigned GET

JOBS (public + recruiter)
  GET    /api/jobs                                Published jobs of ACTIVE companies only, with search/filters
  GET    /api/jobs/:id                            Job detail (drafts: owner or the company's admin)
  POST   /api/jobs                                [Recruiter] Create (draft | published) with pipeline + vacancies; the company is the recruiter's own
  PATCH  /api/jobs/:id                            [Recruiter] Edit; body may carry stageMoves { removedStageId: targetStageId }
  PATCH  /api/jobs/:id/close-request              [Recruiter] Request close → "closing"; the company's admin notified
  DELETE /api/jobs/:id/close-request              [Recruiter] Withdraw the request → "published"

APPLICATIONS & KANBAN
  GET    /api/me/applications                     [Candidate] Own applications (scores stripped)
  GET    /api/applications/:id                    [Candidate] Application detail (scores stripped)
  GET    /api/jobs/:jobId/applications            [Owner recruiter / company admin] Kanban source (with match scores)
  POST   /api/applications                        [Candidate] Apply; computes the AI match score once
  PATCH  /api/applications/:id/stage              [Recruiter] Move (rules enforced; capacity notice once per crossing)
  PATCH  /api/applications/:id/withdraw           [Candidate] Withdraw (record kept as Withdrawn)
  (decline an offer)                              [Candidate / Recruiter] Final-stage card → Offer declined; the route is named in phase B11

EXAM RESULTS (RECRUITER OWNER; COMPANY ADMIN READ-ONLY; NEVER CANDIDATES)
  GET    /api/jobs/:jobId/exam-results            Every attempt of this job's exam stages
  GET    /api/jobs/:jobId/exam-imports            Import batches, newest first
  POST   /api/jobs/:jobId/stages/:stageId/exam-imports
                                                  Confirmed rows only; each re-checked (this job, exam stage,
                                                  eligible, once per batch, marks in range); all-or-nothing;
                                                  stores attempt N+1; never moves a card

EVALUATIONS (RECRUITER; COMPANY ADMIN READ-ONLY)
  GET    /api/applications/:id/evaluations        Evaluations, newest first
  POST   /api/evaluations                         Score (1-10) + note, tagged with the current stage

PROFILE, RESUME & AI SCORING
  GET    /api/me/profile   ·   PATCH /api/me/profile
  PUT    /api/me/resume                           Replace resume (by its storage key) + re-run the general score
  POST   /api/me/resume/score                     Re-run the general score on the resume on file
  POST   /api/resumes/score-general               { key } of a PDF already in B2 → { score, feedback } (pdf-parse + Gemini)

COMPANY ADMIN (every route scoped to the admin's own company — another company's id = 404)
  GET    /api/admin/recruiter-requests  ·  POST …/:id/approve  ·  POST …/:id/reject (reason required)
  GET    /api/admin/company  ·  PATCH /api/admin/company  ·  POST /api/admin/company/change-requests
  GET    /api/admin/users                         The team + candidates who applied to the company's jobs
  PATCH  /api/admin/users/:id/status              active | disabled (reassign non-closed jobs first)
  GET    /api/admin/recruiters   ·   GET /api/admin/recruiters/:id
  POST   /api/admin/recruiters                    Create → { user, temporaryPassword }
  PATCH  /api/admin/recruiters/:id                Edit
  POST   /api/admin/recruiters/:id/reset-password New temporary password
  DELETE /api/admin/recruiters/:id?reassignTo=…   Soft delete; every non-closed job (incl. drafts) goes to an ACTIVE recruiter of the same company
  GET    /api/admin/jobs   ·   GET /api/admin/jobs/:id
  PATCH  /api/admin/jobs/:id/close                Finalize: { mode: "keep-all" } | { mode: "select", keepIds[] }

SUPER-ADMIN
  /api/super/overview | requests (approve / reject) | companies (status) | industries

TEMPLATES, AUDIT, NOTIFICATIONS & ANALYTICS
  /api/templates                                  CRUD — global (super-admin) · company (its admin + recruiters)
  GET    /api/audit?q=                            Company rows for an admin, all rows for the super-admin
  GET    /api/notifications                       Own notifications; mark read / unread / all read
  GET    /api/analytics/*                         Recruiter (own jobs) · one job's real stages · company (admin) · platform counts (super-admin)

INTERNAL
  POST   /api/internal/sweep                      Daily cron: expire unverified / unreviewed requests, delete unclaimed uploads
```

### 9.3 AI Scoring Rules (backend)
- `pdf-parse` extracts text; empty text → `422`, not retryable (the upload itself still succeeds).
- Gemini `gemini-3.5-flash-lite` (the name comes from `GEMINI_MODEL`), strict JSON `{ "score": number, "feedback": string[] }`, validated with Zod, score clamped to 0–100, 2–3 feedback bullets.
- HTTP 429 → retry **once** after a short back-off, then a retryable error. Scoring failures never block an upload or an application.
- `GEMINI_API_KEY` only in `server/.env` — never a `VITE_*` variable, never sent to the browser.
- Prisma fields (✅ already in the schema): `Resume.generalScore Int?`, `Resume.generalFeedback String[]`, `Resume.scoredAt DateTime?`, `Application.matchScore Int?`, `Application.matchFeedback String[]`. The database refuses scores outside 0–100 and a score without its `scoredAt`.

### 9.4 Exam Import Rules (backend)
- Mirror `commitExamImport()` (`client/src/lib/api/exams.ts`): owner only; job `published` or `closing`; the stage must be an exam stage of **this** job (by id); every application must belong to this job and pass `checkEligibility()`; one row per application per batch; `0 ≤ obtained ≤ total`, `0 ≤ percentage ≤ 100`.
- PDF text: `pdf-parse`; scanned pages: Gemini vision (`gemini-3.5-flash-lite`, same key) as the OCR; the file reaches the server through Backblaze B2, not the request body. Both produce plain text for the same `parseTextTable → columns → matching` flow; OCR output is always previewed, never trusted blindly.
- Results must persist across refreshes (`ExamResult`, `ExamImport` — ✅ the tables exist; the database itself refuses a result for another job's application, another stage's batch, a duplicate attempt, or marks out of range). Candidate-facing responses never include them.

---

## 10. Step-by-Step Backend Integration & Migration Guide

Connecting the React frontend to the live backend requires no changes to UI components. It happens **domain by domain** — after every phase the app works end to end, with the switched domains on the real API and the rest still on the mock. The full plan, with tests and manual scenarios per phase, is [docs/phases.md](docs/phases.md).

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                      BACKEND MIGRATION WORKFLOW                             │
├─────────────────────────────────────────────────────────────────────────────┤
│ ✅ B1  Server skeleton (Express 5, env check, error shape, health)           │
│ ✅ B2  shared/ — types, Zod schemas and rules used by client and server      │
│ ✅ B3  Database — Prisma schema (29 tables), migration, base + demo seeds    │
│ ✅ B4  Client HTTP layer + MSW fake server for the client tests              │
│ ✅ B5  Login, sessions (httpOnly JWT), RBAC + company scope, setup, gate     │
│ ✅ B6  Backblaze B2 presigned uploads; candidate profile                     │
│ ✅ B7  Real emails (Gmail SMTP), hashed codes, the three signups             │
│ ✅ B8  Approvals, company profile, super-admin, templates, audit, notices    │
│ ✅ B9–B12  Team management · jobs & pipelines · applications · analytics     │
│ ✅ B13 Gemini scoring · B13a Ctrl+K palette · B13b search by meaning         │
│ ✅ B14–B15b Exams + OCR · event emails · mail reliability · AI keys          │
│ ✅ B16 The mock leaves the app (it stays as the tests' fake server)          │
│ ✅ B17–B18 Password reset · hardening   ⏳ B19–B20 Deploy on Vercel · docs   │
└─────────────────────────────────────────────────────────────────────────────┘
```

1. **Database (done):** the Prisma schema was written from `shared/types/*.ts`; see §7.
2. **Rules (done):** `shared/pipeline.ts` and the other shared rules are pure TypeScript; the server imports them and must enforce the move rules, capacity notice and close plan (the UI only explains them).
3. **Validation (done):** the Zod schemas live in `shared/validation/*.ts`; Express validates request bodies with the same ones.
4. **Adapters:** in each domain phase, replace that domain's bodies in `client/src/lib/api/*.ts` with `fetch()` calls to `import.meta.env.VITE_API_BASE_URL` (`/api`); the mock code moves to the client tests' fake server in B16.
5. **Uploads (✅ B6):** `upload.ts` PUTs to the Backblaze B2 presigned URL with XHR progress; the server checks and compresses the file; `/api/files` serves it after an access check.
6. **Email:** Gmail SMTP beside the notification inserts (Resend once a domain is verified); later, email the closing stats to the company's admin.
6a. **Exam results:** the `ExamResult` / `ExamImport` tables exist; add the endpoints in §9.2 and replace `client/src/lib/exam/mockOcr.ts` with real PDF text extraction + OCR (§9.4).
7. **Auth cleanup (done in B5):** the 1-click demo logins and the demo role switcher were removed when login moved to the server.

---

## 11. Installation, Environment Setup, Testing & Developer Guidelines

### 11.1 Prerequisites
- **bun** v1.x — the only package manager (no npm, no `package-lock.json`)
- **Node.js** 20.19+ (22 LTS recommended; production runs the server on Node)
- **Git**

### 11.2 Environment Configuration
Copy the examples to `.env` in `client/` and `server/`. **Every variable, where its value comes from and which ones are secret: [docs/env-setup.md](docs/env-setup.md).** The essentials:

**Client (`client/.env`)** — from `client/.env.example` (public values only — they ship in the browser bundle):
```env
VITE_API_BASE_URL=/api
VITE_SUPPORT_EMAIL=support@hirelens.app
```

**Server (`server/.env`)** — from `server/.env.example`:
```env
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
JWT_SECRET=at_least_32_random_characters
JWT_EXPIRES_IN=1d
DATABASE_URL=postgresql://…-pooler…/neondb?sslmode=require    # Neon DEV branch, pooled (the app)
DIRECT_URL=postgresql://…/neondb?sslmode=require             # Neon DEV branch, direct (migrations)
DEMO_PASSWORD=one_password_for_every_demo_account             # dev + tests only
# Used from later phases (already in .env.example): S3_* (Backblaze B2), EMAIL_*, SMTP_*,
# GEMINI_API_KEY / GEMINI_MODEL, TURNSTILE_SECRET_KEY, SUPERADMIN_EMAIL / SUPERADMIN_NAME
```
Secrets live only in `server/.env` — never in a `VITE_*` variable.

### 11.3 Installation & Local Execution

```bash
# Shared rules (once) — client and server both import shared/
cd shared
bun install

# Frontend
cd ../client
bun install
bun run dev          # http://localhost:5173  (HashRouter: /#/jobs)

# Backend (needed to log in — auth runs on the server since B5)
cd ../server
bun install          # also generates the Prisma client
bun run db:deploy    # apply the migrations to the Neon dev branch
bun run db:seed      # base + demo data
bun run dev          # http://localhost:5000/api/health
```

Log in on `/login` by typing a demo email (e.g. `amit@hirelens.com`, `neha@hirelens.com`, `priya@example.com`) and the `DEMO_PASSWORD` from `server/.env` — there are no demo buttons. Login, the session, an invited recruiter's setup and the hidden gate use the database; every other page's data is still in memory and resets on reload.

### 11.4 Testing & Checks
```bash
cd client
bun run test         # Vitest + React Testing Library (473 tests)
bun run typecheck    # tsc -b
bun run build        # tsc -b && vite build
bun run lint         # also lints shared/

cd ../server
bun test             # 804 tests, ~45 min from Singapore — they WIPE and re-seed the Neon TEST branch (never dev)
bun run typecheck
```
- **Server tests (`server/test/`):** every one of the 29 tables has normal and edge scenarios (`db.tables.accounts|hiring|platform.test.ts` — valid life cycles, boundary values, unicode and very long text, simultaneous requests, transactions that must leave nothing behind); plus the seeds and their production guards, migrating an empty database from zero, the enum mapper, ids, the error shape and the health route.
- **Client module tests** (paths under `client/src/`): pipeline rules, scoring, company matching, the adapters (applications, jobs, users, exams, auth, platform), the pipeline builder, job form, Kanban board, admin flows, candidate views, login and role access.
- **Exam import tests:** `lib/exam/exam.test.ts` (column mapping, normalization, scoring/categorisation, matching, eligibility, preview, simulated OCR), `lib/exam/extract.test.ts` (real .xlsx/.xls/.csv bytes, broken files, PDF routing), `lib/api/exams.test.ts` (job/stage isolation, attempts, eligibility, ownership, closed jobs, no auto-move, edit guard), `features/exam/examUi.test.tsx` (no controls without exams, one Import per exam stage, preview → resolve → confirm → card result → survives re-render, mapping errors, builder toggle and lock).
- **Exam test files:** `Resources/Testing Docs/OCR test/` (next to `PROJECT/`, outside the repo — Module 12 §6) — each file's expected preview is listed in its README.
- **Whole system:** `src/test/system.test.ts` runs one hiring lifecycle across every role (company registered and approved → recruiter signs up and is approved → two jobs with different pipelines → applications with match scores → capacity notice without auto-close → pipeline edit → close request → admin finalize over capacity → candidate outcome → analytics); `src/test/pages.smoke.test.tsx` renders every page for its role.

### 11.5 Simulating Error States in the Frontend Phase
```javascript
// Set 50% simulated failure rate across all API adapter calls
__hirelensFailureRate(0.5);

// Reset failure rate back to 0% (normal operation)
__hirelensFailureRate(0);
```

### 11.6 Developer Guidelines
- Pages call hooks; hooks call `client/src/lib/api/*`; never import mock data (`shared/demo/*`) into a page.
- Rules used by client and server live in `shared/` (`@shared/…`) — never copied. Hiring rules live in `shared/pipeline.ts`; never hard-code a stage list.
- Never show evaluation scores, notes or AI match scores to candidates; the AI only informs, never decides.
- Jobs never close automatically; closing is recruiter request → admin finalize.
- Exam import: keep extraction, mapping, normalization, matching, scoring and the adapter commit separate (`shared/exam/*`, `client/src/lib/exam/{extract,mockOcr}.ts`); add new export column names to `EXAM_FIELDS`; never map silently, never auto-assign an ambiguous row, never move a card on import, never show results to candidates.
- Server: every enum value crosses `server/src/lib/enums.ts`; ids come from `newId()`; validate whole numbers with Zod `.int()` before Prisma (it silently cuts fractions); a new table or constraint gets its tests in `server/test/db.tables.*.test.ts`.
- Keep `bun run test`, `bun run typecheck` and `bun run build` passing in `client/`, and `bun test` + `bun run typecheck` in `server/`.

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
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | Change Password built in B17 (the others are not built) | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup emails are real since B7 (Gmail SMTP, branded HTML); approval emails follow with B8; event emails in B15 | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. Since B14 results are stored on the server and a PDF is really read (its own text, OCR for a scan) | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |

---

## 13. Conclusion & Architectural Summary

HireLens unites a glassmorphic interface with strict role isolation, per-job hiring pipelines (with configurable exam stages and a previewed, human-confirmed exam result import), human-controlled job closing and AI-assisted (never AI-decided) screening. The frontend is complete on mock data and tested module by module and end to end; the adapter boundary lets the Express/PostgreSQL/Gemini backend slot in domain by domain without rewriting a single page — its server skeleton and database are built and tested, and the API routes follow. Every page follows the 4-state UX rule.

---
*Documentation compiled for the HireLens Project (2026) — updated 2026-10-02.*
