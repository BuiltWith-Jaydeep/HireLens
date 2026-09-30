# About HireLens 👁️🔍

Welcome to **HireLens**, a recruitment SaaS application designed to replace messy hiring spreadsheets with a visual, structured candidate pipeline.

This document is the developer manual for the whole project: what is built, where it lives, how each page and rule works, and what is still planned — so that both **humans** and **AIs** can grasp the codebase quickly. For a code-level map see [FRONTEND-GUIDE.md](FRONTEND-GUIDE.md); for requirements and design see [docs/](docs/).

> **Last updated:** 2026-09-28

---

## 📍 How much is done

| Area | Status |
| :--- | :--- |
| Landing page, intro gate, 404 | ✅ Built |
| Login, **three signups** (candidate · recruiter · company admin), **email codes**, invited-recruiter setup, forgot password | ✅ Built (mock auth; demo logins kept until real auth; emails shown in the Dev inbox) |
| **Multi-company platform**: companies as tenants, company approval by the HireLens super-admin, recruiter approval by their company admin, impersonation flags, company profile with locked key fields, audit log, hidden super-admin gate | ✅ Built on mock data — [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md) |
| Super-admin portal (overview, requests, companies, industries, pipeline templates, audit log) | ✅ Built on mock data |
| Terms of Use + Privacy Policy (India, DPDP Act 2023) | ✅ Built |
| Public job board + job detail | ✅ Built |
| Candidate portal (dashboard, applications, detail + withdraw, profile + AI resume score, notifications) | ✅ Built on mock data |
| Recruiter portal (dashboard, jobs, one-page job form with pipeline builder, per-job Kanban, analytics, notifications) | ✅ Built on mock data |
| Company admin portal (dashboard, jobs, job detail + finalize close, recruiters + **access requests**, recruiter detail, users, company analytics, **company profile**, **audit log**, notifications) | ✅ Built on mock data — scoped to the admin's company |
| Per-job pipelines, vacancies + capacity notice, two-step manual close | ✅ Built (rules in `lib/pipeline.ts`) |
| AI resume scoring | ✅ Mock heuristic · ⏳ Gemini in the backend |
| Exam stages + exam result import (Excel/CSV, preview, matching, categories, attempts) | ✅ Built on mock data · PDF text / OCR **simulated** · ⏳ real OCR + persistence in the backend |
| Tests | ✅ Vitest + React Testing Library: module tests + whole-system test |
| Backend (Express, Prisma/Neon, auth, Backblaze B2, Gmail SMTP, Gemini) | ⏳ Planned — `server/` is a scaffold; plan in [docs/phases.md](docs/phases.md) |
| Demo-login removal, password reset, admin transfer | ⏳ Deferred until the backend exists |

All app data is **in memory** and resets on reload — imported exam results included. (In the real backend build, imported results must survive a refresh.)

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

### 2. Backend (`server/`) — scaffold, planned
*   **Framework:** Node.js + Express (TypeScript, run with `tsx`).
*   **Security:** `helmet`, `express-rate-limit`, `cors`, `cookie-parser`.
*   **Auth:** `bcryptjs` + `jsonwebtoken` (httpOnly cookie).
*   **Planned:** Prisma + PostgreSQL (Neon), Cloudflare R2 (resumes), Resend (email), Google Gemini `gemini-2.0-flash-lite` (resume scoring).

---

## 📂 Project Directory Structure

