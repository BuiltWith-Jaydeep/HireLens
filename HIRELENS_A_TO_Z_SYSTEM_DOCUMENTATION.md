# HireLens 👁️🔍 — Complete End-to-End System Master Documentation (A to Z)

> **Document Type:** Master System Architectural & Functional Specification
> **Platform Name:** HireLens (Recruitment SaaS)
> **Version:** 1.2.0 (Frontend implementation on mock data; backend planned)
> **Last updated:** 2026-09-28 — exam stages + exam result import (Excel/CSV, column mapping, matching, categories, attempts; simulated PDF text/OCR). Earlier (2026-09-27): per-job pipelines, vacancies & manual two-step closing, admin recruiter management, AI resume scoring, tests, bun
> **Audience:** Developers, Architects, Project Evaluators, System Administrators, and Product Managers
> **Status labels used in this document:** ✅ **Built** (frontend, in-memory mock data) · ⏳ **Planned** (backend phase, not built yet)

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

The frontend is fully built for all four roles of a **multi-company platform** (candidate · recruiter · company admin · HireLens super-admin — see [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md)) and runs on an **in-memory mock data layer** (it resets on reload). The backend (Express, Prisma/PostgreSQL, auth, file storage, email, Gemini) is planned and slots in behind the API adapter without page changes.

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
        MockDB[("In-Memory Store\n(mockData.ts / store.ts)")]
        RealAPI["Express Backend API\n(TypeScript / Node.js)"]
        Adapter -.->|Frontend Phase| MockDB
        Adapter ===>|Production Phase| RealAPI
    end

    subgraph BackendInfra ["Backend & Infrastructure (Planned / Scaffolded)"]
        direction TB
        AuthSec["Security & Middlewares\n(Helmet / CORS / Rate-Limit / JWT)"]
        PrismaORM["Prisma ORM Client"]
        PostgresDB[("PostgreSQL Database\n(Neon Cloud)")]
        R2Storage[("Cloudflare R2\n(Resume Storage)")]
        EmailSvc["Resend API\n(Transactional Email)"]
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
| **Language** | TypeScript | 6.x | Compile-time type safety; the types are the draft of the Prisma schema. |
| **Styling & Theme** | Tailwind CSS v4 | `@import "tailwindcss"` | Utility-first styling combined with the glassmorphism tokens in `glass.css`. |
| **Animation** | Framer Motion | 12.x | Landing-page 3D deck, transitions and vector animations. |
| **Server State Cache** | TanStack Query | v5 | Caching, background refetching, optimistic updates with rollback (Kanban moves). |
| **Client UI State** | Zustand | 5.x | Mock session + toasts; `sessionStorage` persistence for the signup wizards and the demo session. |
| **Forms & Schemas** | React Hook Form + Zod | Latest | Uncontrolled inputs with runtime schema validation. |
| **Routing** | React Router | 7.x (HashRouter) | Role layouts and `RoleRoute` guards. |
| **Drag & Drop** | `@dnd-kit/core` | 6.x | Accessible drag and drop for the Kanban board. |
| **Data Visualization** | Recharts | 3.x | Analytics charts. |
| **Spreadsheet parsing** | SheetJS (`xlsx`) | 0.20.x (official CDN tarball) | Reads exam exports (.xlsx, .xls, .csv) in the browser; lazy-loaded only when importing exam results. |
| **Icons** | Lucide React + inline set | Latest | Vector icons. |
| **Testing** | Vitest + React Testing Library | Vitest 5.x, jsdom | Module tests + a whole-system test (`bun run test`). |

### 2.3 Backend Technology Stack (`server/`) — ⏳ Planned (scaffold only)
| Category | Technology | Package | Architectural Justification |
| :--- | :--- | :--- | :--- |
| **Runtime & Server** | Node.js + Express | `express` v5.x | REST API on TypeScript via `tsx`. |
| **Data Layer & ORM** | Prisma + PostgreSQL | `@prisma/client` | Typed queries, migrations, relational integrity (Neon cloud DB). |
| **Authentication** | JWT + `bcryptjs` | `jsonwebtoken`, `bcryptjs` | Password hashing and httpOnly cookie sessions. |
| **Security Shield** | Helmet & Rate-Limit | `helmet`, `express-rate-limit` | HTTP security headers and login throttling. |
| **CORS & Cookies** | `cors`, `cookie-parser` | Latest | Strict origin binding (`CLIENT_URL`) and cookie parsing. |
| **Object Storage** | Cloudflare R2 | S3-compatible API | Presigned direct-to-storage resume uploads. |
| **Email Service** | Resend API | SDK / REST | Transactional emails for hiring events. |
| **AI Resume Scoring** | Google Gemini | `gemini-2.0-flash-lite` | Strict-JSON resume scores; key (`GEMINI_API_KEY`) kept server-side only. |

The `server/` folder currently contains only `package.json`, `tsconfig.json` and `.env.example`.

### 2.4 The Mock-API Adapter Boundary Pattern
A foundational architectural strength of HireLens is the **Adapter Boundary Pattern** (`client/src/lib/api/*`). Rather than coupling React components directly to raw `fetch` calls or static mock files:
1. Every business domain exposes dedicated asynchronous adapter functions (e.g., `getJobs()`, `applyToJob()`, `updateApplicationStage()`, `addEvaluation()`).
2. UI components and TanStack Query hooks invoke *only* these adapter contracts.
3. During the current frontend phase, adapter functions interact with an in-memory reactive data store (`store.ts`) and simulate real network latency (`client.ts`).
4. **The rules live beside the adapters:** `lib/pipeline.ts` holds the pure hiring rules (move rules, capacity, close plan). The adapters enforce them exactly as the backend will; the UI uses the same functions only to explain a move before trying it.
5. **Zero Frontend Rewrite:** Connecting the live backend requires altering only the inner function bodies within `lib/api/*` to call `fetch(`${VITE_API_BASE_URL}/...`)`. Not a single UI component or custom hook requires modification.

