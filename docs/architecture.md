# HireLens — Architecture

> Companion to [prd.md](prd.md). Describes the app flow, tech stack, folder/file
> structure, data model, and how the frontend-first build slots the backend in
> cleanly later.
> **Last updated:** 2026-10-04 (B13a + B13b — search: §9.1c, the `Embedding` table in §6.1, tests §10) · 2026-10-04 (B13 — AI scoring §9.1) · 2026-10-03 (B7 — email, signups, verify-email, sweep: route table §9.1b, server tree §4, tests §10) · 2026-10-03 (B6 — uploads, file checks, compression and file access as built: §9.4; server tree §4; schema §6.1; tests §10) · 2026-10-03 (B5 — auth as built: §9.1b; server tree and session notes: §3.1, §4, §5, §10) · 2026-10-02 (B3 — database as built: §6.1, server tree: §4; every path and status statement re-checked against the code) · 2026-09-30 (multi-company platform: companies as tenants, 4 roles, email codes, approvals, audit log, templates/industries/settings as tables — spec in [signup-and-approval-flow.md](signup-and-approval-flow.md); backend plan in [phases.md](phases.md))

---

## 1. Tech stack (with the "why" for each)

### Frontend (building NOW)
| Layer | Choice | Why |
|---|---|---|
| Framework | **React 19** | Component model, resume-relevant standard |
| Build tool | **Vite** | Fast dev server, only rebuilds changed files (never CRA) |
| Language | **TypeScript** | Types now become the DB schema blueprint later; catches shape bugs at compile time |
| Styling | **Tailwind CSS + shadcn/ui** | Tailwind = utility classes; shadcn = accessible components copied into repo. **Restyled to glassmorphism** — see [design.md](design.md) |
| Client state | **Zustand** | UI-only state (modals, filters, drag state, the signed-in user) |
| Server state | **TanStack Query** | Fetching, caching, background refetch, **optimistic updates** (Kanban) |
| Forms | **React Hook Form + Zod** | Perf + one schema validates form AND (later) backend |
| Drag & drop | **@dnd-kit/core** | Kanban board; actively maintained (NOT react-beautiful-dnd, deprecated) |
| Charts | **Recharts** | Analytics; no D3 knowledge needed |
| Routing | **React Router** (BrowserRouter since B19; HashRouter before) | Normal URLs for search engines and email links; old `/#/x` links are turned into `/x` in `main.tsx`; Vercel serves `index.html` for every page path |
| Spreadsheets | **SheetJS (`xlsx`)** — from the official CDN tarball, lazy-loaded | Reads exam exports (.xlsx, .xls, .csv) in the browser; only downloaded when a recruiter imports results |
| Tests | **Vitest + React Testing Library** (jsdom) | Module-by-module unit/integration tests + one whole-system test |
| Package manager | **bun** | Installs and scripts — no npm, no `package-lock.json` |

### Backend (decided 2026-09-29 — skeleton built in B1, database in B3, auth in B5; the other domains follow)
Every outside service below is created and tested; step-by-step setup and every env variable are in [env-setup.md](env-setup.md).

| Layer | Choice | Why |
|---|---|---|
| Runtime/framework | **Express + TypeScript** — **bun** locally (install, scripts, dev, tests), **Node** in production on Vercel | Minimal routing; share types with frontend. Vercel's Bun runtime is still beta, so the server code avoids Bun-only APIs |
| ORM | **Prisma 7** + `@prisma/adapter-pg` | Typed queries + migrations. Prisma 7 requires a driver adapter; the app uses Neon's **pooled** URL (`DATABASE_URL`), migrations the **direct** URL (`DIRECT_URL`) |
| Database | **PostgreSQL 18 on Neon** (Singapore): branch `production` = live site, `dev` = laptop + server tests | Relational data (roles, stages, foreign keys); tests can never touch production |
| Auth | **Custom JWT (httpOnly cookie, 1 day) + bcryptjs** (built, B5 — §9.1b) + **Cloudflare Turnstile** CAPTCHA (B18) | httpOnly cookie avoids XSS token theft. Also: rate limits per IP + email and account lockout (counters in Postgres), same error for wrong email/password, `tokenVersion` logout-everywhere, a same-origin check on every write |
| File storage | **Backblaze B2** (S3-compatible, EU Central), one private bucket with `dev/` and `prod/` prefixes, AWS SDK v3 | 10 GB free without a card; presigned PUT/GET so file bytes never pass through the API. Lifecycle "keep only the last version" so deleted resumes are really gone |
| Email | **Gmail SMTP** (App Password, Nodemailer) now; **Resend** once a domain is verified (`EMAIL_PROVIDER=gmail\|resend`) | Gmail sends from its own address to anyone (500 recipients/day). Resend can't send *as* `@gmail.com` (gmail.com DMARC = quarantine) and, without a domain, only mails the account owner |
| AI resume scoring + exam OCR | **Google Gemini** `gemini-3.5-flash-lite` (name in `GEMINI_MODEL`) | Cheap, fast, strict-JSON output; called only from the backend (`GEMINI_API_KEY` never reaches the browser). `gemini-2.0-flash-lite` was shut down 2026-06-01 |
| Tests | `bun test` + Supertest (server) · MSW for the client, answering from a **test-only fake server** (the old in-app mock, wholly in `client/src/test/fake-server/` since B16) | Server rules tested against the Neon `test` branch (its own branch — a test run never touches `dev`); UI tests keep running without a server; the app bundle ships no mock code (`bun run build` fails if it does — B16) |

### Hosting
**Vercel for frontend and backend** (project `hire-lens`, Hobby plan, function region **Singapore `sin1`**, live at `hire-lens-wheat.vercel.app`) · Neon (Postgres) · Backblaze B2 (files) · GitHub (source). One domain for the site and `/api`, so the auth cookie is first-party and needs no proxy. Because the API runs as Vercel Functions: request bodies are capped at 4.5 MB (files always go straight to B2), functions don't share memory (rate-limit counters live in Postgres), and emails sent after a response use `waitUntil`.

---

## 2. System flow — how everything talks

```
  Browser (React app on Vercel)
        │  HTTPS, JWT sent as httpOnly cookie
        ▼
  Express backend (Vercel Functions, sin1)  ── Prisma ──▶  PostgreSQL (Neon)   [all data except file bytes]
        │
        │  issues presigned URL
        ▼
  Browser ── uploads/downloads file bytes DIRECTLY ──▶  Backblaze B2   [resume never passes through backend]
        │
  On stage-change event:
     Express writes a Notification row (Postgres)  AND  sends an email (Gmail SMTP / Resend)  ── one event, two side effects
```

**Since B16 this is the only flow:** React → adapter (`client/src/lib/api/*`) → `http.ts` → the API. Every domain was switched one phase at a time (B5–B14, phases.md §3); the in-memory `db` the frontend was first built on (one key per table, seeded from `shared/demo/`) is now `client/src/test/fake-server/store.ts` and answers only the client tests, through MSW. The adapters' function signatures never changed for the switch, so **no page component changed.**

**Tenancy (multi-company).** Every recruiter, admin and job has a `companyId`. Every company-scoped route first resolves the **actor** from the session cookie (`middleware/requireAuth.ts` — never from an id in the request) and filters every read and write by the actor's company. Company notices (capacity, close requests, hires) go only to that company's admin. (The fake server keeps the same guards as `requireAdmin` / `requireSuperAdmin` / `requireCompanyMember` in `test/fake-server/internal.ts`.)

---

## 3. The mock-API adapter pattern (the key to frontend-first)

This is the single most important architectural decision. Write the data layer as functions that first return mock data and later call the real API — components never know the difference. **Status (B16): the swap is finished** — every adapter calls the server and the mock is test-only (§3.1). The example below shows how an adapter looked during the frontend phase.

```typescript
// shared/types/job.ts  — written before any backend existed (it lived in client/src/types until B2)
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
// client/src/lib/api/jobs.ts — AS IT WAS in the frontend phase (today: `return http.get("/jobs", …)`)
import type { Job } from "@shared/types";
import { mockJobs } from "@shared/demo/mockData";   // simplified — the real adapter reads the in-memory store

export async function getJobs(): Promise<Job[]> {
  // TODO(backend): replace with fetch(`${import.meta.env.VITE_API_BASE_URL}/jobs`)  (VITE_API_BASE_URL=/api)
  await new Promise(r => setTimeout(r, 400)); // simulate latency so loading states are real
  return mockJobs;
}
```

Components and TanStack Query hooks call `getJobs()` and never care whether it's mock or real. When the backend landed, only the *inside* of `getJobs()` changed. This is the **repository / adapter pattern** — standard, not a shortcut.

### 3.1 The real transport and the fake server (phases.md B4; every domain switched by B14; the in-app mock retired in B16)