```text
PROJECT/
├── client/
│   ├── public/                       # Static assets (intro video, feature-card videos, logo)
│   ├── src/
│   │   ├── app/QueryProvider.tsx     # TanStack Query client
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── features/ footer/ hero/ intro/ section4/ team/ work/   # Landing sections
│   │   │   ├── shared/               # navConfig, NotificationBell, JobCard
│   │   │   └── ui/                   # Design system: Button, Card, Badge, Modal, DataTable,
│   │   │                             #   StateWrapper, EmptyState, ErrorState, Banner, CapacityMeter …
│   │   ├── features/
│   │   │   ├── auth/                 # AuthLayout, LoginForm, CandidateSignupForm,
│   │   │   │                         #   RecruiterSignupForm, RoleSelector, authStore
│   │   │   ├── apply/                # ApplyModal
│   │   │   ├── jobs/                 # PipelineBuilder, ListEditor, RemoveStagesDialog, CloseRequestModal
│   │   │   ├── exam/                 # ExamStageConfig, ExamImportModal, ExamResultsSection, ExamBits
│   │   │   ├── kanban/               # PipelineBoard, StageColumn, CandidateCard, EvaluationPanel,
│   │   │   │                         #   MoveConfirmModal, ScoreFilterBar, boardModel
│   │   │   ├── admin/                # RecruiterFormModal, TempPasswordModal, DeleteRecruiterModal,
│   │   │   │                         #   FinalizeCloseModal
│   │   │   ├── ai/                   # ResumeScoreCard, SignupResumeScore
│   │   │   └── analytics/            # Charts + chartData
│   │   ├── hooks/                    # TanStack Query hooks per domain
│   │   ├── layouts/                  # AppShell, role layouts, public job-board layout
│   │   ├── lib/
│   │   │   ├── api/                  # Adapters (future REST calls) + in-memory store + seed data
│   │   │   ├── pipeline.ts           # Per-job pipeline rules (pure)
│   │   │   ├── scoring.ts            # Mock AI scoring
│   │   │   ├── exam/                 # Exam import: extract, mockOcr, columns, normalize, matching,
│   │   │   │                         #   eligibility, scoring, preview (one concern per file)
│   │   │   ├── validation/           # Zod schemas
│   │   │   ├── utils/format.ts
│   │   │   └── utils.ts              # cn()
│   │   ├── pages/
│   │   │   ├── public/ candidate/ recruiter/ admin/ shared/
│   │   │   ├── LandingPage, DashboardRouter, DashboardPage, ForgotPasswordPage, NotFoundPage
│   │   ├── routes/RoleRoute.tsx
│   │   ├── stores/                   # sessionStore, uiStore
│   │   ├── styles/glass.css
│   │   ├── test/                     # setup, fixtures, render helper, system + smoke tests
│   │   ├── types/                    # user, job, application, evaluation, exam, notification, analytics
│   │   ├── App.tsx                   # Route tree
│   │   └── main.tsx                  # HashRouter mount
│   ├── .env.example
│   ├── package.json                  # Scripts: dev, build, lint, preview, test, typecheck
│   ├── vite.config.ts
│   └── vitest.config.ts
│
├── server/                           # Backend scaffold
│   ├── .env.example                  # PORT, JWT, CLIENT_URL, GEMINI_API_KEY
│   ├── package.json
│   └── tsconfig.json
│
├── docs/                             # prd, architecture, rules, design, pages-and-dataflow, phases, memory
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
| `/` | [LandingPage](client/src/pages/LandingPage.tsx) | Public | Marketing landing page (intro gate, particle canvas, features deck, team scan, footer CTA) |
| `/login` | [LoginForm](client/src/features/auth/LoginForm.tsx) | Public | Login for all roles + 1-click demo logins; refuses disabled/deleted accounts |
| `/signup` | [RoleSelector](client/src/features/auth/RoleSelector.tsx) | Public | Candidate or recruiter signup choice |
| `/signup/candidate` | [CandidateSignupForm](client/src/features/auth/CandidateSignupForm.tsx) | Public | 3-step candidate wizard with inline AI resume score preview |
| `/signup/recruiter` | [RecruiterSignupForm](client/src/features/auth/RecruiterSignupForm.tsx) | Public | 3-step recruiter wizard (pre-existing; a deviation from the UML — see the end of this file) |
| `/forgot-password` | [ForgotPasswordPage](client/src/pages/ForgotPasswordPage.tsx) | Public | Password recovery request (toast confirmation) |
| `/dashboard` | [DashboardRouter](client/src/pages/DashboardRouter.tsx) | After login | Sends a signed-in user to their role home, or lets a mock sign-in pick a demo identity |
| `/jobs`, `/jobs/:id` | [PublicJobList](client/src/pages/public/PublicJobList.tsx), [JobDetail](client/src/pages/public/JobDetail.tsx) | Public | Job board (published jobs only) and job detail with Apply |
| `/app`, `/app/applications`, `/app/applications/:id`, `/app/profile`, `/app/notifications` | [pages/candidate](client/src/pages/candidate/) | Candidate | Candidate portal |
| `/recruiter`, `/recruiter/jobs`, `/recruiter/jobs/new`, `/recruiter/jobs/:id/edit`, `/recruiter/jobs/:id/board`, `/recruiter/analytics`, `/recruiter/notifications` | [pages/recruiter](client/src/pages/recruiter/) | Recruiter | Recruiter portal |
| `/admin`, `/admin/jobs`, `/admin/jobs/:id`, `/admin/recruiters`, `/admin/recruiters/:id`, `/admin/users`, `/admin/analytics`, `/admin/notifications` | [pages/admin](client/src/pages/admin/) | Admin | Admin portal |
| `*` | [NotFoundPage](client/src/pages/NotFoundPage.tsx) | Public | Animated 404 |

---

## 🧠 Core Hiring Rules (how the app behaves)

All rules live in [lib/pipeline.ts](client/src/lib/pipeline.ts) (pure, unit-tested). The mock adapters in [lib/api](client/src/lib/api/) enforce them exactly as the backend will.

### 1. Every job has its own pipeline
*   Templates: **Standard** (Applied → Screening → Interview → Offer → Hired), **Quick exam** (Applied → *Exam* → Selected), **Technical** (Applied → Technical Interview → Coding Round → HR Interview → Selected), **Full corporate** (Applied → Resume Screening → Technical Interview → Manager Interview → Offer → Hired), **Two exams** (Applied → *Exam 1* → Interview 1 → *Exam 2* → Interview 2 → Selected) — or a custom pipeline of 2–10 stages. *Italic* = created as an exam stage.
*   **Applied** is always first and locked. The **final (hiring) stage** is always last; it can be renamed but not moved or removed. Middle stages can be added, removed, renamed and reordered at any time.
*   **Rejected** and **Withdrawn** are system outcome columns at the end of every board. Only the candidate can withdraw; the record is kept as Withdrawn.
*   Removing a stage that still holds candidates requires choosing an open destination stage; those candidates move and are notified. Stage ids are stable, so renames and reorders never touch applications.

### 2. Moving candidates
*   One step forward or back in the job's order, or **Reject** from any open stage.
*   Cards in the final stage, Rejected or Withdrawn cannot move. A closed job's board is read-only.
*   Moving into the final stage or Rejected asks for confirmation. Every move notifies the candidate; reaching the final stage also alerts all admins.

### 3. Vacancies and capacity — never an automatic close
*   *Confirmed* = applications in the final stage. The capacity meter shows confirmed / vacancies.
*   When confirmed reaches vacancies, the owner and all admins get **one** "capacity reached" notification (`capacityNotifiedAt`; it can fire again only after the count drops below and crosses again).
*   The job stays open. A move that goes over capacity is allowed after a warning in the confirm.
*   Lowering vacancies below the confirmed count is allowed with a warning.

### 4. Closing is manual and two-step
1.  **Recruiter → Close:** status becomes **closing** — hidden from the job board, no new applications, the board is still workable. All admins are notified. The recruiter can **withdraw the request** (back to published; admins notified).
2.  **Admin → Finalize close:** every applicant in an open stage is rejected with "This position has been closed." and notified. If confirmed > vacancies the admin **must choose**: keep all, or pick **exactly** `vacancies` to keep (with a score filter and sort); the rest are rejected with "The position has been filled." The owner is notified; the job is **closed** and read-only. Admins can also close a published job directly. There is no reopen.
3.  *Future:* email the closing stats to the admins (decided later).

### 5. Companies, signups and recruiter management
*   Full rules: [docs/signup-and-approval-flow.md](docs/signup-and-approval-flow.md).
*   **Company admin (CEO)** registers the company at `/signup/company` → email code → a **HireLens super-admin approves** it. One admin per company, one company per website.
*   **Recruiters** sign up at `/signup/recruiter` → matched to an active or pending company (website → name → LinkedIn; no match = refused) → email code → **their company's admin approves** under Recruiters › Access requests, seeing warnings such as "same name and mobile as an existing colleague". Or the admin **creates** them (name, email, designation, mobile — the company is always the admin's own) → *invited* + a **temporary password shown once**; first login = email code + own password.
*   **Edit**, **Reset password** (back to invited), **Disable / Enable**, **Delete** (soft): disabling or deleting is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active** recruiter of the same company, who is notified. Closed jobs stay as history. Everything is written to the audit log.

### 6. Exam stages and exam results
*   Any **middle** stage can be an **exam stage** (a job may have none, one or several). Each keeps its own settings: exam name, **maximum marks** (used when the file has no Total), **pass mark %**, **who can receive results** (only candidates in this stage · in it or past it · any application of the job) and **editable categories** (default Excellent 90 · Good 75 · Average 60 · Low 0).
*   **Import results** (owner recruiter; published or closing jobs) reads the exam software's export: `.xlsx` / `.xls` / `.csv` via SheetJS (no OCR). A `.pdf` or an image-only workbook goes through a **simulated** text-extraction / OCR step (clearly bannered; the real content is not read in this frontend build).
*   **Column mapping** recognises common header variants (Name / Candidate Name / Student Name, Email / E-mail ID, Roll No / Enrollment No, Marks / Score / Obtained Marks, Total / Max Marks / Out Of, Percentage / %, Result / Status / Pass/Fail, Attendance, Correct / Incorrect, Rank, Category, Exam, Attempt, First + Last name). Unclear columns are **left unmapped** with an error; the recruiter can remap any field.
*   **Matching** only within the same job: HireLens application/candidate ID → email → exact name (case, spacing, punctuation and word order ignored). Several possible applicants, an ID/email disagreement or the same applicant twice in the file → **Needs review** (never auto-assigned). Unknown or ineligible people → **Unmatched** with the reason. Bad values → **Invalid**.
*   **Scoring:** total = file Total → else stage max marks → else an error (never guessed); % = marks ÷ total (or the file's %); pass/fail = stage pass mark → else the file's Result column; category = the stage's own bands. "AB"/"Absent" rows are stored as **Absent** attempts.
*   **Preview first, then confirm.** Nothing is saved until **Import N results**. The adapter re-checks every row. Each import adds a new **attempt** (older ones kept; the latest is shown). **Importing never moves a card.**
*   Results are keyed by job + stage **id** + application, so "Exam 1" of one job never shows another job's results. An exam stage with results can't be removed or switched back to normal.
*   Recruiters and admins see results (card line in the exam column, column summary, "Exam results" in the panel). **Candidates never see them.**

### 7. AI resume scoring
*   **General score** (0–100 + 2–3 tips), judged on the resume alone: runs on every resume upload/replace on the Profile page (stored) and as an inline preview in the signup wizard (not stored). Visible to the candidate.
*   **Match score** (0–100 + feedback) against one job: computed once when the candidate applies. Visible to **recruiters and admins only**; candidate screens strip it.
*   Now: a deterministic mock in [lib/scoring.ts](client/src/lib/scoring.ts). Later: Gemini behind the backend (spec in [docs/architecture.md](docs/architecture.md) §9.1; `GEMINI_API_KEY` in `server/.env.example`).

---

## 👥 The Four Portals

### Candidate (coral)
*   **Dashboard** — tiles (active / in progress / selected) and recent applications.
*   **My applications** — filter by progress (Applied / In progress / Selected / Rejected / Withdrawn), which works across jobs with different pipelines.
*   **Application detail** — a stepper of the job's real stages ("Stage 2 of 5"), a dated timeline, the rejection reason when rejected, and **Withdraw** with a confirm. No scores or notes ever.
*   **Profile & resume** — profile form, resume upload with progress, and the **AI resume score card** (analyzing state, score ring, verdict, tips, retry on retryable errors).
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
*   Reached only through a **hidden gate**: draw a circle around the lens logo on the login page, then enter the passphrase (only its hash is stored, in `client/.env`).
*   **Overview** (counts only), **Requests** (new companies + name/website/LinkedIn changes, with warnings), **Companies** (disable with a reason / enable), **Industries**, **Pipeline templates** (global), **Audit log**, **Notifications**. Never sees a company's candidates.

---

## 🗄️ Data Layer

*   **Pages → hooks → adapters → store.** Pages call TanStack Query hooks ([hooks/](client/src/hooks/)); hooks call adapter functions ([lib/api/](client/src/lib/api/)), one per future REST endpoint; the adapters read and write an in-memory store seeded from [mockData.ts](client/src/lib/api/mockData.ts).
*   **Seed data:** 1 admin (Neha), 4 recruiters (Farhan Ali disabled), 14 candidates, 7 jobs with different pipelines and scenarios (job-1 1/3 confirmed; job-2 4/5; job-5 3/3 with the capacity notice sent; job-4 *closing* and over capacity 3/2; a draft; a closed job), 32 applications, notifications.
*   **Errors:** adapters throw human-readable `ApiError`s. In the browser console, `__hirelensFailureRate(0.5)` makes half of all calls fail so error states can be reviewed; `__hirelensFailureRate(0)` resets it.
*   **Backend swap:** only the inside of each adapter changes (mock → `fetch`); no page changes.

---

## 🎨 Landing Page Experience (`/`)

The landing page and the auth screens use a **dark** theme; the app portals use the light glass theme (scoped to `.hl-app`), so the two never clash.

#### A. The Animated Intro ([IntroGate.tsx](client/src/components/intro/IntroGate.tsx), [intro.css](client/src/components/intro/intro.css), [introSound.ts](client/src/components/intro/introSound.ts))
*   **Behavior:** Plays once per tab session on `/` (`sessionStorage` key `hirelens_intro_seen`). Both "Watch Intro" buttons replay it.
*   **Sequence (~6s, no video):** cyan circuit traces draw in → the owl mark (inline SVG traced from the logo) draws and fills → a glass panel forms → **HIRELENS** and **PRECISION TALENT** rise letter by letter (masked windows onto `noBgColor.png`, the image the navbar already loads) → *"Hiring, brought into focus."* → the loading counter's **"100%"** travels to the centre and zooms, revealing the page through its digits while the hero rises in.
*   **Implementation:** CSS keyframes on transform/opacity; `IntroGate` only toggles phase classes. The wordmark phase waits for the logo to decode, and the handoff waits for fonts and page `load`, up to a 2.5s cap; the intro never covers the page for longer than 10s.
*   **Controls:** Skip (also `Esc`) and an optional synthesised sound (Web Audio, off by default).
*   **While it plays:** the hero canvas loop is paused and the feature-card videos stay at `preload="none"`; both resume once the intro hands off.
*   **Reduced motion:** a still brand card that fades in, holds, and crossfades to the page. On low-power devices it plays with fewer traces and no backdrop blur.

#### B. Hero Section & Cyber Data Grid Canvas ([HeroSection.tsx](client/src/components/hero/HeroSection.tsx) & [HeroCanvas.tsx](client/src/components/hero/HeroCanvas.tsx))
*   **Design:** Glowing radial blobs, a transparent header, and bold typography: *"Ditch the spreadsheets. Hire faster."*
*   **The Particle Canvas:** Behind the text sits an HTML5 `<canvas>` rendering a network of nodes:
    *   **The Grid System:** A matrix of static intersections spaced by `50px` plus floating "drifter" nodes (`CONFIG.particleCount = 150`).
    *   **Physics (Cursor Repulsion):** When nodes fall within the mouse radius (`CONFIG.mouseRadius = 180`), the canvas computes the distance vector $\vec{d}$ between the cursor and the node and repels the node along it, with a force inversely proportional to the distance:
        $$\vec{f}_{\text{repel}} = \frac{\text{strength}}{|\vec{d}|} \cdot \hat{d}$$
        Nodes return to their anchors once the cursor leaves.
    *   **Lines & Connections:** For every pair of nodes closer than `CONFIG.connectionDistance = 90`, a line is drawn with opacity mapped to the distance:
        $$\text{Opacity} = 1.0 - \left( \frac{\text{Distance}}{\text{Threshold}} \right)$$
    *   **Data Packets:** Random nodes display labels (like `PKT_42`, `SYS_OK`, `0.8412`) to mimic streaming analytics.

#### C. Swipeable 3D Features Stack & Grid ([FeaturesSection.tsx](client/src/components/features/FeaturesSection.tsx) & [FeatureCard.tsx](client/src/components/features/FeatureCard.tsx))
*   **Mechanic:** Six core value propositions (e.g. *"Post a job in minutes"*, *"See every candidate in one board"*).
*   **Stack Mode:** Cards are stacked in a 3D deck (`perspective: 1200px`, `transformStyle: preserve-3d`). Dragging the top card left or right discards it and brings the next one up (`activeIdx`).
*   **Grid Mode:** Once all cards are swiped out, the layout becomes a responsive 3-column grid; clicking a card returns to the stack.
*   **Media:** Each card plays a looped video (`/videos/feture-card/{1-6}feture-card.mp4`).

#### D. The 3D Particle Face Mesh Scanner ([TeamSection.tsx](client/src/components/team/TeamSection.tsx))
*   **3D-to-2D projection** without Three.js:
    *   A $32 \times 32$ grid represents a spatial mesh; depth ($z$) is shaped into facial features:
        $$z = f(\text{noseSize}, \text{jawWidth}, \text{eyeDepth}, \text{cheekBones}, \dots)$$
    *   **Rotation** around the Y-axis:
        $$x' = x_3 \cos(\theta) - z_3 \sin(\theta)$$
        $$z' = x_3 \sin(\theta) + z_3 \cos(\theta)$$
    *   **Perspective projection** to canvas coordinates:
        $$\text{projX} = \text{centerX} + \frac{x' \cdot \text{focus}}{z' + \text{cameraOffset}}$$
        $$\text{projY} = \text{centerY} + \frac{y_3 \cdot \text{focus}}{z' + \text{cameraOffset}}$$
    *   The glowing green head rotates on hover and morphs to the selected team member (Jaydeep Prajapati, Harshil Lalluvadiya, Het Pagi).
*   **Scramble text:** the `ScrambleText` component resolves random glyphs (`0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ#$@&%*+?_`) into readable text character by character.

#### E. Footer CTA & Rolling Hover Grid ([FooterCTA.tsx](client/src/components/section4/FooterCTA.tsx) & [Footer.tsx](client/src/components/footer/Footer.tsx))
*   Canvas grids of rotating shapes (circles, crosses, squares, triangles) that react to the scroll position, speeding up and scaling as they enter the viewport.
*   The headline *"Let's work together!"* uses a letter-roll hover animation.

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
*   Six code boxes (paste works), 60 s resend countdown, attempts left; the **Dev inbox** (bottom-left, demo only) shows the emails.

#### E. Login ([LoginForm.tsx](client/src/features/auth/LoginForm.tsx))
*   Live validation indicators, show/hide password.
*   **1-click demo logins** (Candidate Priya · Recruiter Amit · Admin Neha) — kept on purpose until real auth exists. No super-admin button (hidden gate only).
*   Pending, rejected, unverified, invited and company-disabled accounts get a message or are routed to the code / setup screen.
*   Email login accepts the seeded accounts (e.g. `amit@hirelens.com`, `neha@hirelens.com`, `priya@example.com`) with any password of 6+ characters; `user@example.com` / `Password1!` still works as a candidate.
*   A **disabled or deleted** account is refused with a clear message (checked after the credentials match).
*   Accounts created in the session (signups, admin-created recruiters) must use their exact password; seeded demo accounts accept any 6+ characters.

#### F. Password Recovery ([ForgotPasswordPage.tsx](client/src/pages/ForgotPasswordPage.tsx))
*   Zod-validated email; on submit a toast says *"An email with reset instructions has been sent."* (auto-closes after 5 s). No email is actually sent yet.

#### G. Wizard persistence ([authStore.ts](client/src/features/auth/authStore.ts))
*   Zustand with **`sessionStorage`** so wizard inputs survive a refresh but not the tab. Actions: `setCandidateStep1/2/3`, `setRecruiterStep1/2/3`, `resetCandidate`, `resetRecruiter`.
*   The signed-in user (mock) lives in [sessionStore.ts](client/src/stores/sessionStore.ts).

---

## 🦉 Interactive 404 Page ([NotFoundPage.tsx](client/src/pages/NotFoundPage.tsx))

*   **Step 0:** the large `"404"` fades in.
*   **Step 1 (1.2 s):** an owl flies in from the left.
*   **Step 2 (3.5 s):** the owl lands, tilts its head and a magnifier enlarges the `'0'`.
*   **Step 3 (6.5 s):** a card slides up with links to `/` and `/dashboard`.
*   Blinking eyes, twinkling sparkles and pulsing background glows via Framer Motion.

---

## 💻 Backend Configuration (`server/`)