---

## 3. User Roles & Access Control Matrix (RBAC)

HireLens implements a 3-role access model behind a single authentication gate.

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
| **View Applicant Pipeline** | ❌ | ❌ | ✅ (own jobs, editable) | ✅ (all jobs, read-only) |
| **Move Applications Between Stages** | ❌ | ❌ | ✅ | ❌ |
| **Submit Scores (1–10) & Notes** | ❌ | ❌ | ✅ | ❌ |
| **Import Exam Results (preview + confirm)** | ❌ | ❌ | ✅ (own jobs, published/closing) | ❌ |
| **View Exam Results** | ❌ | 🚫 **Never** | ✅ | ✅ (read-only) |
| **View Scores, Notes & AI Match Score** | ❌ | 🚫 **Never** | ✅ | ✅ |
| **Role-Scoped Analytics** | ❌ | ❌ | ✅ (own jobs) | ✅ (whole org) |
| **Create / Edit / Reset / Disable / Delete Recruiters** | ❌ | ❌ | ❌ | ✅ (exclusive) |
| **Enable / Disable Users** | ❌ | ❌ | ❌ | ✅ (not admins) |

### 3.2 The Critical Recruiter-Creation Security Rule
Letting users pick a privileged role at open registration is a privilege-escalation bug. HireLens' design:
- **Updated 2026-09-30 — multi-company:** the rules below are superseded by [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md): one admin per company (registered by its CEO, approved by a HireLens super-admin); recruiters join their company by a matched, email-verified signup approved by that admin, or are created by the admin; every account verifies its email; admins are scoped to their company.
- **Candidates self-register** via the public wizard (`/signup/candidate`).
- **Recruiters are created by Administrators** in the Admin console (`/admin/recruiters` or `/admin/users`), with a temporary password shown once.
- **Admin accounts are never self-service**; they are provisioned at setup.
- Known deviation: the pre-existing public `/signup/recruiter` wizard still exists; it is kept until the backend auth cleanup (§12 #8).
- `RoleRoute.tsx` redirects wrong-role navigation (UX only). ⏳ Real enforcement is backend RBAC middleware on every protected endpoint.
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
- Presents prospective users with an interactive, glassmorphic dual-card choice interface:
  - **Candidate Card:** Job seeker route targeting `/signup/candidate`.
  - **Recruiter Card:** Hiring entity route targeting `/signup/recruiter`.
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
- **Step 1: Recruiter Identity:** Full Name, Work Email, Contact Number, and Password validation.
- **Step 2: Company Setup:** Company Logo uploader with instant thumbnail preview, Company Name, Industry category, HQ Location, Designation, and Company Size selector (`1-20`, `21-50`, `51-200`, `201-1000`, `1000+`).
- **Step 3: Company Bio & Submission:** Website URL, LinkedIn profile, rich company description, and Terms verification.

#### 4. Unified Login Gate (`LoginForm.tsx`)
- Serves as the single authentication portal for Candidates, Recruiters, and Admins.
- Implements real-time email schema validation, password masking toggle (Show/Hide), disabled-until-valid submit states, and humanized inline error handling.
- **Disabled or deleted accounts are refused** after the credentials match ("This account has been disabled… contact your HireLens admin").
- **1-click demo logins** (Candidate Priya · Recruiter Amit · Admin Neha) are **kept on purpose** until real auth exists; seeded emails log in with any password of 6+ characters (e.g. `amit@hirelens.com` / `Password1!`).
- ⏳ Mock limits until the backend: recruiters created in the admin UI can't log in yet, and passwords (incl. temporary ones) aren't really checked.

#### 5. Password Recovery Engine (`ForgotPasswordPage.tsx`)
- Zod-validated email submission form; shows a self-dismissing 5-second toast on submit.
- ⏳ No email is actually sent and there is no reset screen yet (backend phase).

#### 6. Form & Session State Persistence (`authStore.ts` & `sessionStore.ts`)
- Both use Zustand with browser `sessionStorage`.
- `authStore` caches multi-step wizard progress so a refresh keeps the inputs; `sessionStore` holds the mock signed-in user (a demo identity — no secrets).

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
- `stageId` points into **the application's own job pipeline**, or to the system outcomes `rejected` / `withdrawn`. Screens derive a `StageInfo` (name, kind, position) from it.
- Each application keeps a timeline of `StageEvent`s (stage name snapshot, date, label) and, when rejected, a `rejectionReason`.

#### 2. Pipeline Templates & the Pipeline Builder ✅ (`lib/pipeline.ts`, `PipelineBuilder.tsx`)
| Template | Stages |
| :--- | :--- |
| **Standard** | Applied → Screening → Interview → Offer → Hired |
| **Quick exam** | Applied → *Exam* → Selected |
| **Technical** | Applied → Technical Interview → Coding Round → HR Interview → Selected |
| **Full corporate** | Applied → Resume Screening → Technical Interview → Manager Interview → Offer → Hired |
| **Two exams** | Applied → *Exam 1* → Interview 1 → *Exam 2* → Interview 2 → Selected |

*Italic* = created as an **exam stage** (Module 12).

- Or a custom pipeline: 2–10 stages, names up to 40 characters. Any middle stage can be made an exam stage.
- **Applied** is always first and locked. The **final (hiring) stage** is always last — it can be renamed, not moved or removed. Middle stages can be added, removed, renamed and reordered **at any time**, even after candidates applied.
- Stage ids are stable: renaming or reordering never touches an application.
- Removing a stage that still holds candidates opens *Move candidates before removing*: the recruiter picks an open destination stage; those candidates move, get a timeline event and are notified.

#### 3. Move Rules ✅ (enforced by the adapter, explained by the UI)
- One step **forward or back** in the job's own order, or **Reject** from any open stage.
- Cards in the final stage, **Rejected** or **Withdrawn** cannot move. **Withdrawn** is set only by the candidate.
- Moving into the final stage or Rejected requires confirmation. A move that puts the job **over capacity** adds a warning to the confirm — it is allowed (Module 10).
- A *closing* job's board stays workable; a *closed* job's board is read-only.

#### 4. The Kanban Board ✅ (`KanbanBoard.tsx`, `PipelineBoard.tsx`)
- Built on `@dnd-kit/core`; columns = the job's pipeline + the Rejected and Withdrawn system columns, colored by the stage's role (Applied grey, final green, Rejected red, Withdrawn muted, middle stages blue/purple/amber by position).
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
- Displays candidate details, the resume (🟡 the Download button is a placeholder until R2 exists), the **AI match** section and the allowed **stage actions**.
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

- **Now:** `lib/scoring.ts` is a deterministic heuristic (same input → same score). Files under 3 KB are treated as unreadable, like a scanned PDF.
- **Score bands** used by the board filter and colors: 80–100 (green) · 60–79 (amber) · below 60 (red) · not scored.
- The score **informs** the recruiter; it never moves, rejects or hides a candidate by itself.
- ⏳ **Backend:** `POST /api/resumes/score-general` (multipart PDF) → `pdf-parse` → empty text returns `422` "We couldn't read any text in this PDF." (not retryable; the upload still succeeds) → Gemini `gemini-2.0-flash-lite` with a strict-JSON prompt `{ "score": number, "feedback": string[] }`, validated with Zod and clamped → on HTTP 429 **retry once**, then a retryable "try again" error. The match score is computed inside `POST /api/applications`. `GEMINI_API_KEY` lives only in `server/.env`.

---

### Module 5: Event-Driven Notification Engine

```mermaid
sequenceDiagram
    autonumber
    actor Recruiter
    participant Kanban as Kanban Board
    participant Engine as Stage Change (adapter)
    participant InApp as In-App Notification Store
    participant Resend as Resend Email (planned)
    actor Candidate
    actor Admins

    Recruiter->>Kanban: Moves Priya from "Applied" to "Screening"
    Kanban->>Engine: updateApplicationStage(appId, stageId)
    Engine->>InApp: notify(candidate, "stage-change")
    Engine-->>Resend: (planned) email the candidate
    InApp-->>Candidate: Unread badge + list item
    Engine->>InApp: final stage reached? notify(all admins, "candidate-hired")
    Engine->>InApp: confirmed reached vacancies (first time)? notify(owner + admins, "capacity-reached")
```

#### 1. Event Trigger & Fanout ✅ in-app · ⏳ email
- Every hiring event creates in-app notification rows (`userId`, `kind`, message, unread, deep link, `jobId`).
- ⏳ In the backend phase the same handlers also call **Resend** (one event, two side effects). Emailing the closing stats to admins is future work.

#### 2. Notification Kinds ✅
| Kind | Sent to | When |
| :--- | :--- | :--- |
| `stage-change` | Candidate | Moved to another stage (incl. because a stage was removed) |
| `new-applicant` | Job owner | A candidate applied |
| `application-withdrawn` | Job owner | A candidate withdrew |
| `capacity-reached` | Owner + all admins | Confirmed reached vacancies — once per crossing; the job stays open |
| `close-requested` / `close-cancelled` | All admins | The owner requested / withdrew a close |
| `job-closed` | Affected candidates + owner | An admin finalized the close (with the reason) |
| `candidate-hired` | All admins | A candidate reached a job's final stage |
| `job-reassigned` | Receiving recruiter | A deleted recruiter's active jobs were moved to them |
| `account` | The user | Account events |

#### 3. Notification Bell & Page ✅ (`NotificationBell.tsx`, `NotificationsPage.tsx`)
- Bell with unread badge in every role's shell; dropdown of recent alerts; **Mark all as read** (optimistic).
- The page lists every alert with its kind label and deep link; each role has its own route (`/app`, `/recruiter`, `/admin` + `/notifications`).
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
- Org-wide tiles and progress-bucket charts across all recruiters and jobs, plus an application trend.
- **Recruiter breakdown table:** jobs posted, applications and hires per recruiter.

#### 3. Strict Query-Level Scoping
- Recruiter analytics are computed only from jobs where `postedByRecruiterId` = the recruiter; a per-job view of someone else's job is refused.
- Admins get unfiltered org aggregates.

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
  │                  Cloudflare R2 Object Storage Bucket                  │
  │                  (Secure Storage Key: resumes/app-123.pdf)            │
  └───────────────────────────────────────────────────────────────────────┘
```

#### 1. Upload Validation ✅ (`upload.ts`)
- **Type:** PDF only (`application/pdf`, `.pdf`).
- **Size:** at most **5 MB**.
- **Instant feedback:** an inline error ("please upload a PDF under 5 MB") before any transfer starts.

#### 2. Progress-Tracked Uploads ✅ (`ApplyModal.tsx`, `CandidateProfile.tsx`)
- A simulated progress bar today; ⏳ real XHR progress events against R2 later (same callback signature).
- A profile upload/replace is followed by the AI general score (Module 4).

#### 3. Direct-to-Storage Presigned Cloudflare R2 Architecture ⏳ Planned
1. The client requests a presigned upload URL from Express.
2. The browser `PUT`s the file directly to Cloudflare R2.
3. Only the metadata (`key`, `fileName`, `sizeBytes`) is saved in the database. Resume download will use a presigned GET.

---

### Module 8: Interactive Landing Experience & Cyber Physics Engine

#### 1. Cinematic Video Intro Gate (`IntroGate.tsx`)
- Full-screen cinematic video overlay rendered on first visit to `/`.
- Uses `sessionStorage` (`hirelens_intro_seen`) to prevent repetitive playback on page refresh.
- Includes interactive sound controls (Mute/Unmute toggle) and an instant "Skip Intro" option with smooth fade transitions.

#### 2. Cyber Matrix Particle Canvas Physics (`HeroCanvas.tsx`)
Behind the hero typography runs an interactive HTML5 `<canvas>` rendering a mathematical network of dynamic nodes:
- **Matrix Grid System:** Spawns static grid intersections spaced at 50px intervals alongside 150 floating "drifter" nodes.
- **Inverse-Distance Mouse Repulsion Physics:** Mouse coordinates exert a dynamic repulsion force against nearby canvas nodes:
  $$\vec{f}_{\text{repel}} = \frac{k}{|\vec{d}|} \cdot \hat{d}$$
  Nodes smoothly scatter away from the cursor trajectory and gently oscillate back to their anchored origins upon cursor departure.
- **Proximity Dynamic Line Opacity:** Inter-node connection lines fade in and out based on mathematical distance thresholds ($d < 90\text{px}$):
  $$\text{Opacity} = 1.0 - \left(\frac{\text{Distance}}{90}\right)$$
- **Digital Telemetry Badges:** Nodes display floating data packets (e.g., `PKT_42`, `SYS_OK`, `0.8412`) to simulate live hiring stream telemetry.

#### 3. 3D Swipeable Features Stack (`FeaturesSection.tsx` & `FeatureCard.tsx`)
- Displays six core value proposition cards within a 3D perspective deck (`perspective: 1200px`, `transformStyle: preserve-3d`).
- **Deck Mode:** Users swipe or drag the topmost card left/right with Framer Motion physics to discard and reveal subsequent features.
- **Grid Mode:** Once all cards are swiped, the deck automatically reorganizes into a responsive 3-column grid.
- **Video Previews:** Each card features an embedded, looped video demonstration (`/videos/feture-card/*.mp4`).

#### 4. 3D Particle Face Mesh Scanner (`TeamSection.tsx`)
- Renders a 3D polygonal human face mesh on a 2D canvas using custom raw trigonometric projection without external Three.js dependencies:
  $$x' = x_3 \cos(\theta) - z_3 \sin(\theta), \quad z' = x_3 \sin(\theta) + z_3 \cos(\theta)$$
  $$\text{projX} = \text{centerX} + \frac{x' \cdot \text{focus}}{z' + \text{cameraOffset}}, \quad \text{projY} = \text{centerY} + \frac{y_3 \cdot \text{focus}}{z' + \text{cameraOffset}}$$
- The green neon wireframe rotates dynamically and morphs facial contours when switching between core team members (**Jaydeep Prajapati**, **Harshil Lalluvadiya**, **Het Pagi**).
- **Text Decryption Effect (`ScrambleText`):** Team bios cycle through randomized cryptographic glyphs before resolving into readable text.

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
- Admin View: `.role-admin` → `--role: #2da8b8` (Teal)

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
- When confirmed reaches vacancies, the owner and **all admins** get **one** `capacity-reached` notification. `capacityNotifiedAt` prevents repeats and is cleared when the count drops below vacancies, so a new crossing notifies again.
- **The job never closes automatically**, and moves are never blocked — going over capacity only adds a warning to the move confirm.

#### 3. Step 1 — the Recruiter Requests the Close ✅
- **Close** (with a confirm explaining both steps) sets the status to **closing**: the job disappears from the public board, new applications are refused, and the board stays workable. All admins are notified.
- The recruiter can **Withdraw close request** → back to published (admins notified).

#### 4. Step 2 — the Admin Finalizes ✅ (`FinalizeCloseModal.tsx`)
- Every applicant still in an **open stage** is rejected with *"This position has been closed."* and notified.
- If **confirmed > vacancies**, a choice is **mandatory**: **Keep all**, or **Pick exactly `vacancies`** candidates to keep (list with score filter and sort; confirm stays disabled until exactly that many are ticked). Unpicked confirmed candidates are rejected with *"The position has been filled."* and notified.
- The owner is notified; the job becomes **closed** and its board read-only.
- ⏳ Future: email the closing stats to the admins (to be decided).

---

### Module 11: Admin Console & Recruiter Management

#### 1. Admin Dashboard ✅
- **Needs your attention:** jobs *closing — awaiting your close* and jobs at/over capacity, each linking to the job.
- Org tiles, a progress-bucket chart and per-recruiter cards.

#### 2. Jobs & Job Detail ✅ (`/admin/jobs`, `/admin/jobs/:id`)
- Every job in the org, any status, with owner, applicants and capacity; search plus status and owner filters.
- Job detail: summary, capacity, the **read-only pipeline board** (same columns and score filter as the recruiter's; no moves), read-only evaluations, and **Finalize close** (Module 10).

#### 3. Recruiter Management ✅ (`/admin/recruiters`, `/admin/recruiters/:id`, also `/admin/users`)
| Action | Behaviour |
| :--- | :--- |
| **Create** | Name, email, company, designation, phone → status *invited* + a **temporary password shown once** (copy button) |
| **Edit** | Update the same fields (duplicate emails refused) |
| **Reset password** | New temporary password, shown once |
| **Disable / Enable** | A disabled recruiter can't log in; their published jobs stay live |
| **Delete** | Soft delete. If they own **published or closing** jobs, the admin must pick an **active** recruiter to receive them (that recruiter is notified). Drafts and closed jobs stay under the deleted recruiter as history |

#### 4. User Management ✅ (`/admin/users`)
- Everyone (candidates, recruiters, admins) with search and role/status filters; disable/enable (admins can't be disabled here); a Create recruiter button. No admin creation anywhere in the UI.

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

#### 2. Import pipeline ✅ (`lib/exam/*` — separate concerns)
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
- ⏳ Backend phase: `ExamResult` / `ExamImport` rows — **imported results must survive a page refresh.**

#### 6. Test files ✅
`Resources/Testing Docs/OCR test/` — 40 generated exports (normal files, header variants, title rows and footers, multi-sheet, percentage-only, "45/50" marks, first/last names, ambiguous names, unmatched and ineligible people, wrong-job IDs, roll numbers, absent rows, invalid values, duplicates, ID/email conflicts, missing/ambiguous columns, a second exam stage and a re-attempt, a wrong exam name, 120 rows, text-layer/scanned/blank/fake/encrypted PDFs, fake/damaged/renamed/empty workbooks, an image) with a README giving the expected preview for each, plus the generator script.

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
    API->>Store: confirmed = vacancies → notify(owner + admins "capacity-reached") once

    Note over Recruiter, Admin: 4. Two-step close
    Recruiter->>Frontend: Close → confirm
    Frontend->>API: requestJobClose(jobId) → status "closing", admins notified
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
1. The admin opens `/admin/recruiters` → **Create recruiter** (name, email, company, designation, phone).
2. `createRecruiter()` creates a user with `role: "recruiter"`, `status: "invited"` and returns a **temporary password**, shown once.
3. Later the admin can edit, reset the password, disable/enable, or delete — reassigning any published/closing jobs to an active recruiter, who is notified.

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
│ • Rules enforced in adapters         │ • Mock signed-in user (demo session) │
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

The TypeScript types in `client/src/types/*` are the draft of this schema (⏳ Prisma in the backend phase).

```mermaid
erDiagram
    USER ||--o| CANDIDATE_PROFILE : "extends (if candidate)"
    USER ||--o{ JOB : "posts (if recruiter)"
    USER ||--o{ APPLICATION : "submits (if candidate)"
    USER ||--o{ EVALUATION : "authors (if recruiter)"
    USER ||--o{ NOTIFICATION : "receives"

    JOB ||--|{ PIPELINE_STAGE : "owns (ordered)"
    JOB ||--o{ APPLICATION : "receives"
    PIPELINE_STAGE ||--o{ APPLICATION : "holds (or system stage)"
    APPLICATION ||--o{ EVALUATION : "contains"
    APPLICATION ||--o{ STAGE_EVENT : "logs timeline"
    PIPELINE_STAGE ||--o{ EXAM_IMPORT : "receives (exam stages)"
    EXAM_IMPORT ||--|{ EXAM_RESULT : "creates"
    APPLICATION ||--o{ EXAM_RESULT : "has attempts"

    USER {
        string id PK
        string name
        string email UK
        string passwordHash
        enum role "candidate | recruiter | admin"
        enum status "active | invited | disabled"
        string phone
        string company
        string designation
        datetime deletedAt "soft delete"
        string avatarUrl
        datetime createdAt
    }

    CANDIDATE_PROFILE {
        string userId PK, FK
        string headline
        string location
        string phone
        string[] skills
        string linkedIn
        string portfolio
        json resume "key, fileName, sizeBytes, uploadedAt, generalScore, generalFeedback, scoredAt"
    }

    JOB {
        string id PK
        string title
        string description
        string[] responsibilities
        string[] requirements
        string company
        string location
        enum type "full-time | part-time | internship | contract"
        int salaryMin "nullable"
        int salaryMax "nullable"
        int vacancies
        enum status "draft | published | closing | closed"
        string postedByRecruiterId FK
        datetime createdAt
        datetime closeRequestedAt
        datetime closedAt
        datetime capacityNotifiedAt
    }

    PIPELINE_STAGE {
        string id PK "stable; 'applied' first, 'final' last"
        string jobId FK
        string name "max 40"
        int order
        enum type "normal | exam (middle stages only)"
        json exam "ExamConfig: examName, maxMarks, passPercent, eligibility, categories[]"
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
        string importedBy FK
        datetime createdAt
    }

    EXAM_RESULT {
        string id PK
        string jobId FK
        string stageId FK
        string applicationId FK
        string candidateId FK
        string importId FK
        int attempt "1..n per (application, stage)"
        boolean absent
        float obtained
        float total
        float percentage
        enum fileResult "pass | fail | null"
        string fileCategory
        int correct
        int incorrect
        string rank
        string externalId "roll no. as in the file"
        string attemptLabel
        enum source "excel | csv | pdf-text | ocr"
        int sourceRow
        datetime createdAt
    }

    APPLICATION {
        string id PK
        string jobId FK
        string candidateId FK
        string stageId "job stage id, or 'rejected' | 'withdrawn'"
        json resumeFile
        string coverNote
        float latestScore
        int matchScore "0-100, recruiter/admin only"
        string[] matchFeedback
        string rejectionReason
        datetime createdAt
        datetime updatedAt
    }

    STAGE_EVENT {
        string id PK
        string applicationId FK
        string stageId
        string stageName "snapshot"
        enum kind "applied | active | final | rejected | withdrawn"
        string label
        datetime at
    }

    EVALUATION {
        string id PK
        string applicationId FK
        string recruiterId FK
        int score "1 - 10"
        string note "max 500 chars"
        string stageId
        string stageName
        datetime createdAt
    }

    NOTIFICATION {
        string id PK
        string userId FK
        enum kind "stage-change | new-applicant | application-withdrawn | job-closed | capacity-reached | close-requested | close-cancelled | candidate-hired | job-reassigned | account"
        string message
        boolean read
        string href
        string jobId
        datetime createdAt
    }
```

**Invariants:** 2–10 stages per job; the first is `applied`, the last is `final` (renamable); stage ids never change on rename/reorder; a stage holding applications can be removed only with a destination; one application per (job, candidate); `capacityNotifiedAt` is set on the first crossing and cleared when confirmed drops below vacancies. Exam: only middle stages can be `exam`; results are keyed by (jobId, stageId, applicationId) and unique per `attempt`; an exam stage with results can't be removed or made `normal`; pass/fail and category are derived from the stage's current config, not stored.

---

## 8. Complete Page Inventory & Routing Hierarchy

The app uses **HashRouter** (`http://localhost:5173/#/jobs`).

### 8.1 Public Routes (No Authentication Required)
| Route Path | View Component | Description & Key Features |
| :--- | :--- | :--- |
| `/` | `LandingPage.tsx` | Marketing landing page: video intro gate, particle canvas, 3D feature deck, face-mesh team scan. |
| `/login` | `LoginForm.tsx` | Login for every role; 1-click demo logins (kept); refuses disabled accounts. |
| `/signup` | `RoleSelector.tsx` | Candidate or recruiter signup choice. |
| `/signup/candidate` | `CandidateSignupForm.tsx` | 3-step candidate wizard with live password rules and an AI resume score preview. |
| `/signup/recruiter` | `RecruiterSignupForm.tsx` | Pre-existing 3-step recruiter wizard (deviation — §12 #8). |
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

### 8.4 Administrator Portal Routes (`/admin/*` — Teal `#2da8b8`)
| Route Path | View Component | Description & Key Features |
| :--- | :--- | :--- |
| `/admin` | `AdminDashboard.tsx` | Needs your attention (closing / capacity), org tiles, charts, recruiter cards. |
| `/admin/jobs` | `AdminJobs.tsx` | Every job, any status; search and filters. |
| `/admin/jobs/:id` | `AdminJobDetail.tsx` | Read-only pipeline + evaluations + exam results; Finalize close. |
| `/admin/recruiters` | `Recruiters.tsx` | Create / edit / reset password / disable / enable / delete with reassignment. |
| `/admin/recruiters/:id` | `RecruiterDetail.tsx` | One recruiter's profile, status, jobs and actions. |
| `/admin/users` | `UserManagement.tsx` | All users; search, role/status filters, disable/enable; create recruiter. |
| `/admin/analytics` | `OrgAnalytics.tsx` | Org-wide charts and recruiter breakdown table. |
| `/admin/notifications` | `NotificationsPage.tsx` | Close requests, capacity, hires, reassignments. |

---

## 9. Backend Architecture, Security & REST API Specification

> ⏳ **Planned.** Nothing below exists in `server/` yet. The endpoints mirror the adapter functions in `client/src/lib/api/*`, whose comments name each future endpoint.

### 9.1 Express Server Blueprint (`server/`)
```text
server/
├── src/
│   ├── config/             # Environment variables and clients (DB, R2, Resend, Gemini)
│   ├── controllers/        # Request handlers
│   ├── middlewares/        # Auth verification, RBAC guard, error handler
│   ├── routes/             # REST route declarations
│   ├── services/           # Business logic (pipeline rules, close plan), email, R2 presigning, AI scoring
│   ├── prisma/             # Prisma schema and migrations
│   └── server.ts           # Express application mount point
├── .env.example            # ✅ exists (PORT, JWT, CLIENT_URL, GEMINI_API_KEY)
├── package.json
└── tsconfig.json
```

### 9.2 Proposed REST API Endpoints

```
AUTH & ACCOUNT
  POST   /api/auth/login                          Authenticate & set httpOnly JWT cookie (refuses disabled/deleted)
  POST   /api/auth/register-candidate             Public candidate registration (role: candidate)
  POST   /api/auth/logout                         Clear session cookie
  GET    /api/auth/me                             Current session user

JOBS (public + recruiter)
  GET    /api/jobs                                Published jobs only, with search/filters
  GET    /api/jobs/:id                            Job detail (any status for owner/admin)
  GET    /api/recruiters/:id/jobs                 [Recruiter] Own jobs, all statuses
  POST   /api/jobs                                [Recruiter] Create (draft | published) with pipeline + vacancies
  PATCH  /api/jobs/:id                            [Recruiter] Edit; body may carry stageMoves { removedStageId: targetStageId }
  PATCH  /api/jobs/:id/close-request              [Recruiter] Request close → "closing"; admins notified
  DELETE /api/jobs/:id/close-request              [Recruiter] Withdraw the request → "published"

APPLICATIONS & KANBAN
  GET    /api/me/applications                     [Candidate] Own applications (scores stripped)
  GET    /api/applications/:id                    [Candidate] Application detail (scores stripped)
  GET    /api/jobs/:jobId/applications            [Recruiter/Admin] Kanban source (with match scores)
  POST   /api/applications                        [Candidate] Apply; computes the AI match score once
  PATCH  /api/applications/:id/stage              [Recruiter] Move (rules enforced; capacity notice once per crossing)
  PATCH  /api/applications/:id/withdraw           [Candidate] Withdraw (record kept as Withdrawn)

EXAM RESULTS (RECRUITER OWNER; ADMIN READ-ONLY; NEVER CANDIDATES)
  GET    /api/jobs/:jobId/exam-results            Every attempt of this job's exam stages
  GET    /api/jobs/:jobId/exam-imports            Import batches, newest first
  POST   /api/jobs/:jobId/stages/:stageId/exam-imports
                                                  Confirmed rows only; each re-checked (this job, exam stage,
                                                  eligible, once per batch, marks in range); all-or-nothing;
                                                  stores attempt N+1; never moves a card

EVALUATIONS (RECRUITER; ADMIN READ-ONLY)
  GET    /api/applications/:id/evaluations        Evaluations, newest first
  POST   /api/evaluations                         Score (1-10) + note, tagged with the current stage

PROFILE, RESUME & AI SCORING
  GET    /api/me/profile   ·   PATCH /api/me/profile
  PUT    /api/me/resume                           Replace resume + re-run the general score
  POST   /api/me/resume/score                     Re-run the general score on the resume on file
  POST   /api/resumes/score-general               Multipart PDF → { score, feedback } (pdf-parse + Gemini)

ADMIN
  GET    /api/admin/users                         All users (soft-deleted hidden)
  PATCH  /api/admin/users/:id/status              active | disabled
  GET    /api/admin/recruiters   ·   GET /api/admin/recruiters/:id
  POST   /api/admin/recruiters                    Create → { user, temporaryPassword }
  PATCH  /api/admin/recruiters/:id                Edit
  POST   /api/admin/recruiters/:id/reset-password New temporary password
  DELETE /api/admin/recruiters/:id                Soft delete; active jobs must be reassigned (reassignToId)
  GET    /api/admin/jobs   ·   GET /api/admin/jobs/:id
  PATCH  /api/admin/jobs/:id/close                Finalize: { mode: "keep-all" } | { mode: "select", keepIds[] }

NOTIFICATIONS & ANALYTICS
  GET    /api/me/notifications
  PATCH  /api/notifications/:id/read   ·   PATCH /api/me/notifications/read-all
  GET    /api/analytics/recruiter/:id             [Recruiter] Own metrics (progress buckets)
  GET    /api/analytics/jobs/:id                  [Recruiter/Admin] One job's real stages
  GET    /api/analytics/org                       [Admin] Org-wide metrics
```

### 9.3 AI Scoring Rules (backend)
- `pdf-parse` extracts text; empty text → `422`, not retryable (the upload itself still succeeds).
- Gemini `gemini-2.0-flash-lite`, strict JSON `{ "score": number, "feedback": string[] }`, validated with Zod, score clamped to 0–100, 2–3 feedback bullets.
- HTTP 429 → retry **once** after a short back-off, then a retryable error. Scoring failures never block an upload or an application.
- `GEMINI_API_KEY` only in `server/.env` — never a `VITE_*` variable, never sent to the browser.
- Prisma fields: `Resume.generalScore Int?`, `Resume.generalFeedback String[]`, `Resume.scoredAt DateTime?`, `Application.matchScore Int?`, `Application.matchFeedback String[]`.

### 9.4 Exam Import Rules (backend)
- Mirror `commitExamImport()` (`client/src/lib/api/exams.ts`): owner only; job `published` or `closing`; the stage must be an exam stage of **this** job (by id); every application must belong to this job and pass `checkEligibility()`; one row per application per batch; `0 ≤ obtained ≤ total`, `0 ≤ percentage ≤ 100`.
- PDF text: `pdf-parse`; scanned pages: an OCR engine (e.g. Tesseract or a cloud OCR API). Both produce plain text for the same `parseTextTable → columns → matching` flow; OCR output is always previewed, never trusted blindly.
- Results must persist across refreshes (`ExamResult`, `ExamImport`). Candidate-facing responses never include them.

---

## 10. Step-by-Step Backend Integration & Migration Guide

Connecting the React frontend to the live backend requires no changes to UI components:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                      BACKEND MIGRATION WORKFLOW                             │
├─────────────────────────────────────────────────────────────────────────────┤
│ 1. Write the Prisma schema from types/*.ts (incl. PipelineStage + scores)   │
│ 2. Port lib/pipeline.ts to the server and enforce it in every route         │
│ 3. Reuse the Zod schemas from client/src/lib/validation                     │
│ 4. Implement the REST endpoints in §9.2                                     │
│ 5. Update function bodies in client/src/lib/api/* from mock to fetch()      │
│ 6. Real auth (httpOnly JWT) → then remove the demo logins                   │
│ 7. R2 presigned uploads; Resend emails next to each notification            │
│ 8. Gemini scoring (§9.3)                                                    │
│ 9. Deploy: Neon → R2 → Render (API) → Vercel (client) → fix CORS            │
└─────────────────────────────────────────────────────────────────────────────┘
```

1. **Database:** generate the migration from the Prisma schema mapped from `client/src/types/*.ts`.
2. **Rules:** `lib/pipeline.ts` is pure TypeScript and can run on the server unchanged; the server must enforce the move rules, capacity notice and close plan (the UI only explains them).
3. **Validation:** import the Zod schemas from `client/src/lib/validation/*.ts` in Express middlewares.
4. **Adapters:** replace the bodies in `client/src/lib/api/*.ts` with `fetch()` calls to `import.meta.env.VITE_API_BASE_URL`; delete `mockData.ts` and `store.ts`.
5. **Uploads:** replace the simulated progress in `upload.ts` with an XHR `PUT` to the R2 presigned URL.
6. **Email:** add Resend calls beside the notification inserts; later, email the closing stats to admins.
6a. **Exam results:** add `ExamResult` / `ExamImport` tables and the endpoints in §9.2; replace `client/src/lib/exam/mockOcr.ts` with real PDF text extraction + OCR (§9.4).
7. **Auth cleanup:** once real auth works, remove the 1-click demo logins and decide on the public recruiter wizard.

---

## 11. Installation, Environment Setup, Testing & Developer Guidelines

### 11.1 Prerequisites
- **bun** v1.0+ — the only package manager (no npm, no `package-lock.json`)
- **Node.js** v18+
- **Git**

### 11.2 Environment Configuration
Copy the examples to `.env` in `client/` and `server/`:

**Client (`client/.env`)** — from `client/.env.example`:
```env
VITE_API_BASE_URL=http://localhost:5000/api
```

**Server (`server/.env`)** — from `server/.env.example`, plus the planned services:
```env
PORT=5000
NODE_ENV=development
JWT_SECRET=your_super_secret_jwt_key_here
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
GEMINI_API_KEY=your_gemini_api_key_here          # in .env.example — server only, never VITE_*
# Planned later (not yet in .env.example):
DATABASE_URL=postgresql://user:password@neon.tech/hirelens?sslmode=require
CLOUDFLARE_R2_BUCKET=hirelens-resumes
RESEND_API_KEY=re_123456789
```

### 11.3 Installation & Local Execution

```bash
# Frontend
cd client
bun install
bun run dev          # http://localhost:5173  (HashRouter: /#/jobs)

# Backend (scaffold only — dependencies install, but there is no dev server yet)
cd ../server
bun install
```

Log in with the 1-click demo buttons on `/login` (kept until real auth). All data is in memory and resets on reload.

### 11.4 Testing & Checks
```bash
cd client
bun run test         # Vitest + React Testing Library
bun run typecheck    # tsc -b
bun run build        # tsc -b && vite build
bun run lint
```
- **Module tests:** pipeline rules, scoring, the adapters (applications, jobs, users, exams), the pipeline builder, job form, Kanban board, admin flows, candidate views, login and role access.
- **Exam import tests:** `lib/exam/exam.test.ts` (column mapping, normalization, scoring/categorisation, matching, eligibility, preview, simulated OCR), `lib/exam/extract.test.ts` (real .xlsx/.xls/.csv bytes, broken files, PDF routing), `lib/api/exams.test.ts` (job/stage isolation, attempts, eligibility, ownership, closed jobs, no auto-move, edit guard), `features/exam/examUi.test.tsx` (no controls without exams, one Import per exam stage, preview → resolve → confirm → card result → survives re-render, mapping errors, builder toggle and lock).
- **Exam test files:** `Resources/Testing Docs/OCR test/` (Module 12 §6) — each file's expected preview is listed in its README.
- **Whole system:** `src/test/system.test.ts` runs one hiring lifecycle across every role (company registered and approved → recruiter signs up and is approved → two jobs with different pipelines → applications with match scores → capacity notice without auto-close → pipeline edit → close request → admin finalize over capacity → candidate outcome → analytics); `src/test/pages.smoke.test.tsx` renders every page for its role.

### 11.5 Simulating Error States in the Frontend Phase
```javascript
// Set 50% simulated failure rate across all API adapter calls
__hirelensFailureRate(0.5);

// Reset failure rate back to 0% (normal operation)
__hirelensFailureRate(0);
```

### 11.6 Developer Guidelines
- Pages call hooks; hooks call `lib/api/*`; never import mock data into a page.
- Hiring rules live in `lib/pipeline.ts`; never hard-code a stage list.
- Never show evaluation scores, notes or AI match scores to candidates; the AI only informs, never decides.
- Jobs never close automatically; closing is recruiter request → admin finalize.
- Exam import: keep extraction, mapping, normalization, matching, scoring and the adapter commit separate (`lib/exam/*`); add new export column names to `EXAM_FIELDS`; never map silently, never auto-assign an ambiguous row, never move a card on import, never show results to candidates.
- Keep `bun run test`, `bun run typecheck` and `bun run build` passing.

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
| 9 | Email verification before login; no demo accounts | **Email verification built** (6-digit code, 10 min, 5 tries, resend after 60 s) for every account; demo emails appear in the Dev inbox (mock). 1-click demo logins kept for candidate/recruiter/admin until the backend — never for the super-admin | S1 — stops email squatting |
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | Not built yet (Change Password planned in B17) | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup/approval emails built (mock outbox → real Gmail in B7); event emails in B15 | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. PDF/OCR simulated until B14 | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |

---

## 13. Conclusion & Architectural Summary

HireLens unites a glassmorphic interface with strict role isolation, per-job hiring pipelines (with configurable exam stages and a previewed, human-confirmed exam result import), human-controlled job closing and AI-assisted (never AI-decided) screening. The frontend is complete on mock data and tested module by module and end to end; the adapter boundary lets the planned Express/PostgreSQL/Gemini backend slot in without rewriting a single page. Every page follows the 4-state UX rule.

---
*Documentation compiled for the HireLens Project (2026) — updated 2026-09-28.*
