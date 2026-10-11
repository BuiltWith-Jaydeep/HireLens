<div align="center">

<img src="docs/assets/banner.svg" alt="HireLens: Ditch the spreadsheets. Hire faster." width="100%" />

<br/>

<img src="docs/assets/typing.svg" alt="Per-job Kanban pipelines for every role you hire. Vacancies fill up, only a human closes the job. AI scores resumes, recruiters make the call." width="820" />

<br/><br/>

[![Live demo](https://img.shields.io/badge/Live_demo-hire--lens--wheat.vercel.app-22d3ee?style=for-the-badge&logo=vercel&logoColor=white)](https://hire-lens-wheat.vercel.app)

![Frontend](https://img.shields.io/badge/Frontend-complete-34d399?style=flat-square)
![Backend](https://img.shields.io/badge/Backend-in_progress-fbbf24?style=flat-square)
![Data](https://img.shields.io/badge/Data-PostgreSQL_on_Neon-94a3b8?style=flat-square)

![React](https://img.shields.io/badge/React_19-20232a?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite_8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Framer Motion](https://img.shields.io/badge/Framer_Motion-0055FF?style=flat-square&logo=framer&logoColor=white)
![TanStack Query](https://img.shields.io/badge/TanStack_Query-FF4154?style=flat-square&logo=reactquery&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)
![bun](https://img.shields.io/badge/bun-000000?style=flat-square&logo=bun&logoColor=white)

**[Live demo](https://hire-lens-wheat.vercel.app)** · **[Screenshots](#-screenshots)** · **[Features](#-features)** · **[How it works](#-how-it-works)** · **[Getting started](#-getting-started)**

</div>

<br/>

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🎯 Why HireLens

Small teams track hiring in spreadsheets and email threads. Sheets drift out of sync, nobody can see where candidates are stuck, resumes are scattered across inboxes, interview feedback lives in chat, and candidates hear nothing.

HireLens replaces that with one visual pipeline. Candidates browse and apply, recruiters move people through **their own per-job stages** on a drag-and-drop Kanban board, and each company's admin oversees that company's jobs and finalizes every close.

> Want to look around? The **[live demo](https://hire-lens-wheat.vercel.app)** is a **frozen snapshot of the frontend from before the backend existed**: it has a role switcher in the top bar to explore the Candidate, Recruiter and Admin views, with mock data held in memory that resets on reload. The code in this repository no longer works like that — see the note below.
>
> **Note:** the live site is a **frozen, mock-only snapshot** from before the backend's login was built — its demo buttons and role switcher work there. The code on `main` has moved on: every screen reads from and saves to the API server, login is real (server sessions, no demo buttons, no role switcher, no mock code in the app), so it needs the API server and a database to run. The live site catches up when the API is deployed ([plan](docs/phases.md), B19).

## 📍 Project status

| Part | Status |
| :--- | :--- |
| Frontend (`client/`) | ✅ Built for all four roles on a **multi-company** platform (candidate · recruiter · company admin · HireLens super-admin). Every screen gets its data from the API server — no mock code is left in the app (B16) |
| Signup & approvals | ✅ Company, recruiter and candidate signups with 6-digit email codes (real emails since B7 — Gmail SMTP), company approval by HireLens, recruiter approval by their company's admin, audit log — [spec](docs/signup-and-approval-flow.md) |
| Backend (`server/`) | 🚧 Built through phase B18 — every domain runs on the server: auth and sessions, file uploads to Backblaze B2, the three signups with real email, approvals, team management, jobs and pipelines, applications and evaluations, analytics, AI resume scoring, search, exam results with real PDF text / OCR, event emails with retry, the weekly health check. 29 tables on Neon PostgreSQL with Prisma 7 (pgvector for search). Password reset and the Account page (B17) and hardening (B18: the robot check on every public form, limits counted before they are allowed, 30 s database statement timeout) are built. Still to come (B19–B20): deployment and the final docs ([plan](docs/phases.md)) |
| Shared rules (`shared/`) | ✅ Types, Zod schemas, pipeline / matching / exam / scoring rules and the seed data, imported by both client and server |
| AI resume scoring | ✅ Real since B13 (2026-10-04): Google Gemini (`gemini-3.5-flash-lite`) with Groq as backup, a daily budget and a super-admin usage page |
| Search | ✅ Ctrl+K command palette (B13a) and search by meaning — exact words in a resume, then meaning — on the Kanban board, Find candidates, the job board, the candidate dashboard and a job's page (B13b) — 2026-10-04 |
| Exam result import | ✅ Excel/CSV parsed in the browser (SheetJS). ✅ A PDF is really read on the server since B14 — its own text, or OCR for a scan |
| Deployment | 🚧 The frontend snapshot from before the backend is live on Vercel; the API, the clean production database and the daily sweep's schedule arrive in B19 |

The frontend talks to the data layer only through an adapter boundary (`client/src/lib/api/*`), so the Express backend slots in domain by domain without rewriting pages or hooks.

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🧭 One pipeline per job

There is no global stage list. Every job owns its pipeline, and the recruiter moves candidates one step at a time. When the vacancies fill up, HireLens **notifies** the recruiter and the company's admin. It never closes the job on its own.

<div align="center">
<img src="docs/assets/pipeline.svg" alt="Animated Kanban: a candidate card moves from Applied through Screening, Interview and Offer to Hired, and the vacancy meter reaches 2 of 2 while the job stays open." width="100%" />
</div>

Start from a template or build your own (2 to 10 stages). Stages can be added, renamed, reordered and removed at any time, even after people have applied. Candidates in a removed stage are moved and notified.

| Template | Stages |
| :--- | :--- |
| Standard | Applied → Screening → Interview → Offer → Hired |
| Quick exam | Applied → Exam → Selected |
| Technical | Applied → Technical Interview → Coding Round → HR Interview → Selected |
| Full corporate | Applied → Resume Screening → Technical Interview → Manager Interview → Offer → Hired |
| Two exams | Applied → Exam 1 → Interview 1 → Exam 2 → Interview 2 → Selected |
| Walk-in / Store staff | Applied → Interview → Trial day → Selected |
| Skilled trade | Applied → Phone screen → Practical test → Selected |
| Creative / portfolio | Applied → Portfolio review → Interview → Selected |

These eight are global templates (rows of a table, managed by the HireLens super-admin); each company can also save its own.

Any middle stage can be marked as an **exam stage**, with its own max marks, pass percentage and result categories.

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 📸 Screenshots

<div align="center">

<img src="docs/assets/screenshots/01-landing.png" alt="HireLens landing page with a pixel-grid hero" width="100%" />

<sub>Landing page: pixel-grid hero that can show the visitor through their own camera, after the intro gate.</sub>

<br/><br/>

<table>
<tr>
<td width="50%"><img src="docs/assets/screenshots/02-candidate-dashboard.png" alt="Candidate dashboard showing active applications and their stages" /><br/><sub><b>Candidate</b>: dashboard with each application's current stage.</sub></td>
<td width="50%"><img src="docs/assets/screenshots/03-job-board.png" alt="Public job board with search, location and type filters" /><br/><sub><b>Public job board</b>: search and filters, no account needed.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/assets/screenshots/04-recruiter-dashboard.png" alt="Recruiter dashboard with open jobs, new applicants and capacity meters" /><br/><sub><b>Recruiter</b>: jobs with live capacity meters.</sub></td>
<td width="50%"><img src="docs/assets/screenshots/05-admin-recruiters.png" alt="Admin recruiter management with status and job counts" /><br/><sub><b>Admin</b>: recruiter management.</sub></td>
</tr>
</table>

<img src="docs/assets/screenshots/06-org-analytics.png" alt="Organisation analytics with pipeline distribution and applications over time" width="100%" />

<sub>Admin: organisation analytics across every recruiter and job.</sub>

</div>

<img src="docs/assets/divider.svg" alt="" width="100%" />

## ✨ Features

<table>
<tr>
<th width="33%">🟠 Candidate</th>
<th width="33%">🟣 Recruiter</th>
<th width="33%">🟢 Company admin</th>
</tr>
<tr valign="top">
<td>

- Browse and search published jobs, with "did you mean?" typo recovery
- 3-step signup wizard with a live AI resume score preview
- Apply with a PDF resume (up to 5 MB) and a cover note
- Track a stepper of **that job's real stages**
- Withdraw from any open stage
- General AI resume score with tips on the profile page
- In-app notifications on every stage change

</td>
<td>

- Post jobs with vacancies and a per-job pipeline
- Drag-and-drop Kanban with optimistic moves and rollback
- AI match score pill, plus filter and sort by score
- Private 1 to 10 scorecards and notes
- Exam stages: import results from the exam software's Excel/CSV export, review the preview (column mapping, matched / needs review / unmatched rows), then confirm
- Capacity meter and a one-time "capacity reached" notice
- Request a close, or withdraw the request
- Analytics scoped to your own jobs

</td>
<td>

- Registers the company; HireLens approves it
- "Needs your attention" dashboard
- Approve or reject recruiters who ask to join, with impersonation warnings
- Read-only view of every job's pipeline in the company
- Finalize closes, including the over-capacity choice
- Create, edit, reset, disable and delete recruiters, with job reassignment
- The company's team and its applicants (read-only)
- Company profile, company analytics and audit log
- Notifications for access requests, capacity, close requests and hires

</td>
</tr>
</table>

**HireLens super-admin** (amber, reached only through a hidden gate on the login page): reviews new companies and changes to a company's name, website or LinkedIn, disables or re-enables companies, manages the industry list and the global pipeline templates, and reads the full audit log. Never sees a company's candidates.

**Landing experience:** an animated intro gate, a pixel-grid hero that shows the visitor through their own camera (opt-in, nothing leaves the browser), a scroll timeline from the spreadsheet to HireLens, draggable role stories, three signup doors, a dot-portrait team section, hand-drawn signatures and an animated 404 page. About, Contact and Help pages share its navbar and footer with the job board.

### Rules the product enforces

- **Jobs never close automatically.** Closing is a human decision: the recruiter requests, the company's admin finalizes.
- **Candidates never see scores.** Evaluation scores, private notes and the AI match score are stripped from every candidate-facing response.
- **AI informs, it never decides.** A score never moves, rejects or hides a candidate by itself.
- **Exam results never move candidates.** Imported results are scored and categorised; the recruiter still decides who moves on.
- **Companies are tenants.** Each company (any field — shops, cafes, clinics, IT…) has exactly one admin, its CEO/owner, who registers it; HireLens approves it. A company never sees another company's data.
- **Recruiters join their own company only.** A recruiter's signup is matched to an existing company by website → name → LinkedIn and approved by that company's admin (with warnings for look-alike or duplicate people), or the admin creates them. No match, no account.
- **Every account verifies its email** with a 6-digit code before it can log in. One email, one account.
- **No role dropdown, anywhere.** The role comes from which signup page was used and is set by the API.

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🔧 How it works

### Job lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft: Save as draft
    [*] --> Published: Publish
    Draft --> Published: Publish
    Published --> Closing: Recruiter requests close
    Closing --> Published: Recruiter withdraws request
    Closing --> Closed: Admin finalizes
    Published --> Closed: Admin closes directly
    Closed --> [*]
```

When the company's admin finalizes a close, applicants still in an open stage are rejected with a reason and notified. If more candidates are confirmed than there are vacancies, the admin must either keep all of them or pick exactly the number of vacancies to keep.

### Architecture

```mermaid
flowchart LR
    UI["Pages and components"] --> Hooks["TanStack Query hooks"]
    Hooks --> Adapter["API adapters<br/>client/src/lib/api"]
    Rules["Shared rules<br/>shared/ (pipeline, matching, exam, Zod)"] --- Adapter
    Adapter -->|fetch /api| API["Express 5 API<br/>server/"]
    Rules --- API
    API --> DB[("PostgreSQL on Neon<br/>29 tables, Prisma 7")]
```

Pages call hooks, hooks call the adapters, and the pure hiring rules in `shared/` (for example `shared/pipeline.ts`) are enforced by the adapters exactly as the backend will enforce them — the server imports the very same files. Switching a domain to the real backend means changing its adapter bodies, not the UI. The database is built (the server skeleton answers `/api/health` with a database ping); the API routes follow phase by phase.

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🛠️ Tech stack

### Frontend (`client/`)

| Area | Technology |
| :--- | :--- |
| Framework | React 19 + TypeScript 6 |
| Build | Vite 8 |
| Styling | Tailwind CSS v4 with glassmorphism tokens and per-role accent themes |
| Animation | Framer Motion 12 |
| Server state | TanStack Query 5 |
| Client state | Zustand 5 |
| Forms | React Hook Form + Zod 4 |
| Routing | React Router 7 (HashRouter) |
| Drag and drop | @dnd-kit |
| Charts | Recharts 3 |
| Icons | Lucide React |
| Exam import | SheetJS (`xlsx`), lazy-loaded, installed from the official SheetJS CDN tarball |
| Tests | Vitest 5 + React Testing Library + jsdom |
| Package manager | bun |

### Backend (`server/`): in progress

| Area | Technology | State |
| :--- | :--- | :--- |
| Server | Express 5 + TypeScript. bun locally, Node on Vercel Functions (Singapore) | ✅ Built through phase B18; B19 (deployment) and B20 (final docs) to go ([docs/phases.md](docs/phases.md)) |
| Database | PostgreSQL 18 on Neon (Singapore) with Prisma 7 + `@prisma/adapter-pg`: 29 tables, real enums, partial unique indexes, 71 CHECK constraints, pgvector | ✅ Built, seeded, tested |
| Shared code | `shared/`: types, Zod schemas and rules used by client and server | ✅ Built |
| Auth | JWT in an httpOnly cookie (1 day) + bcrypt, rate limits and lockout in Postgres, Cloudflare Turnstile | ✅ Built (B5; Turnstile on signups since B7; on login after 3 wrong tries, the gate and forgot password, with raised per-network limits and a real Remember Me, since B18) |
| Hardening | Helmet, same-origin cookies, body limits, every limit counted before it is allowed, the robot check on every public form, a 30 s statement timeout, the 110-line security checklist | ✅ Built (B18; the live-site checks and a content security policy are B19 — [docs/security-checklist.md](docs/security-checklist.md)) |
| Files | Backblaze B2 (S3-compatible) with presigned uploads; server-side PDF / image checks, compression, preview + download | ✅ Built (B6) |
| Email | Gmail SMTP now, Resend once a domain is verified | ✅ Built (B7) |
| AI scoring | Google Gemini (`gemini-3.5-flash-lite`), Groq as backup, server-side only | ✅ Built (B13) |
| Search | Gemini embeddings (`gemini-embedding-2`, its own daily budget) stored in Postgres with pgvector; exact words first, then meaning | ✅ Built (B13b) |
| Tests | `bun test` + Supertest against the Neon `test` branch | ✅ 804 tests in 38 files (one full run 2026-10-11: all pass) · client: 473 tests in 40 files |
| Hosting | Vercel for frontend and backend, Neon, Backblaze B2 | 🚧 Frontend snapshot live; the API deploys in B19 |

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 🚀 Getting started

**Prerequisites:** [bun](https://bun.sh) 1.x, Node.js 20.19+ (22 LTS recommended), Git.

```bash
git clone https://github.com/BuiltWith-Jaydeep/HireLens.git
cd HireLens/shared && bun install      # rules shared by client and server (needed by both)
cd ../client && bun install
bun run dev
```

The app runs at `http://localhost:5173`. It uses HashRouter, so routes look like `http://localhost:5173/#/jobs`. Every page gets its data from the API server, so start it too (next section).

### Running the server

Every page reads from and saves to the server — nothing is kept in the browser, so nothing resets on reload. Log in with a demo email (e.g. `amit@hirelens.com`) and your `DEMO_PASSWORD`. You need `server/.env` (copy `server/.env.example`; every value is explained in `docs/env-setup.md`) pointing at a Neon **dev** branch.

```bash
cd HireLens/server
bun install            # also generates the Prisma client
bun run db:deploy      # apply the migrations
bun run db:seed        # base + demo data (dev only)
bun run dev            # http://localhost:5000/api/health
bun test               # 804 tests, ~45 min from Singapore — they wipe and re-seed the Neon TEST branch (TEST_DATABASE_URL), never dev
```

### Client scripts (run inside `client/`)

| Command | What it does |
| :--- | :--- |
| `bun run dev` | Start the Vite dev server |
| `bun run build` | Type-check, then build for production |
| `bun run preview` | Preview the production build |
| `bun run test` | Run the Vitest suite, including a whole-system lifecycle test |
| `bun run typecheck` | `tsc -b` |
| `bun run lint` | ESLint |

### Server scripts (run inside `server/`)

| Command | What it does |
| :--- | :--- |
| `bun run dev` | Start the API on port 5000 |
| `bun test` | Server tests (resets the dev database) |
| `bun run typecheck` | Type-check the server, its tests and the seed scripts |
| `bun run db:migrate` | Create/apply a migration while developing (interactive) |
| `bun run db:deploy` | Apply existing migrations |
| `bun run db:seed` / `db:seed:base` | Base + demo data / base data only |
| `bun run db:reset:dev` | Empty every table of the dev database |
| `bun run db:studio` | Browse the tables in Prisma Studio |

<details>
<summary><b>Environment variables</b></summary>

<br/>

Every variable, where its value comes from and which ones are secret: **[docs/env-setup.md](docs/env-setup.md)**. Start from `client/.env.example` and `server/.env.example`. The essentials:

`client/.env`

```env
VITE_API_BASE_URL=/api
```

`server/.env`

```env
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
JWT_SECRET=at_least_32_random_characters
JWT_EXPIRES_IN=1d
DATABASE_URL=postgresql://…-pooler…/neondb?sslmode=require   # Neon dev branch, pooled
DIRECT_URL=postgresql://…/neondb?sslmode=require            # Neon dev branch, direct (migrations)
DEMO_PASSWORD=one_password_for_every_demo_account            # dev only
```

Secrets live only in `server/.env` (git-ignored) — never in a `VITE_*` variable.

</details>

<details>
<summary><b>Simulate API failures while developing</b></summary>

<br/>

The app has no failure switch of its own any more (it left with the in-app mock in B16). Use the browser's DevTools → Network → **Offline** or **Slow 4G**, or stop the API server: every page then shows its error state with a Retry button.

</details>

<img src="docs/assets/divider.svg" alt="" width="100%" />

## 📂 Project structure

```text
HireLens/
├── shared/                       # Used by BOTH client and server (imported as @shared/…)
│   ├── types/                    # Domain types (User, Company, Job + PipelineStage, Application, ...)
│   ├── validation/               # Zod schemas
│   ├── pipeline.ts               # Per-job pipeline rules (pure, tested)
│   ├── scoring.ts                # Score bands and colours (the scores come from the server)
│   ├── company/                  # Company matching: website / name / LinkedIn keys, impersonation flags
│   ├── exam/                     # Exam import: column mapping, normalization, matching, scoring, preview
│   └── demo/                     # Seed data: base data (every environment) + the demo world
├── client/                       # React frontend
│   └── src/
│       ├── lib/
│       │   ├── api/              # API adapters: one function per server endpoint (fetch)
│       │   ├── exam/             # File reading (SheetJS); a PDF is read on the server
│       │   └── gesture/, crypto/ # The hidden super-admin gate
│       ├── hooks/                # TanStack Query hooks
│       ├── stores/               # Zustand stores
│       ├── components/           # Landing sections, ui/ design system, shared/
│       ├── features/             # auth, access, apply, jobs, kanban, exam, admin, ai, analytics, legal
│       ├── layouts/              # App shell + role layouts
│       ├── pages/                # public / candidate / recruiter / admin / super / legal / shared
│       ├── routes/               # RoleRoute guard
│       └── test/                 # Test setup + whole-system test
├── server/                       # Express 5 API
│   ├── src/                      # app, config, routes (health), lib (db, enums, ids, errors), middleware
│   ├── prisma/                   # schema.prisma, migrations/, seed/ (base + demo)
│   ├── api/index.ts              # Vercel function entry
│   └── test/                     # bun test + Supertest
├── docs/                         # Project docs + README assets
├── FRONTEND-GUIDE.md
├── HowMuchDone.md
└── HIRELENS_A_TO_Z_SYSTEM_DOCUMENTATION.md
```

## 📚 Documentation

| Doc | What's in it |
| :--- | :--- |
| `HIRELENS_A_TO_Z_SYSTEM_DOCUMENTATION.md` | Full system specification |
| `docs/prd.md` | Product requirements and page inventory |
| `docs/signup-and-approval-flow.md` | Companies, the four roles, signups, email codes, approvals, super-admin, impersonation safeguards — every rule and decision |
| `docs/architecture.md` | Stack, folder tree, data model (**§6.1: the database as built**), routes, backend and AI scoring spec |
| `docs/env-setup.md` | Every outside service and environment variable; database commands and seeds |
| `docs/pages-and-dataflow.md` | Every page, with real-life data-flow scenarios |
| `docs/rules.md` | Engineering and UI/UX rulebook |
| `docs/design.md` | Glassmorphism design system |
| `docs/phases.md` | **Master plan** — the remaining phases (B0–B20), built domain by domain, each with steps, tests and manual scenarios |
| `docs/memory.md` | Running project log |
| `FRONTEND-GUIDE.md` | Map of the frontend code |
| `HowMuchDone.md` | Developer manual for the whole app |

## 👥 Team

| Name | GitHub | Branch |
| :--- | :--- | :--- |
| Jaydeep Prajapati | [@BuiltWith-Jaydeep](https://github.com/BuiltWith-Jaydeep) | `jaydeep` |
| Harshil Lalluvadiya | | `harshil` |
| Het Pagi | | `het` |

`main` is the stable branch. Each member works on their own branch.

<br/>

<img src="docs/assets/divider.svg" alt="" width="100%" />

<div align="center">

**[Try the live demo](https://hire-lens-wheat.vercel.app)**

<sub>Ditch the spreadsheets. Hire faster.</sub>

</div>