`server/` is a scaffold: [package.json](server/package.json) lists the dependencies (`express`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `bcryptjs`, `jsonwebtoken`, `dotenv`; dev: `tsx`, `typescript`, types) and has no `dev` script yet. Install with `bun install`.

[server/.env.example](server/.env.example) documents `PORT`, `NODE_ENV`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL` and `GEMINI_API_KEY` (server-only; never a `VITE_*` variable).

The backend plan (Prisma schema incl. `PipelineStage` (with stage type + exam config), `ExamResult`/`ExamImport` and score fields, endpoints for the two-step close, recruiter management and exam imports, Gemini scoring with one retry on HTTP 429, real PDF text + OCR) is in [docs/architecture.md](docs/architecture.md) §9.

---

## 🧪 Commands & Tests

```bash
cd client
bun install
bun run dev         # http://localhost:5173  (HashRouter: /#/jobs)
bun run test        # Vitest + React Testing Library
bun run typecheck   # tsc -b
bun run build       # tsc -b && vite build
bun run lint
```

**Exam import test files:** `../Resources/Testing Docs/OCR test/` holds 40 generated exports (normal cases, header variants, ambiguous / unmatched / wrong-job rows, absent and invalid values, broken files, PDFs) and a README with the expected preview for each. Log in as Amit and use **Graduate Engineer Trainee** (job-8) or **QA Engineer** (job-5).

Tests go module by module (pipeline rules, scoring, adapters, pipeline builder, job form, Kanban, exam import — mapping, normalization, matching, scoring, extraction, adapter isolation and the full UI flow — admin flows, candidate views, login, role access) and then the whole system ([test/system.test.ts](client/src/test/system.test.ts): one hiring lifecycle across all three roles; [test/pages.smoke.test.tsx](client/src/test/pages.smoke.test.tsx): every page renders for its role).

---

## 💡 Developer Guidelines for AI and Humans

### 1. Style
*   Tailwind CSS v4 (`@import "tailwindcss";`).
*   **Landing/auth:** keep the dark premium theme (`#0a0a0a`, `bg-neutral-950`, cyan glows, dark glass).
*   **App portals:** use the light glass system in `styles/glass.css` and the role accent (`--role`). One theme, no dark/light toggle.

### 2. Data & rules
*   Pages never import mock data; go through hooks → `lib/api/*`.
*   Hiring rules belong in `lib/pipeline.ts` — never hard-code a stage list; every job has its own pipeline.
*   Exam import concerns stay separate (`lib/exam/*`): extraction, mapping, normalization, matching, scoring/categorisation, preview, adapter commit. Add new exam-export column names to `EXAM_FIELDS`; never map a column silently; never auto-assign an ambiguous row; never move a card on import.
*   Never show exam results to candidates.
*   Never show match scores, recruiter scores or notes to candidates.
*   Jobs never close automatically.

### 3. State
*   Server data → TanStack Query. UI state → Zustand. Wizard inputs → `authStore` (`sessionStorage`, not `localStorage`).

### 4. Tooling & hygiene
*   **bun only.** Keep `bun run test`, `bun run typecheck` and `bun run build` passing.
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
| 9 | Email verification before login; no demo accounts | **Email verification built** (6-digit code, 10 min, 5 tries, resend after 60 s) for every account; demo emails appear in the Dev inbox (mock). 1-click demo logins kept for candidate/recruiter/admin until the backend — never for the super-admin | S1 — stops email squatting |
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | Not built yet (Change Password planned in B17) | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup/approval emails built (mock outbox → real Gmail in B7); event emails in B15 | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. PDF/OCR simulated until B14 | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |

---
*HireLens developer manual — originally written 2026-07-14, rewritten 2026-09-27.*