- **`client/src/lib/api/http.ts`** — the one place that calls `fetch`. `http.get/post/put/patch/delete(path, …)`:
  base `VITE_API_BASE_URL` (default `/api`), `credentials: "include"` (the session is an httpOnly cookie), JSON in and out.
  - A non-2xx answer becomes the existing `ApiError(message, status, action, { code, data })`, read from the server's
    `{ error: { message, action?, code?, data? } }` body. A non-JSON error (a proxy's HTML page) gets the generic
    "Something went wrong on our side — please try again."
  - A network failure → `ApiError("Can't reach the server — check your connection and try again.", 0)`.
  - **401 on an authenticated call** → the session store is cleared and the user lands on `/login` with the notice
    "Your session has ended — please sign in again." (once, however many calls fail together). `http.ts` is not a
    React file, so `app/QueryProvider.tsx` registers the navigation with `setSessionEndedHandler`; `LoginForm` already
    shows `location.state.notice`. **Public calls pass `{ auth: false }`** (login, signup, lookups): their 401 is an
    answer for the form (wrong password), never an ended session.
- **Every adapter** (switched B5–B14) is one line, e.g. `return http.get<Job[]>("/jobs")`, and **loses its actor
  argument** (B8: `approveRecruiterRequest(requestId)`, `getAuditLog(q)`, `getNotifications()`) — the server reads the
  actor from the cookie. Its old mock body moves to `client/src/test/fake-server/` and gets an MSW handler that passes
  `requireFakeSession().id` as the actor. A rule test names who acts with `withActor(fn)`
  (`test/withActor.ts`): the first argument becomes the fake session for that call.
- **`client/src/test/msw/server.ts`** — MSW (`msw/node`) started in `src/test/setup.ts`; a request no handler knows
  **fails the test**. Tests use the absolute base `http://localhost/api` (`test.env` in `vitest.config.ts` — Node's
  `fetch` refuses relative URLs).
- **`client/src/test/fake-server/`** — the whole former in-app mock (B16): `store.ts` (the in-memory `db`, `resetDb`, `clone`, `nextId`, and the two test-only types `EmailMessage` / `VerificationCode`), `internal.ts` (tenancy guards, notify, audit, the email outbox, codes, expiry), `handlers.ts` (one list of routes per domain), `auth.ts` (the mock bodies of the switched auth adapters, incl. `setFakeGatePassphrase`), `uploads.ts` (B6), `signup.ts` (B7), `platform.ts` (approvals, company profile, super-admin and their response shapes), `templates.ts`, `audit.ts`, `notifications.ts` (B8), `api.ts` (the test base URL), `session.ts`
  (the acting user = the test stand-in for the cookie; set by `renderApp`, cleared before every test), `respond.ts`
  (runs a mock function and answers its result as JSON, or its thrown `ApiError` in the server's error shape).
- **Rule tests beside it** — `test/fake-server/{analytics,applications,auth,exams,jobs,platform,users}.test.ts` call the
  real adapters and are answered by the fake server, so they guard that the fake server keeps the server's rules
  (the server's own rules are tested in `server/test/`). They lived in `lib/api/` until B16.
- **The bundle check (B16)** — `client/scripts/checkBundle.mjs` runs at the end of `bun run build` and fails it when
  `dist/` holds a demo company, a demo user's id or email, or the old console switch. App code must never import
  `shared/demo/` or `src/test/`. (`lib/api/transition.ts`, the bridge that copied the signed-in user into the mock
  `db` while domains were being switched, was deleted in B16 — nothing reads that `db` in the app any more.)

> **Bonus:** the `shared/types/*.ts` interfaces were an almost 1:1 draft of the Prisma schema built in B3 (§6.1 lists the few places where the tables differ). That was database design disguised as frontend typing.

---

## 4. Folder / file structure

Monorepo from day one, so the backend slots in without restructuring. This is the tree **as built** (frontend complete; server skeleton + database built — phases.md B1–B3):

```
PROJECT/
├── shared/                         ← rules used by BOTH client and server (phases.md B2), imported as `@shared/…`
│   │                                 own package.json (zod) + `bun install`; no React, no DOM, no Node-only APIs;
│   │                                 relative imports end in `.js` (the server compiles these files with NodeNext)
│   ├── types/                      ← the type files listed under client/src/types below (moved here)
│   ├── validation/                 ← Zod schemas (formSchemas, jobSchema) + names.ts
│   ├── pipeline.ts, scoring.ts     ← per-job pipeline rules; score bands and colours (+ their tests; the tests of company/ and exam/ sit in those folders — B16)
│   ├── company/                    ← normalize.ts, matching.ts
│   ├── exam/                       ← columns, normalize, matching, eligibility, scoring, preview
│   ├── demo/                       ← seed data — ONE copy for the server seeds and the client tests' fake server (B3; never imported by the app — B16):
│   │                                 baseData.ts (settings, lookups, industries, 8 global templates — every environment),
│   │                                 mockData.ts + mockPlatform.ts (the demo world — dev + tests only),
│   │                                 scoring.ts (the deterministic stand-in for the AI's scores — the demo seed and the fake server only, B16)
│   └── globals.d.ts                ← the few globals that exist in both browser and Node (URL)
├── client/                         ← React app (built)
│   ├── src/
│   │   ├── types/                  ← MOVED to shared/types (B2) — the list below describes those files
│   │   │   ├── user.ts             User, Role, UserStatus, CandidateProfile, ResumeFile (+ AI general score)
│   │   │   ├── job.ts              Job, JobStatus (draft|published|closing|closed), PipelineStage, JobInput
│   │   │   ├── application.ts      Application (stageId + derived StageInfo), StageEvent, progress buckets
│   │   │   ├── evaluation.ts       Evaluation (score + note, tagged with the stage)
│   │   │   ├── exam.ts             StageType, ExamConfig, ExamResult (attempts), ExamImport
│   │   │   ├── notification.ts     AppNotification + NotificationKind (+ access-requested)
│   │   │   ├── company.ts          Company, CompanyStatus, sizes, designations, Industry
│   │   │   ├── access.ts           AccessRequest (company-registration | recruiter-join | company-change), flags
│   │   │   ├── platform.ts         AuditEntry, EmailMessage, VerificationCode, PlatformSettings, MatchingLookups
│   │   │   ├── template.ts         PipelineTemplate (global | company)
│   │   │   └── analytics.ts
│   │   ├── lib/
│   │   │   ├── pipeline.ts         ← (now shared/pipeline.ts) pure per-job pipeline rules (move rules, capacity, close plan; templates come from the API)
│   │   │   ├── company/            ← (now shared/company/, test included since B16) pure company matching: normalize.ts (website/name/LinkedIn keys), matching.ts (match + flags)
│   │   │   ├── gesture/loop.ts     ← pure "did the pointer draw a circle?" (hidden super-admin gate)
│   │   │   ├── config.ts           ← public env values (support email) read through functions
│   │   │   ├── scoring.ts          ← (now shared/scoring.ts: score bands; the mock scoring itself is shared/demo/scoring.ts)
│   │   │   ├── exam/               ← exam import, one concern per file — only extract.ts (+ its test) stays here; the rest is shared/exam/ (mockOcr.ts deleted in B14)
│   │   │   │   ├── extract.ts      file inspection + SheetJS reading; a PDF is uploaded and read on the server
│   │   │   │   ├── columns.ts      header normalization + column mapping + mapping validation
│   │   │   │   ├── normalize.ts    cells → typed row values ("45/50", "84%", "AB", Pass/Fail)
│   │   │   │   ├── matching.ts     rows → this job's applications (ID → email → name)
│   │   │   │   ├── eligibility.ts  who may receive a result for an exam stage
│   │   │   │   ├── scoring.ts      %, pass/fail, categories, stage stats (per-stage config)
│   │   │   │   └── preview.ts      combines the steps into the import preview
│   │   │   ├── api/                ← one function per server endpoint (all HTTP)
│   │   │   │   ├── jobs.ts, applications.ts, users.ts, evaluations.ts, exams.ts,
│   │   │   │   ├── notifications.ts, analytics.ts, upload.ts, auth.ts (3 signups, codes, login, setup, gate)
│   │   │   │   ├── access.ts (recruiter requests), companies.ts (company profile), superadmin.ts,
│   │   │   │   ├── templates.ts, audit.ts
│   │   │   │   ├── http.ts         the real transport (fetch + cookie → ApiError, 401 → /login) — §3.1; used by every adapter
│   │   │   │   └── client.ts       ApiError — the one error type every adapter throws
│   │   │   │                       (store.ts, internal.ts → test/fake-server/ and transition.ts deleted in B16)
│   │   │   ├── validation/         ← (now shared/validation/) Zod schemas
│   │   │   └── utils/              ← formatters
│   │   ├── hooks/                  ← TanStack Query hooks: useJobs(), useApplications()...
│   │   ├── stores/                 ← Zustand: sessionStore (the signed-in user, from GET /api/auth/me — nothing persisted; `endedNotice` =
│   │   │                              why a session was ended for the user, shown on /login — B8), uiStore
│   │   ├── components/ui/          ← glass design-system primitives
│   │   ├── components/shared/      ← navConfig, NotificationBell, JobCard
│   │   ├── features/               ← feature-scoped composites
│   │   │   ├── jobs/               PipelineBuilder, ListEditor, RemoveStagesDialog, CloseRequestModal
│   │   │   ├── exam/               ExamStageConfig, ExamImportModal, ExamResultsSection, ExamBits
│   │   │   ├── kanban/             PipelineBoard, StageColumn, CandidateCard, EvaluationPanel,
│   │   │   │                       MoveConfirmModal, ScoreFilterBar, boardModel.ts
│   │   │   ├── admin/              RecruiterFormModal, TempPasswordModal, DeleteRecruiterModal, FinalizeCloseModal
│   │   │   ├── access/             RequestCard, RejectRequestModal (company admin + super-admin reviews)
│   │   │   ├── auth/               LoginForm, LensGate (hidden gate), OtpInput, Role selector, 3 signup wizards,
│   │   │   │                       signup/SignupKit + signupHelpers (shared wizard shell)
│   │   │   ├── legal/              LegalDocument
│   │   │   ├── ai/                 ResumeScoreCard, SignupResumeScore
│   │   │   ├── analytics/, apply/
│   │   ├── layouts/                ← AppShell + CandidateLayout, RecruiterLayout, AdminLayout, SuperAdminLayout, PublicAppLayout
│   │   ├── pages/                  ← one thin component per page (see prd.md inventory): public/, candidate/,
│   │   │                              recruiter/, admin/ (+ CompanyProfile), super/, legal/, shared/ (+ AuditLogPage),
│   │   │                              VerifyEmailPage, SetupAccountPage
│   │   ├── routes/                 ← RoleRoute
│   │   ├── test/                   ← Vitest setup, fixtures (+ notificationsOf), render helper, withActor.ts (B8), hiring.ts, page smoke + whole-system tests
│   │   │   ├── msw/server.ts       MSW server for the tests (unhandled request = failed test) — §3.1
│   │   │   └── fake-server/        the former in-app mock, test-only (B16): store.ts (the in-memory db), internal.ts, handlers.ts (per domain),
│   │   │                           one file per domain (auth, uploads, signup, platform, templates, audit, notifications, team, jobs,
│   │   │                           applications, analytics, exams, search), session.ts, respond.ts, api.ts + the rule tests (*.test.ts) — §3.1
│   │   ├── App.tsx
│   │   └── main.tsx                (BrowserRouter, the /#/ shim, Sentry start — zodSetup.ts first)
│   ├── vite.config.ts, vitest.config.ts
│   ├── scripts/checkBundle.mjs     ← the end of `bun run build`: fails when demo or test code is in dist/ (B16)
│   └── package.json                (bun: dev / build / lint / test / typecheck)
├── server/                         ← Express 5 API (skeleton B1, database B3, auth B5, files B6, signups B7, platform screens B8; grows one domain per phase)
│   ├── prisma.config.ts            ← Prisma CLI config: migrations use DIRECT_URL (loads server/.env itself)
│   ├── prisma/
│   │   ├── schema.prisma           ← 29 tables, 22 enums, 7 partial unique indexes, 71 CHECKs (§6.1)
│   │   ├── migrations/             ← SQL history; the 16 hand-written CHECK constraints are in the init migration
│   │   └── seed/                   ← base.ts (every env), demo.ts (dev + tests), guard.ts (never production),
│   │                                 wipe.ts, counts.ts, env.ts, index.ts (`db:seed`), reset.ts (`db:reset:dev`), files.ts (`db:seed:files`, B6)
│   ├── src/
│   │   ├── config.ts               ← the ONLY reader of process.env; Zod-checked at start-up (each phase adds its variables)
│   │   ├── app.ts                  ← createApp(): helmet → request id + log → JSON 1 MB → cookie-parser → /api (no-store, NUL guard, same-origin check, routers) → 404 → error handler
│   │   ├── local.ts                ← local entry (`bun run dev`, port 5000)
│   │   ├── lib/errors.ts           ← HttpError + notFoundHandler + errorHandler ({ error: { message, action?, code?, data? } })
│   │   ├── lib/db.ts               ← the ONE Prisma client (adapter-pg, pooled DATABASE_URL) + pingDb(); lib/pgUrl.ts
│   │   ├── lib/enums.ts            ← two-way enum mapper: shared spelling ("full-time") ⇄ Prisma identifier (full_time)
│   │   ├── lib/ids.ts              ← newId(kind): prefixed random ids for new rows (job-…, app-…, u-…)
│   │   ├── lib/session.ts          ← the session JWT + its httpOnly cookie (B5) · lib/password.ts (bcrypt, cost 12)
│   │   ├── lib/rateLimit.ts        ← every limit and lock, as counters in the RateLimit table (`countTry` / `spend` count BEFORE the action is allowed — §9.1d) · lib/settings.ts (PlatformSetting reader)
│   │   ├── lib/codes.ts            ← hashed 6-digit codes · lib/email.ts (EmailLog + delivery after the response, B7; sender pool and tiers, B15) · lib/email/layout.ts + heroes/ (the look of every email, B15) · lib/emailView.ts · lib/turnstile.ts · lib/audit.ts · lib/notify.ts (one Notification row, in the caller's transaction — B8)
│   │   ├── lib/accounts.ts         ← users and companies as the API returns them (no hash, no tokenVersion; a company's logoUrl → /api/files)
│   │   ├── lib/storage.ts          ← Backblaze B2 via the S3 API (B6): presigned PUT/GET, head, get, put, copy, delete; adds STORAGE_PREFIX
│   │   ├── lib/files/              ← sniff.ts (first bytes), resumePdf.ts (PDF checks + compression), resumeText.ts (looks like a resume?), logoImage.ts (re-encode to WebP) — B6
│   │   ├── services/               ← the rules behind the routes: login.ts, setup.ts, gate.ts, accountStatus.ts (B5); uploads.ts, profile.ts, files.ts (B6); signup.ts, signupFiles.ts (files of a closed signup), verifyEmail.ts, sweep.ts (B7);
│   │   │                              recruiterRequests.ts, company.ts, superadmin.ts, views.ts (response shapes), templates.ts, audit.ts, notifications.ts (B8);
│   │   │                              team.ts (B9), jobs.ts, hiring.ts, applications.ts, evaluations.ts (B10–B11), analytics.ts (B12), scoring.ts, aiUsage.ts (B13), search.ts, embeddings.ts (B13b),
│   │   │                              exams.ts (B14), eventEmails.ts, emailUsage.ts, health.ts (B15–B15b), passwords.ts, platformLists.ts (B17)
│   │   ├── generated/prisma/       ← the Prisma client (generated on install; git-ignored)
│   │   ├── middleware/             ← validate.ts (Zod body/query/params), requestLog.ts, requireAuth.ts (guards + company scope), sameOrigin.ts
│   │   └── routes/                 ← index.ts (mounts every /api router), health.ts (+ DB ping: 200 up / 503 down), auth.ts (+ signups, verify-email), me.ts (+ profile, resume), uploads.ts, files.ts, lookups.ts, internal.ts (the sweep),
│   │                                  admin.ts, super.ts, templates.ts, audit.ts, notifications.ts (B8 — one guard per router)
│   ├── scripts/gateHash.ts         ← `bun run gate:hash`: the gate's SUPERADMIN_PASSPHRASE_HASH line
│   ├── api/index.ts                ← Vercel function entry (exports the app; wired up in B19)
│   ├── test/                       ← `bun test` + Supertest (own tsconfig: Bun types for tests only);
│   │                                 helpers/env.ts (preloaded via bunfig.toml) points the tests at the Neon `test` branch;
│   │                                 helpers/db.ts resets + seeds it before a DB test file
│   └── package.json                (bun: dev / test / typecheck / db:migrate / db:deploy / db:seed / db:seed:base /
│                                    db:reset:dev / db:studio) — ESM, NodeNext, no Bun-only APIs in src/
└── README.md
```

### Structural rules
- **Pages are thin.** A page composes components + calls a hook; no data-fetching logic inline.
- **One layout shell per role** (Candidate / Recruiter / Admin) + a Public layout. Nav adapts per role; shared bits (logo, notifications bell) are reused components.
- **Never import demo data (`shared/demo/`) or test code (`src/test/`) in app code** — always go through `lib/api/*`. `bun run build` fails if either reaches the bundle (B16).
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
    <Route path="/signup"      element={<RoleSelector />} />      {/* 3 paths, no role dropdown */}
    <Route path="/signup/candidate" … /signup/recruiter … /signup/company />
    <Route path="/verify-email" … /setup-account />
    <Route path="/terms" … /privacy />                          {/* inside PublicAppLayout */}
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
    <Route path="/admin/analytics"        element={<OrgAnalytics />} />        {/* company analytics */}
    <Route path="/admin/company"          element={<CompanyProfile />} />
    <Route path="/admin/audit"            element={<AuditLogPage />} />
    <Route path="/admin/notifications"    element={<NotificationsPage />} />
  </Route>

  <Route element={<RoleRoute role="superadmin"><SuperAdminLayout /></RoleRoute>}>
    <Route path="/super" … /super/requests … /super/companies … /super/industries …
           /super/templates … /super/audit … /super/notifications />
  </Route>

  <Route path="*" element={<NotFound />} />
</Routes>
```

- `RoleRoute` reads the current user from the Zustand `sessionStore` (`stores/sessionStore.ts`) and redirects to `/login` (or the user's own home) if the role doesn't match. On a page load it shows a small loader until `GET /api/auth/me` has answered, and it re-asks `GET /api/me/account-status` on every route change (B5).
- **Frontend role-gating is UX only.** Real security is the server: `requireAuth` / `requireRole` / company scope on every route (§9.1b). Document this in viva answers. See [rules.md](rules.md).

---

## 6. Data model (the draft below · **as built: §6.1**)

```
User            { id, name, firstName?, surname?, email, passwordHash, role: 'candidate'|'recruiter'|'admin'|'superadmin',
                  status: 'active'|'invited'|'pending'|'rejected'|'disabled', companyId?, phone?,
                  designation?, linkedIn?, emailVerifiedAt?, tempPasswordIssuedAt? (B9), tokenVersion, deletedAt?, createdAt }
Company         { id, name, nameKey, website, domainKey (unique among pending/active/disabled), sharedHost,
                  linkedInUrl, linkedInKey?, industryId, industryOther?, size, hqCity, foundedYear?, about,
                  logoKey?, status: 'pending'|'active'|'rejected'|'disabled', adminUserId (unique),
                  rejectionReason?, approvedAt?, disabledAt?, createdAt, updatedAt }
AccessRequest   { id, kind: 'company-registration'|'recruiter-join'|'company-change',
                  status: 'unverified'|'pending'|'approved'|'rejected'|'expired', userId, companyId,
                  matchedBy?, submitted JSON, changes JSON, flags JSON, verifiedAt?, reviewerId?,
                  reviewedAt?, rejectionReason?, statusTicketHash?, expiresAt, createdAt }
VerificationCode{ id, userId, email, purpose: 'verify-email'|'account-setup'|'password-reset', codeHash, expiresAt, attempts, sentAt, usedAt? }
AuditLog        { id, actorId?, actorName, actorRole, companyId?, action, targetType, targetId, summary, createdAt }
EmailLog        { id, to, kind, subject, text, status, error?, createdAt, sentAt?,  ← every email; in send mode codes are stored masked
                  sender?, tries, triedAt?, payload? }                            (B15b: which account sent it, tries so far, and what is needed to send it
                                                                                 again — payload is cleared once it is sent or 24 h old; rows are deleted after 30 days)
AiKey           { fingerprint, provider, secret? (AES-256-GCM, KEYS_SECRET), last4, disabled, createdAt }  ← B15b; keys added from /super/ai
Embedding       { kind, refId, model, textHash, embedding vector(768), text?, createdAt, usedAt }          ← B13b, §9.1c
Industry · PipelineTemplate (global|company) · PlatformSetting · SharedHost · SecondLevelSuffix ·
CompanyNameStopword · FreeEmailDomain · SetupTicket · SuperadminGate · RateLimit · Upload  ← details: signup-and-approval-flow.md §15
Resume          { key, fileName, sizeBytes, uploadedAt,
                  generalScore?: 0-100, generalFeedback?: string[], scoredAt? }      ← AI general score
Job             { id, companyId, title, description, responsibilities[], requirements[], company (display, from Company), location, type,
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
                  kind = stage-change | new-applicant | application-withdrawn | offer-declined | job-closed |
                         capacity-reached | close-requested | close-cancelled | candidate-hired | job-reassigned |
                         access-requested | account
```

Relationships: a `Company` has one admin `User`, many recruiter `User`s, many `Job`s and many `AccessRequest`s; candidates belong to no company. A `Job` has many `PipelineStage`s and many `Application`s; an `Application` belongs to one `Job` and one candidate `User`, sits in one stage of **its own job's** pipeline, and has many `Evaluation`s, `StageEvent`s and `ExamResult`s (each tied to one exam `PipelineStage` of the same job and one `ExamImport`); a `User` has exactly one `role`. This is textbook relational (foreign keys) — the reason Postgres is chosen over Mongo.

**Pipeline invariants** (enforced by `shared/pipeline.ts` — in the mock adapters today, in the API routes from B10; the database adds its own guards, §6.1): the first stage is `applied`, the last is `final` (renamable); 2–10 stages; stage ids are stable, so renaming or reordering never touches an application; a stage that still holds applications can only be removed together with a destination for them. **Confirmed** = applications in the final stage. **Capacity** = confirmed vs. `vacancies`; `capacityNotifiedAt` makes the notice fire once per crossing.

**Exam invariants:** only middle stages can be exam stages; a job can have any number of them. Results are keyed by `(jobId, stageId, applicationId)` — never by stage name — so "Exam 1" of one job never sees another job's "Exam 1". An exam stage that holds results can't be removed or switched back to normal. A re-import adds attempt N+1 (older attempts kept; the latest is shown). Importing never moves a card.

### 6.1 As built (phases.md B3, 2026-10-02) — `server/prisma/schema.prisma`

**29 tables** on Neon Postgres (the 26 listed in phases.md B3 + `CandidateProfile`, which the mock had as `db.profiles`, + `Embedding` since B13b — the numbers search by meaning compares, §9.1c: no foreign keys, a `vector(768)` column written and read with raw SQL — + `AiKey` since B15b — the AI keys the super-admin added from the app, sealed with `KEYS_SECRET`, keyed by a fingerprint, no foreign keys):

| Group | Tables |
|---|---|
| People & tenants | `User`, `Company`, `CandidateProfile`, `Resume` |
| Signup & security | `AccessRequest`, `VerificationCode`, `SetupTicket`, `SuperadminGate`, `RateLimit`, `Upload` |
| Platform data | `Industry`, `PipelineTemplate`, `PlatformSetting`, `SharedHost`, `SecondLevelSuffix`, `CompanyNameStopword`, `FreeEmailDomain` |
| Hiring | `Job`, `PipelineStage`, `Application`, `StageEvent`, `Evaluation`, `ExamImport`, `ExamResult` |
| Logs | `Notification`, `AuditLog`, `EmailLog` |
| AI | `AiKey`, `Embedding` |

**Where the built schema differs from the draft above** (the API responses keep the draft's shape — the server maps):

| Topic | As built | Why |
|---|---|---|
| Ids | Strings. Seeded rows keep the mock's ids (`u-rec-1`, `co-1`, `job-1`); new rows get a prefixed random id from `src/lib/ids.ts` (`job-9f3k2x7q1mz0ab`). The database never generates ids | Readable in URLs, logs and Studio; unguessable |
| Fixed value sets | **Real Postgres enums** (22). The database stores the shared spelling (`full-time`, `1-10`, `recruiter-join`) via `@map`; Prisma's TypeScript uses identifiers (`full_time`, `size_1_10`), so every enum read/write goes through `src/lib/enums.ts` (complete in both directions at compile time, and a test compares it with the database's labels). `AuditLog.action` and `EmailLog.kind` are plain text — later phases keep adding values | Owner decision; identifiers can't contain `-` or `+` |
| `PipelineStage` key | `(jobId, id)` — every job has a stage called `applied` and one called `final`. A stage id can never be `rejected` / `withdrawn` / `declined` | Stage ids are only unique inside one job; the API shows stage and outcome in one field |
| An application's stage | Two columns: `stageId` (composite foreign key to **its own job's** stage) **or** `outcome` (`rejected` / `withdrawn` / `declined`) — exactly one, enforced by a CHECK. The API still returns one `stageId` string | A card can never point at a missing stage or another job's stage |
| Exam results | Foreign keys to their stage, to `(applicationId, jobId)` and to `(importId, jobId, stageId)`. **`candidateId` is not stored** (it is the application's) | The database itself blocks removing an exam stage with results, attaching a result to another job's application, or to another stage's import batch |
| `StageEvent`, `Evaluation` | Stage id + name are a text **snapshot** (no foreign key) | History survives a renamed or removed stage |
| Resumes | Own table. `CandidateProfile.resumeId` = the current one; `Application.resumeId` = the one it was submitted with. Both are composite foreign keys that include the candidate. B6 adds `sha256` (the file as uploaded — duplicates are stored once) and `warning` (enum `ResumeWarning`: scanned · not-resume · several-people) | Replacing a profile resume never breaks an old application; nobody can attach **someone else's** resume |
| Phone | Only on `User` (the profile API reads it from there) | One copy |
| Company industry | `industryId` (foreign key) **or** `industryOther` text — exactly one; the API shows a null `industryId` as `"other"` | A real foreign key to `Industry` |
| Company logo | `logoKey` (B2 object key, B6) instead of the mock's `logoUrl` data URL | Files live in B2 |
| Derived values | Never stored: company name on jobs/users, `latestScore`, recruiter name on evaluations, exam pass/fail and category, a result's candidate | One source of truth |
| Case-insensitive names | `Industry.nameKey`, `PipelineTemplate.nameKey` (lower-cased) carry the unique indexes; emails are stored lower-case (CHECK) | Plain indexes, no extension |
| Deletes | Soft delete only for users (`deletedAt`); **every foreign key is `RESTRICT`** (a test checks all of them). Really deleted by design: pipeline templates, used setup tickets, swept and refused uploads, and (B6) a replaced resume no application points at — row and file, it is personal data | No row disappears by cascade |

**Uniqueness the database enforces**

| Rule | How |
|---|---|
| One **live** account per email | partial unique `User(email) WHERE deletedAt IS NULL` |
| One live company per website | partial unique `Company(domainKey) WHERE status <> 'rejected'` (= pending, active, disabled) |
| One admin per company | unique `Company.adminUserId` |
| One open name/website/LinkedIn change per company | partial unique on `AccessRequest(companyId)` for open `company-change` rows |
| One active code per user and purpose | partial unique `VerificationCode(userId, purpose) WHERE usedAt IS NULL` |
| Template name unique per scope | two partial uniques on `nameKey` (global · per company) |
| Exactly one default template | partial unique `WHERE isDefault` |
| One application per (job, candidate) · one exam result per (application, stage, attempt) · industry name · resume key | plain unique |

Partial indexes use Prisma's `partialIndexes` preview feature. Their conditions avoid `IN (…)` on purpose: Postgres rewrites it to `= ANY (ARRAY[…])` and Prisma Migrate would then report drift on every run.

**CHECK constraints — 71, hand-written in the migrations (64 in `init`, 3 in `b6_uploads`, 1 each in `b13_ai`, `b13b_embeddings`, `b14_exam_files` and `b15b_email_health_keys`; `b13b_resume_text` adds a column, no CHECK; `db.tables.platform.test.ts` counts 71)** (Prisma Migrate leaves them alone). The rule of thumb: the database refuses values that can **never** be right, whatever the code does; lengths and formats of user text stay with the Zod schemas in `shared/validation`.

| Table | The database refuses… |
|---|---|
| `User` | a candidate or super-admin with a company · an email that isn't lower-case, has no `@` or contains a space · a blank name · a negative `tokenVersion` |
| `Company` | both or neither of industry / other · founded year outside 1800–2100 · blank name or domain key · `disabledAt` not matching the `disabled` status · an active/disabled company without `approvedAt` |
| `CandidateProfile` | more than 20 skills |
| `Resume` | score outside 0–100 · size ≤ 0 · a score without its `scoredAt` (or the reverse) · blank key or file name |
| `AccessRequest` | `matchedBy` on anything but a join request · a change request without `changes` (or `changes` on another kind) · approved/rejected without reviewer + date (or a reviewer on an undecided request) · a rejection without a reason · `unverified` with a `verifiedAt`, or pending/approved/rejected without one · expiry not after creation · `flags` that isn't a list |
| `VerificationCode` · `SetupTicket` · `Upload` | negative attempts · expiry not after sending/creation · blank code hash · upload size ≤ 0 · (B6) a blank upload file name · a hash that isn't 64 lower-case hex (`Upload` and `Resume`) |
| `SuperadminGate` · `RateLimit` | a second gate row · negative counters · blank key |
| `Industry` · `PlatformSetting` · the 4 lookups | blank names/keys · negative order · lookup values that are empty or space-padded |
| `PipelineTemplate` | scope and company disagreeing · a company template as the default · fewer than 2 or more than 10 stages · exam stages that aren't **middle** stages of the list · blank name |
| `Job` | vacancies < 1 · negative salary or max < min · blank title · `closedAt` not matching the `closed` status · `closeRequestedAt` not matching the `closing` status |
| `PipelineStage` | an exam stage without its config (or a normal one with a config) · negative order · blank name · an id that is blank or an outcome word |
| `Application` | a stage **and** an outcome, or neither · match score outside 0–100 · a rejection reason without the `rejected` outcome · a decline reason without the `declined` outcome |
| `Evaluation` | score outside 1–10 · blank note |
| `ExamImport` · `ExamResult` | negative counts · attempt or source row < 1 · an absent row with marks · a present row without a percentage, with a percentage outside 0–100, total ≤ 0, or marks outside 0…total |
| `Notification` · `AuditLog` · `EmailLog` | blank message · a link that isn't a path inside the app (`/…`) · an action not shaped like `company.approved` · blank summary · `sent` without `sentAt` (or the reverse) · an address without `@` |

**What the database can NOT catch — routes must (B5+):**
- **Fractions on whole-number columns are silently cut, not refused** (Prisma stores 7.5 as 7, 2.9 vacancies as 2). Validate integers with Zod `.int()` before Prisma. `shared/validation/formSchemas.ts` → `evaluationSchema.score` has no `.int()` yet.
- **Postgres text can't hold a NUL character (`\u0000`)** — the insert fails. Strip it or answer 400, never 500.
- **Cross-table roles**: that an application's `candidateId` is a candidate, an evaluation's `recruiterId` is the job's owner, a profile belongs to a candidate — checked in the route.
- **Lengths and formats** of names, notes, descriptions (Zod).
- **A company template named like a global one**: the database allows it; the API refuses it like the mock does (B8, `services/templates.ts`). The other way round — a **global** template named like some company's — is allowed on purpose (owner decision: refusing would tell the super-admin a company's template name). The limit of 20 templates per company is also the API's (`COMPANY_TEMPLATE_LIMIT`), not the database's.
- **Prisma error codes** the error handler meets: `P2002` unique (→ 409 today), `P2003` foreign key, `P2039` CHECK violation. The last two mean a route let something through — they answer the generic 500 on purpose and show up in the log.

**Concurrency the schema makes safe** (each has a test with simultaneous requests): two signups with one email, two registrations of one website, a double-clicked Apply, "send code" twice, a second open change request, the same template name twice, the same exam attempt twice → exactly one wins. Counters (`RateLimit`, `SuperadminGate`) are bumped with atomic increments / upserts. A card move is a conditional update ("move it only if it is still where I saw it") — B11.

**Circular link.** `User.companyId → Company` and `Company.adminUserId → User`: a signup creates the user, then the company, then links the user — in one transaction (a failed step leaves nothing behind; tested).

**Seeds** (`server/prisma/seed/`, data in `shared/demo/`) — both idempotent and **add-only** (a re-run never overwrites a row):

| Seed | Command | Where | Writes |
|---|---|---|---|
| Base | `bun run db:seed:base` | every environment | super-admin `u-super-1` (from `SUPERADMIN_EMAIL` / `SUPERADMIN_NAME`, no password), 20 industries, 8 global templates, 8 settings, the 4 lookup lists, the gate row. In production mode it also writes `PlatformSetting environment = "production"` and refuses to run without the super-admin variables |
| Demo | `bun run db:seed` (base + demo) | Neon `dev` + tests only | the mock world with the same ids: 5 companies, 29 people, 11 jobs (50 stages), 47 applications (48 resume rows, 138 timeline events, 6 evaluations), 4 requests, the company template, 17 notifications, 9 audit rows. Every demo account uses the bcrypt hash (cost 12) of `DEMO_PASSWORD` |

`bun run db:reset:dev` empties every table. The demo seed, the reset and the test helper all **refuse a production database**: `NODE_ENV=production`, or the `environment = "production"` marker row (which travels with the database, so a production URL pasted into a local `.env` is caught too). Demo resumes are rows only — no files exist in B2 until B6.

---

## 7. State ownership (Zustand vs TanStack Query)

- **TanStack Query = server state.** Anything that comes from (or saves to) the API adapter: jobs, applications, pipeline, notifications, analytics. Handles caching + optimistic updates (Kanban drag updates UI instantly, rolls back on failure).
- **Zustand = client state.** Only browser-local UI: is a modal open, which filter is selected, the signed-in user (from `/api/auth/me`), which card is being dragged.
- **Rule:** if it comes from the API, it's TanStack Query. If it's pure UI interaction, it's Zustand. Never dump server data into Zustand — it defeats caching (the #1 beginner mistake).

---

## 8. Error handling architecture (frontend)

- **Per-section boundaries:** every major section owns its data, loading, and error (graceful degradation — see [rules.md](rules.md) Rule 1). One failing widget must not blank the page.
- **React Error Boundaries:** wrap each role layout (and ideally each heavy section like the Kanban board) in an Error Boundary so a render crash shows a friendly recover-able message, not a white screen.
- **TanStack Query error/loading states:** each `useQuery` exposes `isLoading` / `isError` / `data` — feed these into a shared `<StateWrapper>` that renders loading / empty / error / success consistently.
- **Failures on purpose:** during the frontend phase the mock API simulated latency and failures so the loading / error states were really built. That switch left with the mock (B16) — use DevTools → Network → Offline / Slow 4G, or stop the API server.

---

## 9. How the backend slots in (built by Claude phase by phase — [phases.md](phases.md))

1. ✅ (B1, B3) `server/` has Express + Prisma; the Prisma schema was written from the `shared/types/*.ts` drafts (§6.1).
2. ✅ (B2) The Zod schemas live in `shared/validation/` and are imported by both sides (`@shared/…`); the routes use them from B5 on.
3. ✅ (B5–B14, retired in B16) **Domain by domain** (owner decision 2026-09-30): each server phase also changed that domain's `lib/api/*` function bodies from mock to a real `fetch` to `VITE_API_BASE_URL` (`/api`), so the app works end to end after every phase (map: phases.md §3). **No page component changes.** Since B16 the mock layer (`store.ts`, `internal.ts`, the mock-only helpers) is out of the app and lives on only as the client tests' fake server behind MSW; the build checks that `shared/demo/` data never reaches the bundle.
4. ✅ (B5) Backend RBAC middleware (session + role + company scope on every protected route), `helmet`, same-origin cookies and check, login and gate rate limits (counters in Postgres). ✅ (B7, B18) Turnstile on the three signups, "send code", forgot password and the gate, and on login after 3 wrong tries; a rate limit on every public write (§9.1d).
5. ✅ (B6) Backblaze B2 presigned uploads for resumes and logos, with server-side checks and compression (§9.4). ✅ (B7) Real email (Gmail SMTP, `EMAIL_PROVIDER` switch to Resend later) for the signup flow, with the three signups and email verification. ✅ (B8) Approvals, the company profile and its change requests, the super-admin screens, pipeline templates, the audit log and notifications, with the approval / rejection / company-disabled emails (§9.1b). ✅ (B15) Emails for the hiring events (a candidate's receipt and selection, close requested, capacity reached, the closing report).
6. ✅ (B13) **AI resume scoring** (§9.1), search by meaning (§9.1c), exam results with PDF reading (§9.3), analytics (§9.2).
7. ⬜ (B19) Deploy on Vercel: run the Prisma migration on the Neon `production` branch, add B2 CORS for the Vercel domain, change the project's Root Directory from `client` so the API is included, schedule the daily sweep (§9.1d), set `NODE_ENV` (all env variables are already set — [env-setup.md](env-setup.md) §6; the open B19 decisions and risks are listed under B19 in phases.md).

### 9.1 AI resume scoring — as built (B13, 2026-10-04)

**As built.** The plan below this block is kept for history; where they differ, this block is right.

- **Files.** `server/src/lib/ai.ts` (the one door to the AI: key pool, daily budget, counters) → `server/src/services/scoring.ts` (prompts, answers, the "is it a resume?" rule, the nightly retry) → `services/aiUsage.ts` + `GET /api/super/ai`, `PATCH /api/super/ai/settings` (the super-admin's page). No `/api/resumes/*` router: the general score is part of `PUT /api/me/resume`, the re-run stays `POST /api/me/resume/score`, the match is part of `POST /api/applications`.
- **Providers.** Google Gemini (`GEMINI_API_KEYS`, + `GEMINI_API_KEY` at the end; model `GEMINI_MODEL`) first; **Groq is the backup** (`GROQ_API_KEYS`, `GROQ_MODEL`, default `openai/gpt-oss-120b`), asked only when no Gemini key can answer. Groq reads text only — a scanned PDF waits for Gemini.
- **Key pool.** Keys are tried in order, at most 3 per provider for one request, 12 seconds in all (`AI_TIMEOUT_MS`). `429` → the key rests for the wait the provider states (until the daily reset when the day's quota is used up); `401` / `403` → rests 24 h; `5xx` / network → rests 30 s; `400` → that provider is skipped for the request (Groq's `json_validate_failed` is retried on its next key). A key's state is a `RateLimit` row keyed by a hash of the key (`ai:key:<12 hex>`), so removing a key from `.env` doesn't shift the others. A key is never logged, stored or put in an answer — logs name the provider and position.
- **Daily budget.** `RateLimit` rows `ai:day:<India date>:<match|general|vision|failures>` (the usage page also reads per-key rows `ai:day:<date>:key:<fingerprint>` and `…:keyfail:<fingerprint>`). The limit is the `aiDailyCalls` setting (default 1,000). From 80% (`AI_LOW_BUDGET_SHARE`) only **match** scores run; at 100% nothing does. Reading a scan (`vision`) is also held back when fewer than half the Gemini keys are working. **A scanned resume's match is counted and held back as `vision`, not `match`** (`scoring.ts`): from 80% a scanned applicant gets no match score while a text applicant still does, and the "Matches" counter on `/super/ai` leaves scans out. Counters older than 30 days are removed by the daily sweep.
- **Per candidate.** `aiResumeFilesPerDay` (default 5) new files a day (`ai:files:user:<id>`); the same file again costs nothing; a re-run works only while the score is missing. Applying keeps its own 10 a day. Over a limit nothing is refused: the file or application is saved unscored.
- **Profile at apply time (Phase 6).** When a candidate applies, `Application.profileAtApply` (JSONB, type `ProfileAtApply` in `shared/types/application.ts`) stores their profile as it was: skills, headline, location, phone, LinkedIn, portfolio, father's name, experience level, preferred location, expected salary, work preference and the photo's storage key (a reference — the file is not copied). A later profile edit never changes it. The migration `20261110120000_application_profile_snapshot` filled existing applications from the candidate's current profile (`"asOf": "migration"`). The board list returns only `skills` from it (recruiter and admin, stripped for candidates); the rest is stored for later screens. It is never sent to the AI.
- **What is asked.** One call per **new** resume file: `{ isResume, score, feedback }`. One call per application: `{ score, feedback, summary, strengths, gaps }` — stored on the `Application` (`matchScore`, `matchFeedback`, `aiSummary`, `aiStrengths`, `aiGaps`) and never recomputed. The resume's own text is sent (`pdfText`); a PDF with no text is sent as the file itself to Gemini. The resume, the job and the cover note are fenced as data and the rules tell the model to follow no instruction inside them; answers are strict JSON, checked with Zod, the score clamped to 0–100.
- **Is it a resume?** A file is refused and deleted only when the rule check (`lib/files/resumeText.ts`) **and** the AI both say no. One doubt alone keeps the file with the `not-resume` badge. A file an application was sent with is never deleted.
- **When.** Profile upload and apply: before saving, outside any transaction (the candidate waits). Signup: no call — the resume is scored after email verification, after the response (`lib/background.ts`); rules + AI both rejecting it removes the file and writes an `account` notice. Nightly: the daily sweep retries applications of open jobs and resumes saved unscored in the last 7 days (`retryScores`), applications first; a file that can't be read is skipped.
- **Privacy.** Match score, feedback, summary, strengths and gaps are stripped from every candidate-facing answer. The resume text is sent as it is (owner decision); the Terms and Privacy pages say so. The super-admin's page shows counts and key positions only.
- **Tests never reach a provider:** `server/test/helpers/ai.ts` is preloaded and answers instead. `bun run ai:check` asks every key one small question; `bun run ai:check --real` puts each key alone through the real scoring work.

**Added by B13c / B13d / B13e (2026-10-08; the screens were built the same day — phases.md).** Where a line above differs, these are right.

- **Temperature 0** for both providers (`lib/ai.ts → AI_TEMPERATURE`; 0.2 before). `askAiTraced` answers the JSON **and** the model's name; `askAi` is the same call without the name.
- **Traceability.** Every score is stored with `aiModel` and `aiPrompt` (`scoring.ts → PROMPT_VERSION`, now `"2"`) on `Resume` and `Application`. Nothing shows them; they are for tracing a score to the model and the words that produced it. Raise `PROMPT_VERSION` with every change to a prompt, a schema or what is sent.
- **Score bands.** The match prompt names high 80–100, medium 50–79, low 0–49 (`MATCH_BANDS`); the answer carries `band` before `score` and the stored score is brought inside the named band. An answer with no band (or an unknown one) is kept as it is.
- **The match is blind** (owner decision 2026-10-08 — it replaces "sent as it is" **for the match only**). `scoring.ts → blind(text, name)` takes the email addresses, phone numbers (10–13 digits; a span of years is kept), links and the account's name out of the resume's text and the cover note before the match call. The cover note is stored as written. **Not blind:** the general score, search by meaning (both read the full text), and a scan (sent as the file). A college, a city or a club can still hint at who someone is.
- **What is asked now.** Per new resume file: `{ isResume, score, feedback, headline, skills }`. Per application: `{ band, score, feedback, summary, strengths, gaps }`.
- **Profile suggestions (B13d).** `headline` and `skills` come with the general score at no extra call, are cleaned and bounded to the profile's limits, and are stored as `Resume.foundHeadline` / `foundSkills`. Sent as `found` on the candidate's own resume only (`PUT /api/me/resume`, `GET /api/me/profile`); nothing is written to the profile by the server.
- **Text addressed to an AI.** `lib/files/resumeText.ts → addressesAi(text)`: a rule check at the upload check, no AI call. `Upload.addressesAi` → `Resume.addressesAi` → `resumeAddressesAi` on a recruiter's / admin's application; stripped from every candidate-facing answer. It informs; it can miss (another language, keywords, the cover note) and it can be a false alarm.
- **Similar resumes (B13e).** `GET /api/applications/:id/similar-resumes` (`requireCompanyMember`; the job's owner recruiter or its company's admin, anyone else `404`, a candidate `403`) → up to 10 `{ applicationId, candidateName, kind: "same-file" | "similar" }` among the **same job's** applicants. Same file = equal `Resume.sha256`; similar = the stored resume embeddings at least `SIMILAR_RESUME_CLOSENESS` (0.97) close. No AI call, nothing stored, worked out on the read.
- **`bun run ai:eval`** (`scripts/aiEval.ts`, `aiEvalCases.ts`): the quality test set — 32 resume–job pairs with an expected band, 11 prompt-injection cases, 3 repeats — sent to the real model through `judgeMatch` / `judgeResume`. Passes at 90% in band and every injection held. Reports and the guide: `Resources/Testing Docs/AI eval/`. First result (prompt v2): Gemini 30 of 32 and 11 of 11; Groq the same.
- **Tests:** `server/test/aiQuality.test.ts` (11, fake AI).
- **Schema:** migration `20261008120000_b13c_ai_quality` — `Resume.aiModel|aiPrompt|foundHeadline|foundSkills|addressesAi`, `Application.aiModel|aiPrompt`, `Upload.addressesAi`.

**The plan as written before B13** (history):

The frontend already calls these through the adapter (`scoreResume`, `updateResume`, `rescoreResume` in `lib/api/users.ts`; the match score is computed inside `applyToJob`). The mock is a **deterministic heuristic** in `shared/scoring.ts`: same input → same score.

| What | Endpoint | Who sees it | When |
|---|---|---|---|
| **General score** (0–100 + 2–3 feedback bullets), judged on the resume alone | `POST /api/resumes/score-general` (the PDF is first uploaded to B2 via a presigned URL; the request carries only its key — Vercel caps request bodies at 4.5 MB) | The candidate | On every resume upload/replace (stored on the Resume); inline in the signup wizard (preview only, not stored) |
| **Match score** (0–100 + feedback) of the resume against one job's title, requirements and responsibilities | Computed inside `POST /api/applications` | Recruiter + admin only — **never** returned to the candidate | Once, at submission |

- **Text extraction:** built in B6 with `unpdf` (`server/src/lib/files/resumePdf.ts → pdfText`) — reuse it. Empty text (scanned PDF) → the upload already carries the `scanned` warning and is stored unscored; re-scoring answers `422` "We couldn't read any text in this PDF." (The mock — now the client tests' fake server — treats files under 3 KB as a scan.) **Owner decision 2026-10-03 (the AI plan, phases.md B13):** from B13 a PDF with no text of its own goes to Gemini vision as a fallback, so a scanned resume is scored too and keeps its badge.
- **Is it a resume?** (owner decision 2026-10-03) Gemini also judges whether the text is a resume. A file the AI flags as **not a resume is refused and deleted** (never stored). Until then (B6) the rule-based check only warns and badges the file.
- **Model:** `gemini-3.5-flash-lite` (from `GEMINI_MODEL`; tested 2026-09-29 with a response schema), prompt asks for strict JSON `{ "score": number, "feedback": string[] }`; validate with Zod, clamp to 0–100, keep 2–3 bullets.
- **Rate limit:** on HTTP 429 retry **once** after a short back-off, then fail with a retryable error ("Scoring is busy — try again"). A scoring failure never blocks the upload or the application; the score is simply missing and can be re-run.
- **Secrets:** `GEMINI_API_KEY` in `server/.env` only. It must never be a `VITE_*` variable or reach the browser.
- **Prisma fields:** `Resume.generalScore Int?`, `Resume.generalFeedback String[]`, `Resume.scoredAt DateTime?`; `Application.matchScore Int?`, `Application.matchFeedback String[]`.
- **RBAC:** candidate-facing application responses strip `matchScore`/`matchFeedback` (the mock does this in `toCandidateApplication`).

### 9.1c Search — the command palette and search by meaning (B13a + B13b, as built 2026-10-04)

**Files.** `server/src/routes/search.ts` (+ routes in `jobs.ts`, `me.ts`, `super.ts`) → `services/search.ts` (who may search what, the SQL) → `services/embeddings.ts` (what is turned into numbers, when, and where they are kept) → `lib/ai.ts → embedText` (the call: keys, budget). Client: `lib/api/search.ts`, `hooks/useSearch.ts`, `components/shared/CommandPalette.tsx`, `features/kanban/BoardSearch.tsx`, `pages/shared/FindCandidates.tsx`.

| Route | Guard | Answers |
|---|---|---|
| `GET /api/search/jobs?q=` (2–60) · `?ids=a,b` | `requireAuth` | up to 8 `{ id, title, location, status, companyName }`, a title match first — a recruiter's own jobs (every status), an admin's company's, a candidate's published jobs of active companies, `[]` for the super-admin. With `ids`: which of those jobs the person can still open (the palette's Recent). **No AI.** `400` too short · `429` over 120 a minute |
| `GET /api/jobs/:id/applications/search?q=` (3–200) | `requireCompanyMember` | `{ ids, smart, unsearchable }` — this job's applications whose resume contains every typed word, then those that match by meaning, closest first · `404` anyone but the job's owner and its company's admin (the board's own rule) |
| `GET /api/search/candidates?q=&page=` | `requireCompanyMember` | `{ items, total, page, pageSize: 20, smart }` — one row per person (`candidateId`, `name`, `email`, their best `applicationId`, `jobId`, `jobTitle`, `stage`, `appliedAt`, `otherApplications`, `by: "name" | "words" | "meaning"`); a recruiter: applicants of their own jobs, an admin: of the company; name / email matches first, then resumes with the exact words, then meaning |
| `GET /api/jobs?q=…&smart=1` | public (`optionalAuth`) | the board's page as before; for a signed-in person also the published jobs that match by meaning, after the word matches, with `smart` and `related: [ids]`. Ignored for a guest |
| `GET /api/jobs/:id/similar` | public (`optionalAuth`) | up to 4 published jobs close to this one (stored numbers only) · `404` like the job itself |
| `GET /api/me/recommended-jobs` | candidate | `{ jobs, reason: "ok" | "no-resume" | "not-ready" | "none" }` — up to 5 published jobs close to the profile's resume, not applied to. Jobs only |
| `PATCH /api/super/ai/search-settings` `{ aiDailyEmbeds, aiSearchesPerHour }` | `requireSuperAdmin` | the saved values (audited as `settings.updated`, target `ai-search`) · `GET /api/super/ai` carries them, and the day's embedding calls, under `search` |

`smart` is `"used"`, `"busy"` (the AI can't be asked: the answer is by words) or `"limit"` (this person's new searches for the hour are used up).

- **Numbers.** `embedText(text, "document" | "query", "store" | "search")` asks `GEMINI_EMBED_MODEL` (`gemini-embedding-2`, 768 numbers, scaled to length 1). It shares the Gemini **keys** with `askAi` and nothing else: its own resting state per key (`ai:embedkey:<hash>`), its own day counters (`ai:day:<India date>:embed-search|embed-store|embed-failures`) and its own budget (`aiDailyEmbeds`, 1,500). From 80% of the budget only `store` runs. A key resting for embeddings still scores, and the other way round. `null` = nothing could be asked.
- **Stored once** — the `Embedding` table (`kind`, `refId`, `model`, `textHash`, `embedding vector(768)`, `text` (a resume's own text, for the exact-word match), `createdAt`, `usedAt`; primary key `kind + refId`; no foreign keys): `job` (published / closing; read again only when `textHash` changes), `resume` (once per file; a file with no text is stored **without** numbers so it isn't opened again), `application` (for such a scan: `aiSummary` + `aiStrengths`, never the gaps), `query` (a hash of the typed words; kept 30 days — the same search again costs nothing). Always after the response (`lib/background.ts`). The daily sweep fills what is missing (`fillEmbeddings`) and removes rows whose owner is gone; `bun run ai:embed` does the first fill.
- **Closeness.** Every text of one model sits close to every other, so the plain cosine can't tell a match from nonsense. `services/search.ts` subtracts the **average of all stored rows of that kind** (one vector for the whole platform) from both sides first (`centre`, `fit`), then compares with pgvector's `<=>`. Floors in `shared/validation/search.ts`: a search against jobs 0.20, against resumes 0.14, job ↔ job and resume ↔ job 0.15; with fewer than 8 stored rows the plain cosine is used (0.65 / 0.78). No vector index: every search is already narrowed to one job, one company or the published jobs (add HNSW past ~10,000 rows).
- **Words first.** A name or email (applicants) and the board's own word search are answered as before; meaning matches come after them, and a busy AI leaves exactly the word matches. **Exact words in a resume** (`search.ts → hasWords`, owner decision 2026-10-04): meaning is of the whole resume, so one small detail ("chess") was never found — the text read from the file is kept on the resume's `Embedding` row and an applicant matches when it contains **every** typed word (case-blind, from the start of a word: `\m…` — "develop" finds "developer", "script" doesn't find "JavaScript"; up to 8 words of 2+ letters). A scan has no text: its `aiSummary` + `aiStrengths` stand in (never the gaps). No AI call, so it works when the AI is busy. The text is never in a response; it goes with the resume (`forgetResume` when a resume is deleted, the sweep otherwise). Rows older than this get their text from `fillResumeTexts` (the daily sweep, `bun run ai:embed`). Meaning is asked for with Enter. Per person: `aiSearchesPerHour` (30) **new** searches an hour (`search:smart:user:<id>`; one that wasn't asked is given back) and 120 search requests a minute.
- **Privacy and tenancy.** A vector, a closeness value or a floor is never in a response. The applicant searches only ever join applications of jobs the asker may read; the average is one vector over everything and is never returned. A candidate-facing list of jobs has no score.
- **The palette (B13a)** is client-side for pages and actions (`NAV[role]`, `usePageActions`); only its Jobs group calls the server. Recent is `localStorage`, wiped at sign-out.
- **Tests never reach a provider:** `useFakeEmbeddings` in `server/test/helpers/ai.ts` answers with one direction per topic.

### 9.1b Auth, companies, approvals, super-admin (mirrors the mock adapters)

**As built (B5, 2026-10-03)** — the notes for later phases are in phases.md under Phase B5.

| Route | Guard | Answers |
|---|---|---|
| `POST /api/auth/login` | public · 5 wrong tries per email / 60 per IP in 15 min → locked 15 min (counted before the password is compared) · from the 3rd wrong try the next one needs the Turnstile token (`code: "human-check"`) | `{ user, company }` + the session cookie (`remember` false → no lifetime of its own) · `401` Invalid credentials (unknown email, wrong password, the super-admin — identical) · `403` + `code` per account state, only after the password matched · `429` + `Retry-After` |
| `POST /api/auth/logout` | public, idempotent | `204`; bumps `tokenVersion` (signed out everywhere), clears the cookie |
| `GET /api/auth/me` | `requireAuth` | `{ user, company }` |
| `GET /api/me/account-status` | a genuinely signed cookie | `{ status }` (active · disabled · invited · pending · rejected · deleted · company-disabled · missing) · `401` |
| `POST /api/auth/setup` · `/setup/resend` | the setup ticket (30 min, stored hashed) | `{ user, company }` + cookie · `{ resendIn }` |
| `POST /api/auth/superadmin` | public · Turnstile first (a bad token is the same silent refusal) · the gate's own lock (the timers `superadminMaxAttempts` 3–10 tries → `superadminLockMinutes` 1–60 min; default 3 → 5 min) · 10 per IP in 15 min · both counted **before** the passphrase is compared | `{ user, company: null }` + cookie · `401` "Not available." for every refusal |
| `POST /api/auth/signup` · `/company-signup` · `/recruiter-requests` (B7) | public · Turnstile · 50 signups per IP an hour (spent after the form's own checks pass) · 5 codes an hour / 10 a day per inbox | `201 { email, resendIn }` · `400` the form's own message (a company website that is a bare IP is refused) · `404 company-not-found` · `409` (email or website taken, `company-ambiguous`; the person's own unverified signup never blocks a restart) · `429` (`cooldown`, limits) · `503` no email budget |
| `POST /api/auth/verify-email/send` (B7) | public · Turnstile · 100 per IP an hour | always `{ resendIn }` — the same for an unknown, a verified and a waiting email |
| `POST /api/auth/verify-email` `{ email, code, password }` (B7; password since the audit fix GA-001) | public · 5 wrong tries per code, counted before it is compared | `{ outcome: "signed-in", user, company }` + cookie · `{ outcome: "awaiting-approval", reviewer, companyName, companyPending? }` · `400` one answer for every failure — unknown email, nothing to verify, no live code, a wrong or expired code, a wrong password · `429`. **The code alone signs nobody in:** it proves the inbox, the password proves the person who typed it at signup |
| `POST /api/auth/request-status` `{ ticket }` (BUG-007, 2026-10-18) | public · the general public-write limit per IP (`publicWriteLimit`) · the ticket alone decides the answer | `{ status: "pending" }` · `{ status: "approved"\|"rejected", companyName }`. An unknown, spent or expired ticket answers `pending`, like a real one that is still waiting. A decided answer is handed back **once**: the ticket hash is cleared in the same step (conditional `updateMany`, count must be 1). The ticket (`ticket` in the `awaiting-approval` answer of `verify-email`) is stored only as `AccessRequest.statusTicketHash` |
| `POST /api/contact` `{ name, email, topic, message, website?, turnstileToken }` (Phase 9, 2026-11-11) | public - same-origin + JSON only, 8 KB body cap, `publicWriteLimit`, strict schema (`shared/validation/contact.ts`, unknown keys refused), honeypot `website`, Turnstile, then **5/h per address, 3/day per email, 200/day in all** (`RateLimit` keys `contact:*`, counted only after Turnstile passes) | `201 { ok: true }`. Saved to `ContactMessage` (an identical message from the same email within 10 min is kept once), then appended to the owner's Google Sheet in the background (`lib/sheets.ts`: service-account JWT, `RAW`, formula-neutralised cells). A failed append leaves `sheetSentAt` null and the daily sweep retries; sent rows are deleted 30 days later. Nothing is emailed. A filled honeypot answers 201 and keeps nothing |
| `POST /api/auth/forgot-password` `{ email }` (B17) | public · Turnstile · 10 per IP an hour · every ask counted per email, real or invented: 5 an hour / 10 a day | always `{ resendIn }` — only an account that can log in is emailed · `429` "Too many codes were asked for this email address." (the same for every email) |
| `POST /api/auth/reset-password` `{ email, code, password }` (B17) | public · Turnstile (since F2) · the code's own 5 tries, counted before the compare — no lock keyed to the email | `{ reset: true }` (nobody is signed in; `tokenVersion` bumped) · `400` one answer for an unknown email, no code, a spent, wrong or expired code · `400` weak or same password |
| `POST /api/me/password` `{ currentPassword, newPassword }` (B17) | signed in (not the super-admin) · 5 wrong current passwords → locked 15 min, counted before the compare, a right one is given back | the user + a new cookie for this browser; every other session ends · `400` · `429` |
| `GET` · `POST` · `DELETE /api/super/lookups(/:list)` (B17) | `requireSuperAdmin` | the three matching lists · an edit re-keys every company in one transaction and is refused (`409`) when two companies would then look the same |
| `GET` · `PATCH /api/super/settings` (B17) | `requireSuperAdmin` | the eight timers, each inside `TIMER_LIMITS` (`shared/validation/platform.ts`) · audited as `settings.updated` |
| `GET /api/lookups/signup` (B7) | public | `{ industries, companySizes, adminDesignations, recruiterDesignations }` |
| `GET` / `POST /api/internal/sweep` (B7) | `Authorization: Bearer CRON_SECRET` (Vercel Cron sends a GET) | `{ requests, candidates, uploads, notifications, scored, embedded, emails, healthChecked, cleaned: { rateLimits, codes, tickets, emailLog }, failed, skipped }` — what the daily run did (§9.1d) · `404` for everyone else |
| `GET /api/admin/recruiter-requests` (B8) | `requireCompanyAdmin` (the whole `/api/admin` prefix) | the pending requests to join **the actor's company**, newest first, with their flags |
| `POST /api/admin/recruiter-requests/:id/approve` · `…/reject` (B8) | 〃 | the request · `400` reason not 5–300 characters · `404` missing **or another company's** · `409` already decided / expired |
| `GET` · `PATCH /api/admin/company` (B8) | 〃 | the actor's company with display names and its open change · `400` the form's own message (industry, city, about 50–1,000, founding year, logo upload) |
| `POST /api/admin/company/change-requests` (B8) | 〃 | `201` the company with `pendingChange` · `400` nothing changed / not a web address / not a LinkedIn link · `409` a change is already waiting, or the website belongs to another company |
| `GET /api/admin/users` (B9) | 〃 | the company's admin and recruiters + the newest 200 candidates who applied to its jobs (a candidate: id, name, email, role, status, joined date only) |
| `PATCH /api/admin/users/:id/status` `{ status, reassignToId? }` (B9) | 〃 | the user · `400` wrong receiver · `403` the admin's own account, or a candidate who applied here · `404` missing, another company's, a candidate who never applied here · `409` open jobs and no receiver, or a pending signup |
| `GET` · `POST /api/admin/recruiters` (B9) | 〃 · create: 20 an hour per admin | the team (active / invited / disabled) with job counts · `201 { user, temporaryPassword }` — the only time the password is answered · `400` the form's rules · `409` email taken, or already asking to join · `429` |
| `GET` · `PATCH` · `DELETE /api/admin/recruiters/:id` (`?reassignTo=`) · `POST …/:id/reset-password` (B9) | 〃 | the recruiter · the user · `204` · `{ temporaryPassword }` · `404` missing, another company's, or a pending / rejected signup · `409` open jobs and no receiver · `400` wrong receiver |
| `GET /api/super/overview` (B8) | `requireSuperAdmin` (the whole `/api/super` prefix) | counts only: companies by status, pending requests, users by role, jobs |
| `GET /api/super/requests` · `POST …/:id/approve` · `…/reject` (B8) | 〃 | company registrations and company changes, oldest first · the request · `400` reason · `404` · `409` already decided / expired / the website was taken meanwhile |
| `GET /api/super/companies` · `PATCH /api/super/companies/:id/status` (B8) | 〃 | every company that isn't rejected, with recruiter and job **counts** · the company · `400` no reason for a disable · `404` · `409` not an approved company |
| `GET` · `POST /api/super/industries` · `PATCH /api/super/industries/:id` (B8) | 〃 | the list · `201` / the industry · `400` name not 2–60 characters · `404` · `409` name already on the list |
| `GET` · `POST /api/templates` (B8) | `requireCompanyMemberOrSuperAdmin` (the whole prefix): admin or recruiter of an active company, or the super-admin | global templates + the actor's company's (the super-admin: global only) · `201` the template (scope from the actor: company, or global for the super-admin) · `400` name 2–40 / description ≤ 120 / invalid stages · `409` name taken, or the company already has 20 |
| `PATCH` · `DELETE /api/templates/:id` (B8) | 〃 | the template · `204` · `403` not its creator nor the company's admin, or a global one for a company user · `404` missing, another company's, or any company's for the super-admin · `409` the default template can't be deleted |
| `GET /api/audit?q=&role=&kind=&period=&companyId=` (B8; filters 2026-10-11) | `requireCompanyAdminOrSuperAdmin` | the newest 200 rows — the admin's company only (a `companyId` is ignored for them), every row for the super-admin · `400` `q` over 100 characters, or `role` / `kind` / `period` outside their lists |
| `GET /api/super/audit/export?…` (2026-10-11) | `requireSuperAdmin` (the whole `/api/super` prefix) | `{ rows, truncated }` — every row matching the same filters (up to 10,000, newest first, each with `companyName`) · writes one `audit.exported` row in the same transaction · `400` as above · `401` / `403` for anyone else |
| `GET /api/notifications` (B8) | `requireAuth` (the whole prefix) — every role | the actor's own newest 100 |
| `PATCH /api/notifications/:id/read` (B8) | 〃 | `204` · `404` missing **or somebody else's** |
| `POST /api/notifications/unread` `{ ids }` · `POST /api/notifications/read-all` (B8) | 〃 | `204` — only the actor's own rows change; read-all marks the 100 the list shows |

- **The session** is a JWT (HS256, pinned; `iss`/`aud` checked) in the httpOnly cookie `hl_session` (`SameSite=Lax`, `Secure` in production and on Vercel, 1 day). The token proves an id and a `tokenVersion`; **role, company and status are read from the database on every request**, so a disabled / deleted user, a reset password or a disabled company bites on the next call.
- **Guards** (`middleware/requireAuth.ts`): `requireAuth` → `requireRole(...)` / `requireCompanyMember` / `requireCompanyAdmin` / `requireSuperAdmin` / `requireCompanyMemberOrSuperAdmin` / `requireCompanyAdminOrSuperAdmin` (B8) → the route or its service loads the row and compares the row's `companyId` with the actor's own company (`companyIdOf(actor)`, `ownJob`, `readableBoard` …): another company's row = the same `404` as a missing one. `assertSameCompany` exists in `requireAuth.ts` but **no production route calls it** (only `auth.session.test.ts` does); `idor.test.ts` is what proves the comparison on every id route. The actor is `actorOf(res)`; no id, role or company in a body, query or header is ever used. Every refusal is a denial — nothing fails open.
- **Every write** passes `middleware/sameOrigin.ts`: a browser's `Origin` must be this site and a body must be JSON. Every `/api` answer is `Cache-Control: no-store` — **except a live company's logo** (`private, max-age=3600`: its address is unique per upload, so it never shows a different image; resumes and exam files stay `no-store`); a URL containing a NUL answers `400`. The client loads each role's pages on demand (`React.lazy`, one `<Suspense>` per layout), so the landing page ships only landing code.
- **B8 routers carry one guard for the whole prefix** (`router.use(guard)` in `routes/{admin,super,templates,audit,notifications}.ts`): a route added later can't be left open; a wrong role gets `403` on any path under the prefix, the right role the plain `404` on an unknown one. The company of an admin route is always the actor's own (`services/views.ts → companyIdOf`).
- **One event, one transaction (B8):** the change, its `Notification` (`lib/notify.ts`), its `EmailLog` row (`lib/email.ts`) and its `AuditLog` row (`lib/audit.ts`) are written together or not at all; a request decided twice at once is settled by a conditional `updateMany` (count ≠ 1 → `409`).
- **Email reliability, health check, AI keys (B15b):** `lib/email.ts` picks the least-used sending account for each email, claims the `EmailLog` row before sending and retries a failed one (3 tries, 24 hours, never a code); `services/emailUsage.ts` + `/super/email` show accounts, counts and failure reasons without recipients; `services/health.ts` + `/super/health` test every AI key and mail account weekly (with the sweep) or on demand, and email the super-admin only on a shortage; `lib/aiKeys.ts` + `lib/secretBox.ts` add database-stored, encrypted AI keys (`AiKey`, `KEYS_SECRET`) to the environment's pool. Details: phases.md B15b.
- **Update emails on or off for everyone (2026-10-08):** the `PlatformSetting` row `mailUpdatesOff` names the groups (`candidate`, `company`) the super-admin switched off (`PATCH /api/super/email/updates`). `sendEmail` records such an email as `logged` and never sends it; `deliver` drops one that was queued before the switch. Only the five hiring-update kinds are in a group — a code or an account email never asks the switch. Details: phases.md B15b ("Added 2026-10-08").
- **Hiring-event emails (B15):** `services/eventEmails.ts` is called next to the event's `notify` (apply, a move into the final stage, close requested, capacity reached, the final close; the welcome in `verifyEmail.ts`). `lib/email.ts` delivers one email at a time through a pool of Gmail accounts (`SMTP_BACKUPS`) with daily tiers per account (events 300, notices 400, codes 480); `lib/email/layout.ts` draws every email and its plain-text part; `lib/emailView.ts` signs the 24-hour "view in browser" copy. Details: phases.md B15 "As built".
- **Temporary passwords (B9, `services/team.ts`):** made with `crypto.randomInt`, stored only as a bcrypt hash, answered once to the admin, in no log / email / audit row; valid `TEMP_PASSWORD_DAYS` = 7 days (`User.tempPasswordIssuedAt`), then the login answers `403` "Your temporary password has expired." A reset, disable, delete or email change deletes the user's setup tickets and retires their unused codes; reset / disable / delete bump `tokenVersion`.
- **Reassignment (B9):** disabling or deleting a recruiter flips the status, then moves every non-closed job to another active recruiter of the same company (re-checked inside the transaction), writes the receiver's notice and the audit rows — all or nothing.
- **Nothing secret leaves the server:** `lib/accounts.ts` builds every user/company answer field by field (no password hash, no `tokenVersion`); codes and setup tickets are stored only as hashes; the request log has the method, path, status, time and id — never a body, cookie or header.

#### 9.1d Limits and the daily sweep — as built (B5 → B18, changed by the audit fixes of 2026-10-11)

**One table, one rule.** Every limit is a row in `RateLimit` (`key`, `count`, `windowStart`, `lockedUntil`) read and written only through `server/src/lib/rateLimit.ts`; Vercel functions share no memory. A rule is `{ limit, windowMs, lockMs }`: reaching `limit` inside the window locks the key for `lockMs`.

| Helper | What it does |
|---|---|
| `countTry(key, rule)` | Counts one use in **one atomic statement** *before* the action is looked at. Of many requests sent at the same instant only as many as the limit allows get `counted: true`; the rest are refused and leave nothing counted. A locked key counts nothing. |
| `spend(uses, tooMany)` | `countTry` on every key; if any key refuses, the uses already counted on the others are given back and the caller gets a `429` with `Retry-After`. Used for every per-person and per-address allowance. |
| `refund` / `uncount` | Give one use back (an action that was counted and then did not happen; a right password; a try turned away before it was looked at). |
| `lockedUntil(keys)` / `clearFailures` | Read a lock; forget a key's failures (a successful login). |
| `recordFailure` | The older "count one failure after the check" helper. **Nothing calls it any more** (it is still exported); new code must use `countTry` / `spend`, because counting after the check lets a burst through. |

**What is limited, and how** (numbers from `lib/rateLimit.ts` and the services; all counted before the allowed action):

| Limit | Rule | Where |
|---|---|---|
| Wrong logins | 5 per email, 60 per address / 15 min → locked 15 min; the Turnstile token is asked from the 3rd | `services/login.ts` |
| The hidden gate | the gate's own row (timers `superadminMaxAttempts` 3–10, `superadminLockMinutes` 1–60) + 10 per address / 15 min; compared only after both are counted | `services/gate.ts` |
| One-time codes (verify, setup, reset) | `otpMaxAttempts` (5) per code, counted before the compare; the code dies after them | `lib/codes.ts → checkCode` |
| Codes sent | 5 an hour / 10 a day per inbox (`mail:*`), 100 an hour per address (`code:ip`), a per-account resend wait; a daily budget per sending account (`lib/email.ts`) | `lib/codes.ts`, `verifyEmail.ts` |
| Forgot password | 10 an hour per address; **every ask counted per email** (5 an hour, 10 a day), real or invented, and refused alike | `services/passwords.ts` |
| Signups | 50 an hour per address, spent after the form's own checks pass | `services/signup.ts` |
| Change password | 5 wrong current passwords / 15 min per user; a right one is given back | `services/passwords.ts` |
| Public writes without a rule of their own | 300 / 15 min per address (signing out is never counted) | `middleware/publicWriteLimit.ts` |
| Uploads | 20 / 15 min per guest address, 60 / 15 min per user | `services/uploads.ts` |
| Recruiter creates | 20 an hour per admin | `services/team.ts` |
| Applications | 10 a day per candidate (a failed apply is given back) | `services/applications.ts` |
| AI: resume analysis / search / exam reads | `aiResumeFilesPerDay` (5) a day, `aiSearchesPerHour` (30), 10 reads an hour — all in `spend`/`countTry`; the global budget (§9.1) sits above them | `scoring.ts`, `embeddings.ts`, `exams.ts` |

**There is no lock keyed to a typed email on the reset code step.** A lock keyed to an email can be triggered by anyone who types it; the reset's only limit is the code's own tries (which belong to the account), plus the Turnstile token on the route.

**The daily sweep** — `GET /api/internal/sweep` with `Authorization: Bearer <CRON_SECRET>` (`services/sweep.ts → sweepExpired({ uploads: true })`; nothing calls it until B19 schedules it once a day). Every login, signup and verify also runs the cheap part (expire unverified signups and unreviewed requests). The daily part, in this order — cheap clean-ups first so a slow AI or mail step cannot starve them:

1. Requests and unverified signups past their time are closed; **an unverified signup's resume or logo file, `Resume` / `CandidateProfile` rows and `Upload` rows go with it** (`services/signupFiles.ts`; a verified account never loses a file this way).
2. AI day counters older than 30 days · `RateLimit` rows whose window and lock have both ended (never `ai:day:*`, never a row still locked) · used or expired verification codes and expired setup tickets older than 24 hours · uploads past their day (file and row, claimed or not — a claimed one was copied out of `tmp/`) · read notifications older than 90 days · exam files of closed jobs · `EmailLog` rows older than 30 days.
3. Slow work, started only while time is left: score retries, search words and embeddings, resume texts, email retries (in batches of 10, up to 100), the weekly health check.

Each step is its own `try/catch` (a failing step is logged and listed in `failed`, the others still run) and the run has an overall budget (`SWEEP_BUDGET_MS`, 4 minutes): a step that has not started when it is spent is listed in `skipped`. A step that has started can run past it, so B19's function time limit must be above the budget by the longest slow step. It is safe to call twice or at the same time: every delete is conditional on the row still being what was read.

Full route table, rules and error codes: [signup-and-approval-flow.md](signup-and-approval-flow.md) §16. In short:
`POST /api/auth/{signup, company-signup, recruiter-requests, verify-email/send, verify-email, login, logout, setup, setup/resend, superadmin}`,
`GET /api/auth/me`, `GET /api/lookups/signup`, `/api/admin/recruiter-requests(/:id/approve|reject)`,
`GET|PATCH /api/admin/company`, `POST /api/admin/company/change-requests`, `/api/super/{overview,requests,companies,industries}`,
`/api/templates`, `GET /api/audit`, `/api/notifications`. Every `/api/admin/*` route is **scoped to the actor's company**. The team routes (`/api/admin/users`, `/api/admin/recruiters/*`) are on the server since B9.

### 9.2 Job lifecycle endpoints (mirrors the mock adapters)

**As built (B10 jobs, B11 applications and evaluations — 2026-10-03).** Notes for later phases: phases.md, "As built" under Phases B10 and B11.

| Route | Guard | Answers |
|---|---|---|
| `GET /api/jobs?q=&location=&type=&page=` | public | one page of the board — `{ items, total, page, pageSize: 24, suggestion }`; published jobs of active companies only, newest first · `400` page below 1 |
| `GET /api/jobs/locations` | public | the distinct locations of the public jobs |
| `GET /api/jobs/:id` | public (`optionalAuth`) | the job · `404` missing, a draft for anyone but its owner and its company's admin, a job of a company that isn't active for anyone but its own people |
| `GET /api/jobs/mine` | `requireCompanyMember` | the signed-in recruiter's jobs, every status |
| `POST /api/jobs` | 〃 | `201` the job (company = the recruiter's own; a draft needs only its title) · `400` the form's or the pipeline's own message · `403` not a recruiter |
| `PATCH /api/jobs/:id` `{ input, stageMoves }` | 〃 | the job · `403` not its owner · `404` another company's · `409` closed, waiting for its close, a removed stage that still holds candidates, an exam stage with results |
| `PATCH` · `DELETE /api/jobs/:id/close-request` | 〃 | the job (`closing` / back to `published`) · `403` not its owner · `409` wrong status |
| `GET /api/jobs/:id/applications` | 〃 | the board — the owner recruiter or the company's admin · `404` anyone else |
| `GET /api/admin/jobs?q=&status=&ownerId=` · `GET /api/admin/jobs/:id` | `requireCompanyAdmin` | the company's jobs with `ownerName`, `applicants`, `capacity`; the ones waiting for a close first · `404` another company's |
| `PATCH /api/admin/jobs/:id/close` `{ choice }` | 〃 | the closed job · `400` over capacity without (or with a wrong) choice · `404` · `409` a draft, or already closed |
| `GET /api/applications` | `requireCompanyMember` | every application of the recruiter's own jobs |
| `GET /api/applications/mine` · `GET /api/applications/:id` | candidate | the candidate's own, without scores · `404` somebody else's |
| `POST /api/applications` `{ jobId, coverNote?, resumeKey? }` | candidate | `201` the application · `400` no resume · `404` not their upload · `409` already applied, or the job isn't open · `429` the 11th of the day |
| `PATCH /api/applications/:id/stage` `{ stageId, fromStageId?, reason? }` | `requireCompanyMember` | the application · `400` the move rule that was broken · `403` not the job's owner · `404` · `409` moved meanwhile |
| `PATCH /api/applications/:id/decline` · `…/withdraw` | candidate | the application · `404` somebody else's · `409` not possible any more |
| `GET /api/applications/:id/evaluations` | `requireCompanyMember` | newest first — the owner or the company's admin · `404` anyone else |
| `GET /api/applications/:id/similar-resumes` | `requireCompanyMember` | (B13e) other applicants of the same job with the same file or nearly the same text — the owner or the company's admin · `404` anyone else |
| `POST /api/evaluations` `{ applicationId, score, note }` | 〃 | `201` the evaluation (writer and stage set by the server) · `400` score not 1–10 · `403` not the owner · `409` the job is closed |

- **One job, one change at a time:** every write to a job, its stages or its applications first takes the job's row lock (`services/hiring.ts → lockJob`; an application takes it shared), so an edit, a move and a close never interleave and the capacity notice is counted once.
- **Privacy:** candidate answers are built by `toCandidate` — no `matchScore`, `matchFeedback` or `latestScore`; evaluations have no candidate route at all.
- **The board** is read in a fixed number of queries whatever its size (about 600–830 ms for 1,000 applicants on the Neon `test` branch).
- **A move's `reason`** is used for Offer declined (≤ 300) and, since the B11 hardening, for Rejected (≤ 300, `REJECTION_REASON_MAX`; trimmed and cut on the server; empty → "Not selected for this role."). The candidate, the owner and the company's admin read it as `rejectionReason`.
- **The daily apply limit counts only applications that were saved:** one that fails after it was counted is given back (`lib/rateLimit.ts → refund`).
- **Keeping other screens current (client):** there is no push. The bell polls every 60 s; a notice that wasn't in the last answer invalidates every hiring query (`invalidateHiringScreens`), and the application queries refetch on window focus once older than 30 s. A confirmed move still inside its 10-second undo is sent with `keepalive` when the tab closes or reloads (`pagehide`).

The team routes (`/api/admin/users`, `/api/admin/recruiters/*`, B9) are in §9.1b.

**Analytics (B12, 2026-10-03)** — `routes/analytics.ts` → `services/analytics.ts`; the day, top-10 and row rules are in `shared/analytics.ts` (also used by the test fake server). Counts only — no candidate data in any answer.

| Route | Who | Answers |
|---|---|---|
| `GET /api/analytics/recruiter` | a recruiter (their own jobs; an admin gets `403`) | open jobs (published + closing), applications, in progress, confirmed, progress buckets, average wait in Applied / In progress, a 14-day trend, the 10 jobs with the most applicants (no drafts) |
| `GET /api/analytics/jobs/:id` | the job's owner recruiter or its company's admin (a colleague, another company and a missing id get the same `404`) | the job's real stages + the three outcomes: count and average days in each |
| `GET /api/analytics/org` | the company's admin | jobs (no drafts), applications, hires, recruiters, progress buckets, a 21-day trend, one row per recruiter — plus one last "Former recruiters" row (`former: true`, id `former`) for jobs whose owner was deleted, so the rows add up to the totals |

- **Counted in SQL, scoped in the query:** every query joins `Job` and filters on the session's `companyId` (and the recruiter's id). Buckets come from where an application sits now (`outcome`, else stage `applied` / `final` / anything else = in progress); average days from `StageEvent` with `LEAD(at)` per application (the last event runs to now; each visit counts once).
- **A day is a day in India** (`ANALYTICS_TIME_ZONE = "Asia/Kolkata"`): the trend groups on `createdAt AT TIME ZONE`, so an application at 1:00 am IST is on that IST date.
- **Client:** the three analytics queries refetch every 60 s and on window focus (`hooks/useAnalytics.ts`), besides the bell's invalidation — an admin gets no notice for a new applicant or an ordinary move.
- The super-admin's platform counts are `GET /api/super/overview` (B8).

### 9.3 Exam results (B14, as built — 2026-10-04)

Notes for later phases: phases.md, "As built" under Phase B14. `routes/exams.ts` → `services/exams.ts`; PDF checks and the position reader in `lib/files/examFile.ts`; request shapes and limits in `shared/validation/exams.ts`.

| Route | Guard | Answers |
|---|---|---|
| `GET /api/jobs/:id/exam-results` | `requireCompanyMember` — the owner recruiter or the company's admin | every attempt of that job · `404` a colleague, another company, a missing job |
| `GET /api/jobs/:id/exam-imports` | 〃 | the import batches, newest first, with `importedByName`, `fileKey` (null once the job closed), `fileSha256` |
| `POST /api/jobs/:id/stages/:stageId/exam-imports` `{ fileName, source, fileKey, rowCount, rows, unmatched, needsReview, excluded, invalid }` | 〃 — the owner recruiter only | `201 { batch, results }` · `400` not an exam stage of THIS job, no rows, a row of another job, a candidate twice, marks out of range, over 2,000 rows · `403` a colleague or the admin · `404` another company, or not the caller's upload · `409` not eligible for this stage, the job is a draft or closed |
| `DELETE /api/jobs/:id/exam-imports/:importId` | 〃 — the owner recruiter only | `204` — the import's results and its file are deleted · `403` · `404` · `409` the job is closed |
| `POST /api/exam-text` `{ key }` | `requireCompanyMember` — the upload's owner | `{ source: "pdf-text" \| "ocr", sheets, notice }` · `400` not a PDF · `404` · `422` damaged / password-protected / blank / over the page limit / no table found · `429` 10 OCR reads an hour · `503` the AI can't be asked |
| `GET /api/files/exams/…` | `requireAuth` — the owner recruiter or the company's admin | `302` / `{ url }`, always a download · `404` for everyone else, and once the file is deleted |

- **All or nothing, one job at a time:** the confirmed import runs in one transaction under the job's row lock (`lockJob`): every row is re-checked with the shared code (`checkEligibility`), attempts are numbered from the stored ones, the upload is claimed, the rows and one audit row (`exam.imported`, counts only) are written. One bad row refuses everything and the copied file is deleted again.
- **Where a file is read.** Excel and CSV are parsed in the browser (`client/src/lib/exam/extract.ts`, SheetJS) so the preview is instant; the file is uploaded when Import is pressed. A PDF is uploaded first and read on the server. Uploads use the B6 flow with a third kind, `exam` (≤ 10 MB, recruiters only, checked by content: `%PDF-`, ZIP, OLE, or plain text for a CSV; not encrypted, no scripts).
- **Reading a PDF** (`readExamPdf`): (1) its own text, rebuilt into rows and columns from where each word sits on the page (`pdfLines` — free); used when it holds a column that says who and a column that says how much. (2) Otherwise the AI reads the PDF — a scan, or text that forms no table — through `askAi` as feature `vision`: at most 3 pages, one call per file, 40 s, counted in the day's `aiDailyCalls` and held back first when AI is low; 10 reads an hour per recruiter (`exam-read:user:<id>`, given back when nothing was read). (3) When the AI can't be asked and the PDF had text, that text is returned for mapping by hand. OCR text is never trusted: the preview carries a "Read by OCR" banner and a value the model couldn't read comes back as `?`, which the preview marks Invalid.
- **The file is kept until the job closes** (owner decision): at confirm it is copied `tmp/…` → `exams/<jobId>/<random>.<ext>` (`ExamImport.fileKey`, `fileSha256`). It is deleted with a removed import, and right after a job's final close (`deleteExamFilesLater`, after the response); the daily sweep removes any that was missed (`sweepExamFiles`). Results and file names stay.
- **The same file again:** the browser hashes the chosen file and compares it with `fileSha256` of the stage's earlier imports — a warning in the preview, never a refusal (a real re-test is a new attempt).
- **Removing an import really deletes rows** — the one exception to "rows are never hard-deleted": a wrong import must not stay on candidates' cards. The audit row (`exam.import-removed`) is the trace.
- **RBAC:** no candidate route returns exam results; the super-admin has none either.
- **Schema:** migration `20261004180000_b14_exam_files` — enum value `UploadKind.exam`, `ExamImport.fileKey` (unique) and `fileSha256`, one CHECK (70 at that point; 71 since B15b).
- **Tests:** `server/test/exams.test.ts` (16); client `lib/api/exams.test.ts`, `lib/exam/extract.test.ts`, `features/exam/examUi.test.tsx` on the fake server (`test/fake-server/exams.ts`). Test files: `Resources/Testing Docs/OCR test/` (41 files; the three real PDFs are written by `server/scripts/examTestPdfs.ts`).

**Future (decided later):** when an admin finalizes a close, email the closing stats to the admins (a `TODO(backend)` marks the spot in `finalizeJobClose`).

### 9.4 File uploads, checks and file access (B6, as built)

Notes for later phases: phases.md under Phase B6. Test files: `Resources/Testing Docs/Resume` (64) and `…/Logo` (24).

```
Browser                         API (Vercel / localhost:5000)                    Backblaze B2 (private)
  1 name / type / size check
  POST /api/uploads/presign ──▶ same checks · rate limit · Upload row (tmp/…)
  ◀── { key, uploadUrl }        the URL signs content-type + content-length
  PUT bytes (XHR, progress) ──────────────────────────────────────────────────▶ refuses another size/type
  POST /api/uploads/confirm ──▶ head → get → first bytes → content checks
  ◀── ok | warning | 422        refused: object + row deleted · ok: the compressed copy is put back
  PUT /api/me/resume {key} ───▶ copy tmp → resumes/<user>/<random>.pdf, Resume row, claim, delete tmp
  GET /api/files/<key> ───────▶ access check → 302 or { url } (presigned GET, 60 s) ─────────▶ the PDF
```

| Route | Guard | Answers |
|---|---|---|
| `POST /api/uploads/presign` | `optionalAuth` (guests = signups) · 20 per 15 min per guest address, 60 per user | `{ key, uploadUrl, headers }` · `400` the UI's own message · `429` |
| `POST /api/uploads/confirm` `{ key, acceptWarning? }` | the upload's owner, or anyone holding a guest upload's key | `{ status: "ok", key, fileName, sizeBytes, warning }` · `{ status: "warning", key, warning, message }` · `400` not uploaded / too large · `404` · `422` refused (`message` + `action`) |
| `POST /api/uploads/discard` `{ key }` | the same | `204` (idempotent) |
| `GET / PATCH /api/me/profile` | candidate | `CandidateProfile` (phone from `User`) · `400` |
| `PUT /api/me/resume` `{ key }` · `POST /api/me/resume/score` | candidate | `ResumeFile` (incl. `warning`) · `404` not theirs / claimed · `400` unchecked · `422` a scan can't be scored |
| `GET /api/files/resumes/…` | `requireAuth`: own · recruiter of a job it was sent to · admin of that company · never the super-admin | `302` · `{ url }` with `?as=json` · `?download=1` = attachment · `403` · `404` "This file is no longer available." |
| `GET /api/files/logos/…` | public, active company only | `302` · `404` |

**Checks** (resume: `lib/files/resumePdf.ts`; logo: `lib/files/logoImage.ts`). Refused (deleted, `422`): not `%PDF-` at byte 0 · damaged · encrypted (even owner-password only) · JavaScript, launch actions or attached files · more than 5 pages · nothing on the page. Warnings (kept only after "Upload anyway", stored as `Resume.warning`, shown as a badge): scanned (no text, has pictures) · not-resume (`resumeText.ts`: contact details, two or more core sections, no other-document vocabulary; mostly non-English text needs only contact + length) · several-people (3+ emails). From B13 Gemini's verdict replaces the rule-based doubt, and a non-resume is refused and deleted (owner decision). Logos: PNG/JPG/WebP by content, at most 4000 px a side (read from the header before decoding), always re-encoded to a WebP of at most 512 px (no EXIF, upright, first frame only).

**Compression.** PDF: the pages are copied into a fresh document (unused objects stay behind), plain JPEG pictures are re-encoded to at most 1600 px at quality 72, dates are fixed (same input → same bytes); the result is kept only when it is smaller, has the same page count and at least 95 % of the text. Measured on the test files: a phone-photo scan 1,429 KB → 88 KB, a resume with a big photo 3,145 KB → 646 KB, 1.5 MB of editor junk → 2.4 KB, a plain text resume −22 %.

**Libraries:** `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (checksum headers "when required" — B2 doesn't take the SDK's defaults), `pdf-lib` (parse, rebuild), `unpdf` (text — a serverless build of PDF.js, chosen over `pdf-parse`, which is reported to fail on Vercel), `sharp` (images; native — first proven on Vercel in B19).

> The frontend never needs to be rewritten because the adapter boundary was drawn correctly on day one.

---

## 10. Testing

Vitest + React Testing Library (jsdom), run with **bun**:

```bash
cd client
bun run test        # vitest run — all tests
bun run typecheck   # tsc -b
bun run build       # tsc -b && vite build && the bundle check (fails if demo or test code is in dist/ — B16)
bun run lint
```

- **Exam test files:** `Resources/Testing Docs/OCR test/` holds 41 exam test files (normal files, variant headers, ambiguous/unmatched/wrong-job rows, bad values, broken files, PDFs) with a README of the expected preview for each — see §9.3.
- **Server tests (`cd server && bun test` — 804 tests in 38 files, all passing in one full run on 2026-10-11 (46 minutes); 751 in 35 files on 2026-10-10, before the audit fixes added `limits.atomic`, `signup.identity` and `sweep.cleanup` and cases in nine other files)** run against the Neon **`test`** branch (`TEST_DATABASE_URL` / `TEST_DIRECT_URL`; `test/helpers/env.ts` is preloaded by `server/bunfig.toml` and refuses to run without them or when they equal the dev URLs — the `dev` branch, your localhost data, is never touched): `test/helpers/db.ts` empties every table and re-seeds base + demo before a DB test file — so a test run **wipes whatever you created by hand in dev** (owner decision). A full run takes about 45 minutes from Singapore (every query crosses the sea; `applications.test.ts` alone is ~4½ minutes) — run the files you touched one by one and the whole suite once at the end.
  - `db.tables.accounts|hiring|platform.test.ts` — **every one of the 29 tables, normal and edge scenarios** (130 tests since `Embedding` and `AiKey`): each changes one thing on a valid row and checks the database accepts or refuses it by constraint name; plus unicode/long text, JSON and array round-trips, exact timestamps, simultaneous requests, transactions that must leave nothing behind, and checks on the whole database (table list, every foreign key `RESTRICT`, enum labels = the mapper, 71 CHECKs, 7 partial indexes). `test/helpers/factory.ts` makes the valid rows.
  - **Auth routes (B5, 89 tests):** `auth.login.test.ts` (every login state and its `code`, identical answers and timing for bad credentials, wrong JSON types, cookie flags, the rate limit and lockout incl. `X-Forwarded-For` rotation and simultaneous tries), `auth.session.test.ts` (forged / `alg: none` / expired / stale tokens, sessions ending when the account changes, account status, logout, the **RBAC matrix** — every guard × every role — and **company scope / IDOR** on probe routes mounted for the test, the same-origin check), `auth.setup.test.ts` (an invited recruiter's first login end to end: codes, attempts, expiry, resend, tickets, simultaneous finishes), `auth.gate.test.ts` (the hidden gate, its lock, the audit rows). `test/helpers/auth.ts` has `loginAs`, `mkLoginUser`, `latestCode`.
  - `db.schema.test.ts` (the seeded world, seed-twice, the main rules), `seed.guard.test.ts` (the refusals), `migrate.test.ts` (migrates a throw-away database from zero, then drops it), `enums.test.ts`, `ids.test.ts`, `health.test.ts`, `errors.test.ts`, `shared.test.ts`.
  - **Uploads (B6, 132 tests):** `files.rules.test.ts` (every generated test file — `Resources/Testing Docs/Resume` and `…/Logo`, small ones copied to `test/fixtures/uploads/` — against the browser/presign rules and the content checks; compression keeps text and pages; logos re-encoded; download names), `uploads.test.ts` (presign, confirm, warnings, discard, ownership, rate limit, the profile and resume routes incl. replace / keep-for-application / duplicates / races, the file access matrix, logos), `storage.b2.test.ts` (one real round trip to Backblaze under `test/`: signed size and type, read, copy, delete, download headers, CORS). The other files use the in-memory bucket of `test/helpers/fakeStorage.ts`.
  - **Signups (B7, 25 tests):** `signup.test.ts` — the three signups (rows, flags, claims of the guest upload, every refusal, simultaneous signups), one email one account, codes (attempts, expiry, resend), "send code" answering the same for every email, the per-inbox and per-IP limits, the sending path with a fake mail server (masked codes, a failing server, the daily budget), the email template's escaping, Turnstile's verdicts, the lookups route and the sweep (cron secret, cascade, uploads). `setEmailTransport(fake)` + `emailsSettled()` from `lib/email.ts`.
  - **Platform screens (B8, 47 tests):** `approvals.test.ts` (30) — who may call what (no session `401`, wrong role `403`), recruiter requests (own company only, another company's = the same `404`, approve → the recruiter logs in, reject → reason, email and cooldown, approve and reject at the same moment, expiry), the company profile and its logo (claimed from the admin's own upload only), name / website / LinkedIn changes (one at a time, re-checked at approval, two at once), company registrations (approve, reject with the waiting colleagues closed), the company list and overview as counts only, disable / enable (team signed out, waiting recruiters told), logos of a company that isn't live, industries. `templates.audit.notifications.test.ts` (17) — templates (who sees which, creator or admin, the same `404` for another company and for the super-admin, names, the limit of 20, the default), the audit log (company scope, search incl. `%` and `_`, the 200 cap), notifications (own rows only, read state still there on the next load, somebody else's id = `404`, the newest 100, mark-all and Undo, the "enabled again" notice, the 90-day clean-up). `sessionCookieOf(userId)` in `test/helpers/auth.ts` mints a session without a login — the only way to act as the super-admin outside the gate tests.
  - **Team management (B9, 22 tests):** `team.test.ts` — who may call what; another company's recruiter and a pending signup = `404`; the lists (job counts, a candidate's fields, no unverified signup); create (own company whatever the body says, the password only as a hash and in no email / audit row, first login → setup, a held email, the 20-an-hour limit, the 7-day expiry); edit (email change → verify again); reset (signed out, old ticket dead, reset while disabled → invited); disable / enable (every wrong receiver, jobs moved, notice, email, audit, a second click); delete (closed jobs stay, the email is free again, a disable and a delete at once).
  - **Search (B13a + B13b, 37 tests):** `search.test.ts` — the palette's scopes per role, a draft never for a candidate, the Recent check, `400` / `401` / `429`; when numbers are made (a job once, again only when its text changes, never a draft; a resume once per file; a scan remembered as having no text and found through its AI summary; the daily fill and clean-up); the Kanban box (matches, the floor, a repeated search asks nothing, the board's `404`); **a key rate-limited for embeddings leaves every scoring key and the scoring budget untouched**; the hourly limit, the 80% rule, no keys at all; Find candidates (one row per person, names first, a recruiter never sees a colleague's applicants, another company sees nothing); the public board (a guest: words only; signed in: words, then meaning); recommended and similar jobs; no vector or closeness value in any answer; the super-admin's numbers and limits; **exact words in a resume** (one detail found by its word, in a scan's summary too; every word needed; word start, any case; listed before meaning; answered when the AI can't be asked; never a colleague's applicant; the text kept at reading, filled in for older rows, gone with the resume).
  - In bun, never `await expect(promise).rejects…` on a promise that waits for the database — it hangs; use `refused()` from `test/helpers/factory.ts`.
- **Client total: 473 tests in 40 files** (`bun run test`, 2026-10-11 — 435 at B16, 450 at the audit baseline of 2026-10-10; the audit's client fixes added `src/test/auditF8.test.tsx` and cases in `authFlows`). `src/test/setup.ts` resets the fake server's in-memory store before every test, so tests are independent. Since B4 it also starts **MSW** (`src/test/msw/server.ts`, an unhandled request fails the test), clears the fake server's session and removes per-test handlers after each test. (History: 361 tests at B8 — the 305 from the frontend phase + 10 for B8: `pages/admin/companyProfile.test.tsx` — the logo as a checked upload, the rules that came with the switch, no candidate in the audit log; the sign-out reason cases in `routes/session.test.tsx`; own-only notifications in `lib/api/platform.test.ts` + 15 for B4 + 9 for B5: `routes/session.test.tsx` — session restore, the loader, the re-check on route change, sign-out + 22 for B6: `lib/api/upload.test.ts` — validation, presign → PUT → confirm, warnings, refusals, links; `features/upload/uploadUi.test.tsx` — the profile's upload / warning / refusal / preview / download, the apply modal's warning, the recruiter's resume actions). `testTimeout` is 15 s (the longest form test takes ~5 s when all files run in parallel).
- **HTTP layer (B4):** `lib/api/http.test.ts` (success JSON incl. the `GET /api/health` proof, cookie + body + query, 204, error body → `ApiError` with `action`/`code`/`data`, non-JSON error, network failure, 401 ends the session once, a public call's 401 doesn't, an unhandled request fails, the fake server's `respond` + session). A test adds a route for itself with `server.use(http.get(`${API}/…`, …))`.
- **Module tests** (paths under `client/src/` unless noted; the `shared/…` ones are run by the client's Vitest): `shared/pipeline.test.ts`, `shared/scoring.test.ts` (bands), `shared/demo/scoring.test.ts` (the stand-in scores), `shared/exam/exam.test.ts`, `shared/company/company.test.ts` (website/name/LinkedIn keys, matching order, impersonation flags, person names), `lib/gesture/gesture.test.ts` (hidden-gate loop), `test/fake-server/{applications,jobs,users,exams,auth,platform,analytics}.test.ts` (the rules, through the adapters and the fake server; in `lib/api/` until B16 — `platform.test.ts` covers signups, one admin per website, cooldowns, expiry with fake clocks, approvals, company changes, company disable, the gate lockout, tenancy, templates and audit), `features/auth/authFlows.test.tsx` (gate UI, login → code, verify page, both company-aware wizards, Access requests tab), `lib/exam/exam.test.ts` (mapping, normalization, scoring, matching, eligibility, preview, simulated OCR), `lib/exam/extract.test.ts` (real .xlsx/.xls/.csv bytes, bad files, PDF routing), `features/exam/examUi.test.tsx` (board controls, the full import flow, the builder's exam toggle), `features/jobs/PipelineBuilder.test.tsx`, `pages/recruiter/{JobForm,KanbanBoard}.test.tsx`, `pages/admin/adminFlows.test.tsx`, `pages/candidate/candidateViews.test.tsx`, `features/auth/LoginForm.test.tsx`, `routes/roleAccess.test.tsx`.
- **Whole-system:** `test/system.test.ts` runs one hiring lifecycle across every role (a textile company's owner registers → email code → super-admin approves → a recruiter signs up, is matched by website, verifies and is approved by that admin → two jobs with different pipelines → applications with match scores → capacity notice without auto-close → pipeline edit → close request → admin finalize over capacity → candidate outcome → analytics). `test/pages.smoke.test.tsx` renders every page for its role.

---

## 11. Deviations from UML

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
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | **Change Password built in B17** (with forgot password by email code); the others are not built | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup emails are real since B7 (Gmail SMTP, branded HTML); approval, rejection and company-disabled emails since B8; hiring-event emails since B15 (a candidate's receipt and selection, close requested, capacity reached, the closing report) | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. Since B14 results are stored on the server and a PDF is really read (its own text, OCR for a scan) | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |
