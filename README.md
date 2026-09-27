# HireLens 👁️🔍

> **Modern Enterprise-Grade Recruitment SaaS Platform**  
> Streamline recruitment workflows and replace static hiring spreadsheets with a dynamic, visual, and candidate-centric pipeline.

---

## 📌 Table of Contents

- [Overview](#-overview)
- [Current Status](#-current-status)
- [Key Features](#-key-features)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation (bun)](#installation-bun)
  - [Running Development Servers](#running-development-servers)
  - [Demo Logins](#demo-logins)
  - [Tests & Checks](#tests--checks)
- [Environment Configuration](#-environment-configuration)
- [Documentation](#-documentation)
- [Deviations from UML](#-deviations-from-uml)
- [Git & Branching Workflow](#-git--branching-workflow)
- [License](#-license)

---

## 🚀 Overview

**HireLens** is an end-to-end recruitment management SaaS solution for candidates, recruiters and admins. It offers:

- **Per-job hiring pipelines**: every job has its own stages (from templates or custom), shown as a drag-and-drop Kanban board.
- **Vacancies with manual closing**: reaching a job's vacancies notifies the recruiter and admins — a job is never closed automatically. The recruiter requests the close; an admin finalizes it.
- **Admin-managed recruiters**: admins create, edit, reset, disable/enable and delete recruiter accounts.
- **AI resume scoring**: a general resume score for candidates and a per-application match score for recruiters/admins (mock now, Google Gemini in the backend phase).
- **Glassmorphic & Motion UI**: responsive UI powered by Tailwind CSS v4 and Framer Motion.
- **Decoupled Architecture**: React 19 frontend behind an API adapter, so the Express + TypeScript backend slots in without page changes.

---

## 📍 Current Status

| Part | Status |
| :--- | :--- |
| Frontend (`client/`) | ✅ Built for all three roles, running on **in-memory mock data** (resets on reload) |
| Backend (`server/`) | ⏳ Scaffold only (`package.json`, `tsconfig.json`, `.env.example`) — planned |
| AI scoring | Mock heuristic in the frontend; Gemini integration specified in `docs/architecture.md` §9.1 |
| Demo logins | Kept on purpose until real auth exists |

---

## ✨ Key Features

- 🔐 **Authentication & Onboarding**: login for all roles, candidate signup wizard (with an inline AI resume score preview), disabled accounts refused.
- 🧭 **Per-job pipelines**: templates — Standard, Quick exam, Technical, Full corporate — or a custom pipeline; add, remove, rename and reorder stages at any time (candidates in a removed stage are moved and notified).
- 🗂️ **Dynamic Kanban**: columns come from the job's own pipeline plus Rejected/Withdrawn; one step forward/back or Reject; confirmations for final/reject/over-capacity moves; AI match-score filter and sort.
- 📊 **Vacancies & capacity**: capacity meter everywhere; one "capacity reached" notification per crossing to the owner and all admins; the job stays open.
- 🛑 **Two-step manual close**: recruiter requests → admin finalizes (open applicants auto-rejected and notified; over capacity → keep all or pick exactly the number of vacancies).
- 🛡️ **Admin console**: jobs overview, read-only pipeline, recruiter management with job reassignment, user management, org analytics, notifications.
- 🤖 **AI resume scoring**: general score (0–100 + tips) for candidates; match score for recruiters/admins only.
- 📈 **Analytics**: progress buckets across jobs + each job's real stages.
- 🎨 **Landing experience**: hero canvas physics, intro gate, 3D feature cards, team showcase.
- 🔒 **Planned backend security**: Helmet, CORS, rate limiting, httpOnly JWT cookies, bcrypt.

---

## 🛠️ Tech Stack

### Frontend (`client/`)
| Technology | Purpose |
| :--- | :--- |
| **React 19** | Core UI library (`TypeScript`) |
| **Vite** | Build tool & HMR dev server |
| **Tailwind CSS v4** | Utility-first styling + glassmorphism tokens |
| **Framer Motion** | Layout and card animations |
| **TanStack Query** | Server state, caching, optimistic updates |
| **Zustand** | Client/UI state (session, toasts, wizard persistence) |
| **React Hook Form + Zod** | Forms & schema validation |
| **@dnd-kit** | Kanban drag and drop |
| **Recharts** | Analytics charts |
| **Lucide React** | Icons |
| **Vitest + React Testing Library** | Tests |

### Backend (`server/`) — planned
| Technology | Purpose |
| :--- | :--- |
| **Node.js + Express** | Web server framework (`TypeScript`) |
| **Security Middlewares** | `helmet`, `express-rate-limit`, `cors`, `cookie-parser` |
| **Auth & Encryption** | `jsonwebtoken` (JWT) & `bcryptjs` password hashing |
| **AI** | Google Gemini `gemini-2.0-flash-lite` for resume scoring (server-side only) |
| **Execution Engine** | `tsx` |

---

## 📂 Project Structure

```text
HireLens/
├── client/                           # React frontend
│   ├── public/                       # Static media (intro videos, images, logos)
│   ├── src/
│   │   ├── types/                    # Domain types (User, Job + PipelineStage, Application, …)
│   │   ├── lib/
│   │   │   ├── pipeline.ts           # Per-job pipeline rules (pure, tested)
│   │   │   ├── scoring.ts            # Mock AI resume scoring
│   │   │   ├── api/                  # API adapters (mock now, fetch later) + seed data
│   │   │   └── validation/           # Zod schemas
│   │   ├── hooks/                    # TanStack Query hooks
│   │   ├── stores/                   # Zustand stores
│   │   ├── components/               # Landing sections + ui/ design system + shared/
│   │   ├── features/                 # auth, apply, jobs, kanban, admin, ai, analytics
│   │   ├── layouts/                  # App shell + role layouts
│   │   ├── pages/                    # public / candidate / recruiter / admin / shared
│   │   ├── routes/                   # RoleRoute guard
│   │   ├── test/                     # Test setup + whole-system tests
│   │   ├── App.tsx                   # Route tree
│   │   └── main.tsx                  # React mount (HashRouter)
│   ├── package.json                  # Scripts: dev, build, lint, test, typecheck
│   ├── vite.config.ts
│   └── vitest.config.ts
│
├── server/                           # Express backend (scaffold)
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
│
├── docs/                             # PRD, architecture, rules, design, pages & data flow, phases, memory
├── FRONTEND-GUIDE.md                 # Map of the frontend
├── HowMuchDone.md                    # Developer manual (whole app)
├── HIRELENS_A_TO_Z_SYSTEM_DOCUMENTATION.md
├── use_case_diagrams.md              # Use case diagrams (Mermaid) for the report
└── README.md
```

---

## ⚙️ Getting Started

### Prerequisites

- **bun** (v1.0.0 or higher) — the only package manager used in this repo (no npm, no `package-lock.json`)
- **Node.js** (v18.0.0 or higher)
- **Git**

### Installation (bun)

```bash
cd client
bun install

cd ../server
bun install
```

### Running Development Servers

**Client (frontend):**
```bash
cd client
bun run dev
```
> Available at `http://localhost:5173` (HashRouter URLs, e.g. `http://localhost:5173/#/jobs`).

**Server (backend):** not implemented yet — `server/` is a scaffold with no `dev` script. The frontend runs fully on mock data.

### Demo Logins

Kept on purpose until the backend has real auth. On `/login`, use the **1-click demo buttons** (Candidate: Priya · Recruiter: Amit · Admin: Neha), or a seeded email with any password of 6+ characters, e.g. `amit@hirelens.com` / `Password1!`. Data resets on every reload.

### Tests & Checks

```bash
cd client
bun run test        # Vitest + React Testing Library (module tests + whole-system test)
bun run typecheck   # tsc -b
bun run build       # tsc -b && vite build
bun run lint
```

---

## 🔑 Environment Configuration

Copy the examples to `.env` in `client/` and `server/`:

### Client (`client/.env`)
```env
VITE_API_BASE_URL=http://localhost:5000/api
```

### Server (`server/.env`)
```env
PORT=5000
NODE_ENV=development
JWT_SECRET=your_jwt_secret_key
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
GEMINI_API_KEY=your_gemini_api_key_here   # AI resume scoring — server only, never VITE_*
```

---

## 📚 Documentation

| Doc | What's in it |
| :--- | :--- |
| `docs/prd.md` | Product requirements, modules, page inventory |
| `docs/architecture.md` | Stack, data model, routes, backend + AI scoring spec, testing |
| `docs/pages-and-dataflow.md` | Every page + real-life data-flow scenarios |
| `docs/rules.md` | Engineering do/avoid + UI/UX rulebook |
| `docs/design.md` | Glassmorphism design system |
| `docs/phases.md` / `docs/memory.md` | Build phases / running project log |
| `FRONTEND-GUIDE.md` | Map of the frontend code |
| `HowMuchDone.md` | Developer manual of the whole app |
| `HIRELENS_A_TO_Z_SYSTEM_DOCUMENTATION.md` | Full system specification |
| `use_case_diagrams.md` | Use case diagrams + descriptions for the report |

---

## 🧩 Deviations from UML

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

---

## 🌿 Git & Branching Workflow

| Branch | Purpose |
| :--- | :--- |
| `main` | Production & primary stable codebase |
| `jaydeep` | Feature branch for Jaydeep |
| `harshil` | Feature branch for Harshil |
| `het` | Feature branch for Het |

---

## 👥 Team

- **Jaydeep** (`jaydeep`)
- **Harshil** (`harshil`)
- **Het** (`het`)

---

## 📄 License

Distributed under the MIT License. See `LICENSE` for details.
