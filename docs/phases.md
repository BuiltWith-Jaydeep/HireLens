# HireLens — Master Plan (phases to 100%)

> **How to use this file in a new chat:** say *"Do Phase Bn from docs/phases.md"*. The chat then
> follows **§2 The phase workflow** exactly: read → ask → build → test → switch the client → docs →
> stop for review. Ask the owner before any decision a phase marks **❓ ask** and before anything the
> docs don't already decide — never assume. Never commit without the owner's review. **bun** only.
> **Companions:** [prd.md](prd.md) (what) · [signup-and-approval-flow.md](signup-and-approval-flow.md)
> (auth, companies, approvals — the most detailed spec) · [architecture.md](architecture.md) (how) ·
> [rules.md](rules.md) (do/avoid + UX rules) · [env-setup.md](env-setup.md) (every outside service,
> already created and tested) · [pages-and-dataflow.md](pages-and-dataflow.md) · [design.md](design.md).
> **Last updated:** 2026-10-18 (the bell polls every 15 s instead of 60 s — owner decision 2026-10-18, replaces B8's 60 s) · 2026-10-17 (B19 deployed — "B19 — as built" under Phase B19; the real app is live at https://hire-lens-wheat.vercel.app) · 2026-10-11 (audit batch F7, docs behind the code: §0 numbers, B5 / B7 / B17 / B18 "As built" corrected, new "Added by the audit" under B18, B18 marked committed) · 2026-10-08 (the screens of B13c / B13d / B13e built — "Client part — built" under each; a reload bug on public pages fixed in `app/QueryProvider.tsx`) · 2026-10-08 (B17 built — "As built" under Phase B17: forgot password by 6-digit code, change password on a new Account page, the super-admin's matching lists and timers; **S2 and admin transfer dropped by the owner**) · 2026-10-08 (three new phases after B13b — **B13c** AI quality and safety, **B13d** profile suggestions, **B13e** similar resume badge: server parts built, client parts open; Turnstile decisions under B17 / B18; "After the deploy" under B19) · 2026-10-08 (B16 built — "As built" under Phase B16: the in-app mock is test-only, the build checks the bundle) · 2026-10-08 (the super-admin's two "update emails" switches — "Added 2026-10-08" at the end of Phase B15b; §0 brought up to B15b) · 2026-10-04 (B15 and B15b built — "As built" under both phases: event emails, the redesign of every email, the sender pool, retry, `/super/email`, the weekly health check, AI keys from the app) · 2026-10-04 (B14 built — "As built" under Phase B14: exam results on the server, a PDF read from its own text or by OCR, the kept file, the import history with Remove) · 2026-10-04 (B13a + B13b built — "As built" under both phases: the Ctrl+K palette; search by meaning with its own embedding budget, words first, closeness measured from the corpus average) · 2026-10-04 (B13 built — "As built" under Phase B13: Gemini scoring with Groq as backup, no AI for guests, the two-vote "not a resume" rule, the match with summary / strengths / gaps at apply, the daily budget and the super-admin AI usage page) · 2026-10-04 (planned, not built: two new phases after B13 — **B13a** Ctrl+K command palette and **B13b** search by meaning) · 2026-10-03 (B12 built — "As built" under Phase B12: analytics counted in SQL, India days, drafts left out, top 10 jobs, the "Former recruiters" row, a 60-second refresh) · 2026-10-03 (B10 + B11 built together — "As built" under Phases B10 and B11: jobs, pipelines, applications, moves and evaluations on the server; the job board is paged; apply uses the profile's resume or another file; the AI plan under B13) · 2026-10-03 (B9 built — "As built" under Phase B9: the admin's team management on the server; a temporary password works 7 days; emails on disable and reset) · 2026-10-03 (B8 built — "As built" under Phase B8: recruiter approvals, company profile and change requests, the super-admin screens, templates, the audit log and notifications on the server; the bell asks every 60 s, now 15 s — owner decision 2026-10-18) · 2026-10-03 (B7 built — "As built" under Phase B7: real email with HTML templates, the three signups, verify-email, the sweep, Turnstile and email limits pulled forward from B18; the Gemini key pool noted under B13) · 2026-10-03 (B6 built — "As built" under Phase B6: uploads, checks, compression, preview/download) · 2026-10-03 (B5 built — "As built" under Phase B5; the gate and invited setup moved into it; demo logins removed) · 2026-10-02 (B4 built — "As built" notes under Phases B3 and B4) · 2026-09-30 (re-planned: domain-by-domain switch, uploads early, clean production)

---

## 0. Where the project stands (2026-10-11, after B18 and the audit fixes — B19 and B20 are open)

| Area | State |
|---|---|
| Frontend (`client/`) | **Complete, and on the server for every domain. Since B16 (2026-10-08) the app holds no mock code** — `store.ts`, `internal.ts` and the rule tests live in `client/src/test/fake-server/`, the transition bridge is deleted, and `bun run build` fails if demo data reaches `dist/`; 435 client tests. History: it was first built on a mock API that already behaved like the backend must: per-job pipelines, Kanban, exams + import, AI scoring (mock), two-step closing, **multi-company tenancy, company/recruiter/candidate signups with email codes, approvals, super-admin, audit log, pipeline templates in "DB", hidden super-admin gate, Terms/Privacy**. 382 tests (Vitest + RTL; 305 from the frontend phase + 15 for B4 + 9 for B5 + 22 for B6 + 10 for B8 + 5 for B9 + 16 for B10 / B11) green; typecheck, lint (0 errors), build green. HTTP layer + MSW fake server (B4). **Login, session, invited setup and the hidden gate run on the server (B5, 2026-10-03); file uploads, the candidate profile and resume, preview/download (B6, 2026-10-03); the three signups and email verification (B7, 2026-10-03 — the Dev inbox is deleted); recruiter approvals, the company profile and its change requests, every super-admin screen, pipeline templates, the audit log and notifications (B8, 2026-10-03); the company admin's team management (B9, 2026-10-03); jobs, applications and evaluations (B10 + B11, 2026-10-03); analytics (B12, 2026-10-03)**; **exam results and imports (B14, 2026-10-04) — nothing is left on the in-app mock**. 430 client tests since B14. Since B12: 393 client tests. **AI scoring is real since B13 (2026-10-04)**; 395 client tests. **Ctrl+K command palette (B13a) and search by meaning — the Kanban box, Find candidates, the public board, Recommended for you, Similar roles (B13b) — since 2026-10-04**; 425 client tests. **The "email me about updates" switch and the web copy of an email (B15), `/super/email`, `/super/health` and the AI keys form (B15b) since 2026-10-04; the two "update emails" switches on `/super/email` since 2026-10-08**; 439 client tests. **Since B17 / B18: forgot password and the Account page, the robot check on every public form, pages on demand; the audit's client fixes of 2026-10-11 (error states, sign-out, temporary password, wizard buttons).** **473 client tests in 40 files on 2026-10-11.** |
| Mock "database" | **Test-only since B16:** `client/src/test/fake-server/store.ts` — every key is a table; seeds in `shared/demo/` (`mockData.ts` + `mockPlatform.ts` + `baseData.ts` + `scoring.ts`, shared with the server seeds since B3). The app never imports it. |
| Backend (`server/`) | **Skeleton (B1) + database (B3, 2026-10-02):** Express 5 app factory, env check, error shape, `validate`, `/api/health` with a DB ping; Prisma 7 schema (27 tables) migrated on Neon `dev`, base + demo seeds, enum mapper, id helper. **Auth (B5, 2026-10-03):** login, logout, session, RBAC guards + company scope, login rate limit, invited setup, the hidden gate. **Files (B6, 2026-10-03):** presigned uploads to Backblaze B2, the content checks (PDF / image), compression, the candidate profile and resume, access-checked file links. **Signups (B7, 2026-10-03):** real email (Gmail SMTP, HTML templates, sent after the response), the three signups, email verification, the expiry sweep, Turnstile and per-inbox / per-IP email limits. **Hiring (B10 + B11, 2026-10-03):** `/api/jobs/*`, `/api/admin/jobs/*`, `/api/applications/*`, `/api/evaluations` — the paged public board, per-job pipelines with stage moves, the two-step close, applying (profile resume or another file, 10 a day), the Kanban moves with a row lock per job, evaluations. **Platform screens (B8, 2026-10-03):** `/api/admin/{recruiter-requests,company}`, `/api/super/*`, `/api/templates`, `/api/audit`, `/api/notifications` — approvals, company changes, disable / enable, industries, templates, the audit log and each user's own notifications, with their emails, notices and audit rows in one transaction. **Team (B9, 2026-10-03):** `/api/admin/users`, `/api/admin/recruiters/*` — create (temporary password shown once, valid 7 days), edit, reset, disable / enable and delete with reassignment of every non-closed job. 547 tests (incl. normal + edge scenarios for every table, the auth routes, the files, 25 for signups, 47 for the B8 screens, 22 for the team, 27 for jobs, 25 for applications and evaluations). **Analytics (B12, 2026-10-03):** `/api/analytics/{recruiter,jobs/:id,org}` — counts only, in SQL, scoped to the session's recruiter or company. 562 tests since B12 (13 for analytics). **AI scoring (B13, 2026-10-04):** `lib/ai.ts` (Gemini key pool, Groq backup, daily budget), `services/scoring.ts` (general score, "is it a resume?", match with summary / strengths / gaps, nightly retry), `/api/super/ai` (usage + limits). 589 tests since B13 (27 for AI). **Search (B13a + B13b, 2026-10-04):** `/api/search/{jobs,candidates}`, `/api/jobs/:id/applications/search`, `/api/jobs/:id/similar`, `/api/jobs?smart=1`, `/api/me/recommended-jobs`, `/api/super/ai/search-settings`; `lib/ai.ts → embedText`, `services/{embeddings,search}.ts`; a 28th table (`Embedding`, pgvector). 629 tests since B13b (37 for search, 3 for the table). **Exams (B14, 2026-10-04):** `/api/jobs/:id/exam-{results,imports}`, `/api/jobs/:id/stages/:stageId/exam-imports`, `/api/exam-text`, `/api/files/exams/…`; `services/exams.ts`, `lib/files/examFile.ts`. 645 tests since B14 (16 for exams). **Event emails (B15, 2026-10-04):** `services/eventEmails.ts`, `lib/email/layout.ts`, `/api/me/email-updates`, `/api/email-view/:token`. **Email reliability, health check, AI keys (B15b, 2026-10-04):** `/api/super/{email,health}`, `/api/super/ai/keys`; a 29th table (`AiKey`). **Update-email switches (2026-10-08):** `PATCH /api/super/email/updates`. 604 server tests in 30 files (bun's own count on 2026-10-08; the per-phase numbers above were added up by hand and run higher). **Password reset, Account page, matching lists and timers (B17, 2026-10-08); hardening (B18, 2026-10-09; commit `f408fc3`): counted-before-checked limits, the robot check, 30 s `statement_timeout`.** **The audit fixes F1–F6 (2026-10-11, uncommitted): atomic limits, no stranger-lock, signup identity, cleanup and a guarded sweep, the email budget — "Added by the audit" under B18.** 29 tables, 22 enums, 71 CHECKs. **804 server tests in 38 files, all passing in one full run on 2026-10-11.** |
| Outside services | All created and tested (Neon `production` + `dev` + `test`, Backblaze B2, Gmail SMTP, Resend key, Gemini `gemini-3.5-flash-lite`, Turnstile, Vercel project `hire-lens`) — [env-setup.md](env-setup.md). |
| Hosting decision | **Vercel for frontend AND backend** (Express as Vercel Functions, `sin1`), Neon Postgres (Singapore), Backblaze B2 (files), Gmail SMTP (email) — architecture.md §1. |
| Who builds | **Claude, one phase per chat**; the owner reviews and commits after each phase. |

### Frontend phases already done (history — don't redo)

| Phase | What | Status |
|---|---|---|
| F1–F3 | Scaffold, Tailwind/shadcn/glass tokens, types + mock data + mock API + routing | ✅ |
| F4–F7 | Public pages, candidate, recruiter, admin flows | ✅ |
| F7b | Per-job pipelines, manual two-step closing, recruiter management, AI scoring (mock) | ✅ 2026-09-27 |
| F7c | Exam stages + result import (Excel/CSV, simulated PDF/OCR) | ✅ 2026-09-28 |
| F7d | Edge-case audit: offer declined, 10 s undo, discard guards, real mock auth | ✅ 2026-09-29 |
| **F8** | **Multi-company platform** (companies, 4 roles, signups + email codes, approvals, S12/S14/S16, super-admin + hidden gate, templates/industries as data, legal pages, bug fixes) | ✅ 2026-09-30 |

### Owner decisions behind this plan (2026-09-30)

| Topic | Decision |
|---|---|
| Build order | **Domain by domain.** Each server phase also switches that domain's client adapters to HTTP, so the app works end to end after every phase. The in-app mock disappears only in B16. |
| Client tests | **The mock becomes test-only.** Its logic moves to `client/src/test/fake-server/`; MSW routes call it. The app bundle ships zero mock code; the 305 tests keep working; business rules are *also* tested on the server (Supertest). |
| Local email | **Real emails only.** Once signups are on the server (B7) the Dev inbox is deleted; codes arrive in a real inbox (Gmail SMTP). Server *tests* never send (`EMAIL_MODE=log`) and read `EmailLog`. |
| File uploads | **Early** (B6), right after auth, so logos and resumes are real B2 files from the first real signup. No temporary columns. |
| Production data | **Clean platform:** production gets only the base seed (super-admin, industries, global templates, settings, lookups). The demo world is for Neon `dev` only. |
| Super-admin identity | Seeded from `SUPERADMIN_EMAIL` + `SUPERADMIN_NAME` (server env). Local dev falls back to `rhea@hirelens.app` / Rhea Menon; production refuses to seed without them. |
| Demo logins | **Removed in B5** (2026-10-03, buttons + role switcher — real sessions made both impossible without shipping a password to the browser). Dev demo accounts share `DEMO_PASSWORD` (server/.env), typed by hand. |
| Security extensions | Password reset and change are built in B17. **S2** (recruiter email domain must match the company website) and **admin transfer** were planned for B17 and **dropped by the owner on 2026-10-08** — see "As built" under Phase B17. S4, S6, S9, S11, S13 stay "not planned". |
| Untracked tool files | `.claude/`, `.mcp.json`, `skills-lock.json` → `.gitignore` (B0). |

---

## 1. Ground rules for every remaining phase

1. **The mock adapters are the spec.** For each endpoint, read the mock function in
   `client/src/lib/api/*.ts` line by line — it already performs every check the server must do,
   with the exact error messages the UI expects. Port the rule, keep the message.
2. **Pages don't change.** Only adapter internals change (mock → `fetch`). If a page must change,
   the adapter signature was wrong — fix the signature once, everywhere. **Planned exceptions only:**
   Dev inbox removal (B7), Turnstile widget on public forms (B18), demo-login removal (done in B5),
   `/forgot-password` + change-password wiring (B17), super-admin lookups/settings pages (B17).
3. **The server is the only source of truth for security.** Frontend role gating is UX. Every route:
   `requireAuth` → `requireRole` → **company scope** (the actor's `companyId` from the cookie,
   never from the body) → ownership → Zod validation.
4. **Tenancy on every query:** anything company-owned (`Job`, `Application` via job, `User` of a
   company, `AccessRequest`, `AuditLog`, `PipelineTemplate(company)`, `Notification`) is filtered by
   the actor's company. Another company's id answers the **same 404** as a missing id. Write a
   "wrong company" test for every route.
5. **Candidates never receive private fields** (match score/feedback, evaluations, exam results,
   notes) — a test per candidate endpoint.
6. **Multi-step changes run in one transaction** (finalize close, reassign + disable/delete, stage
   removal + moves, exam import, approve request, company change, signup + claim of an upload).
7. **Nothing hard-coded that is data:** settings, lookups, industries, templates live in tables
   (signup-and-approval-flow.md §13–§14).
8. **Secrets stay on the server.** Once the backend exists the only client variables are
   `VITE_API_BASE_URL`, `VITE_TURNSTILE_SITE_KEY`, `VITE_SUPPORT_EMAIL`
   (`VITE_SUPERADMIN_PASSPHRASE_SHA256` was **deleted** in B5, with the gate's move to the server).
9. **Green bar before handing a phase back:** client `bun run test`, `bun run typecheck`,
   `bun run lint`, `bun run build`; server `bun test`, `bun run typecheck`.
10. **Error body shape** (server → client), everywhere: `{ "error": { "message", "action"?, "code"?, "data"? } }`
    — the client turns it into the existing `ApiError(message, action, code, data)`.

### Testing strategy (all phases)

| Layer | Tool | Where | What |
|---|---|---|---|
| Pure rules | Vitest (client) / `bun test` (server) | `shared/` | pipeline, matching, names, exam, scoring bands |
| Server routes | `bun test` + Supertest | `server/test/` against Neon **`dev`** branch, reset + demo-seeded per file, `EMAIL_MODE=log` | status codes, error shape, RBAC matrix (wrong role / wrong company / not owner), transactions, privacy, emails written to `EmailLog` |
| Client UI | Vitest + RTL + **MSW → fake server** (from B4) | `client/src/**` | the 305 tests keep passing; switched domains go through MSW, unswitched ones still call the in-app mock |
| Manual | browser | local (client `bun run dev` + server `bun run dev`) and Vercel Preview | the scenario table in each phase |

---

## 2. The phase workflow (every phase, every chat)

1. **Read:** this phase; its **Read first** list; the last 2–3 entries of [memory.md](memory.md);
   `git status` + `git log -5` (the previous phase must be committed — if not, stop and ask).
2. **Ask:** every **❓ ask** in the phase, plus anything the docs don't decide — AskUserQuestion
   with options and a recommendation. Don't start building on a guess.
3. **Build the server part** (routes, services, Prisma queries) by porting the mock function's
   rules and messages one to one.
4. **Server tests** — the phase's **Automated tests** list — green.
5. **Switch the client** (domain phases, see §3): adapter body → `http.*`; the old mock body moves to
   `client/src/test/fake-server/`; add its MSW handler. Pages and hooks untouched.
6. **Client green bar** (§1 rule 9).
7. **Manual scenarios** — run the phase's table with both dev servers; note anything odd.
8. **Docs:** update the files listed in **Docs to update**; add a memory.md entry (what, decisions,
   gotchas, next); tick the phase in the Master checklist.
9. **Stop:** summarise for the owner (what changed, test counts, anything skipped) and wait for
   review. **Do not commit** unless the owner says so.

---

## 3. Domain switch map (which client code moves in which phase)

| Phase | Client adapters (`client/src/lib/api/`) switched to HTTP | Server routes |
|---|---|---|
| B5 ✅ | `auth.ts`: `signInWithPassword`, `signOutSession`, `getSession`, `completeAccountSetup`, `resendSetupCode`, `unlockSuperAdmin` · `users.ts`: `getAccountStatus` | `/api/auth/{login,logout,me,setup,setup/resend,superadmin}`, `/api/me/account-status` |
| B6 ✅ | `upload.ts` (presigned PUT with real progress, `acceptUpload`, `discardUpload`, `getFileUrl`, `openStoredFile`) · `users.ts`: `getProfile`, `updateProfile`, `updateResume`, `rescoreResume` (+ interim scoring) | `/api/uploads/*`, `/api/files/*`, `/api/me/profile`, `/api/me/resume` |
| B7 ✅ | `auth.ts`: `registerCandidate`, `registerCompany`, `requestRecruiterAccess`, `sendVerificationCode`, `verifyEmail`, `getSignupOptions`; **`getOutbox` + Dev inbox deleted** (setup moved to B5) | `/api/auth/{signup,company-signup,recruiter-requests,verify-email/send,verify-email}`, `/api/lookups/signup`, `/api/internal/sweep` |
| B8 ✅ | `access.ts`, `companies.ts`, `superadmin.ts`, `templates.ts`, `audit.ts`, `notifications.ts` — every function lost its actor argument (the gate moved to B5); `views.ts` deleted | `/api/admin/{recruiter-requests,company}`, `/api/super/*`, `/api/templates`, `/api/audit`, `/api/notifications` |
| B9 ✅ | `users.ts`: team functions (`getUsers`, `getRecruiters`, `getRecruiter`, `createRecruiter`, `updateRecruiter`, `resetRecruiterPassword`, `setUserStatus`, `deleteRecruiter`) — no actor argument | `/api/admin/users`, `/api/admin/recruiters/*` |
| B10 ✅ | `jobs.ts` — no actor argument; `getJobs` answers one page | `/api/jobs/*`, `/api/admin/jobs/*` |
| B11 ✅ | `applications.ts`, `evaluations.ts` — no actor argument; `applyToJob({ jobId, coverNote?, resumeKey? })`, `updateApplicationStage(…, { fromStageId })` | `/api/applications/*`, `/api/jobs/:id/applications`, `/api/evaluations` |
| B12 ✅ | `analytics.ts` — no actor argument: `getRecruiterAnalytics()`, `getJobPipelineAnalytics(jobId)`, `getOrgAnalytics()` | `/api/analytics/{recruiter,jobs/:id,org}` |
| B13 ✅ | `users.ts`: `scoreResume` deleted (no AI for a guest), `updateResume` / `rescoreResume` unchanged for callers · `superadmin.ts`: `getAiUsage`, `updateAiSettings` | AI inside `PUT /api/me/resume`, `POST /api/me/resume/score`, `POST /api/applications`; `GET /api/super/ai`, `PATCH /api/super/ai/settings` |
| B13a ✅ | new `search.ts`: `searchJobs(q)`, `getOpenableJobs(ids)` (the Ctrl+K palette; never on the mock) | `/api/search/jobs?q=` / `?ids=` |
| B13b ✅ | `search.ts`: `searchApplicants`, `searchCandidates`, `getRecommendedJobs`, `getSimilarJobs` (never on the mock) · `jobs.ts`: `getJobs({ smart })` · `superadmin.ts`: `updateAiSearchSettings` | `/api/jobs/:id/applications/search`, `/api/search/candidates`, `/api/me/recommended-jobs`, `/api/jobs/:id/similar`; `/api/jobs?q=&smart=1` (word matches, then meaning matches); `/api/super/ai/search-settings` |
| B14 ✅ | `exams.ts` — no actor argument: `getExamResults`, `getExamImports`, `commitExamImport(input)`, `removeExamImport`, `readExamPdf` · `upload.ts`: `uploadExamFile` · `lib/exam/mockOcr.ts` deleted | `/api/jobs/:id/exam-results`, `/exam-imports`, `/stages/:stageId/exam-imports`; `/api/exam-text`; `/api/files/exams/…` |
| B16 ✅ | — (nothing was left on the in-app mock; it moved wholly to `test/fake-server/`; `auth.ts` lost `bridgeSession`) | — |

**Transition bridge (B4 → B16, dev app only).** While some domains still run on the in-app mock,
`lib/api/transition.ts` copies the signed-in user and their company from `/api/auth/me` into the
mock `db`, so a still-mocked domain recognises a user who exists only in Postgres (e.g. a recruiter
approved for real who then creates a job on the mocked jobs domain). **Deleted in B16 (2026-10-08).**

**Known transition gaps (expected, don't "fix" them):** data written by a still-mocked domain lives
only in memory and resets on reload; notices produced by a still-mocked domain don't reach the real
notifications list (B8+); a user created for real appears in a still-mocked list only after they
sign in once. Each gap closes when its domain switches. Test a domain's rules in its own phase.

**Gaps between B6 and the claiming phases (uploads are real, three of their owners are not)** — the apply modal's part is closed by B11 (an application claims its upload): the
apply modal, the candidate signup and both logo pickers upload to B2 and get the server's checks and
messages now (owner decision), but their domain is still mocked, so nothing claims the upload: it
stays under `tmp/` until the daily sweep (B7) or the bucket's lifecycle rule removes it. An
application made in the dev app keeps a mock resume key, so its Preview/Download says "This file is
no longer available" (demo applications open fine: `db:seed:files`). A logo picked on the company
profile or in company signup shows its local preview only (claimed in B7/B8).

**Gaps after B11 (jobs, applications and evaluations are real; analytics and exams are not)** — owner accepted, 2026-10-03:
(1) **Analytics (B12) still read the in-app mock:** the recruiter's and the company's analytics show the demo seed's numbers, not what the server holds.
(2) **Exam results and imports (B14) still read the in-app mock:** an exam import works only on the seeded demo jobs (their ids are the same in both), its results vanish on reload, and a job created on the server answers "We couldn't find that job" at import. The server does refuse removing an exam stage that has results or an import batch in Postgres.
(3) **The mocked analytics' job-owner lists** know a recruiter only as the mock last saw them.
Closed by B12 (2026-10-03): gaps (1) and (3). Closed by B14 (2026-10-04): gap (2).
Closed by B10 + B11: gaps (1)–(3) of the B9 list, gaps (1) and (4) of the B8 list (hiring notices reach the bell; a disabled company's jobs leave the board), and the "nothing claims the upload" gap of the apply modal.

**Gaps after B9 (the team is real; jobs and applications are not) — closed by B10 + B11, kept for history:**
(1) **Job counts on a recruiter's card come from Postgres, the "Their jobs" list from the in-app mock** — they agree only for untouched seed data.
(2) **A reassignment moves the Postgres jobs only:** the receiver gets a real notice, but the mocked `/recruiter/jobs` and `/admin/jobs` still show the old owner until B10.
(3) **A job created in the dev app lives in memory**, so the server lets its owner be disabled without a reassignment.
(4) **A recruiter created, disabled or deleted for real** shows in the mocked analytics and job-owner filter as the mock last knew them (a new one appears there after signing in once).
Closed by B9: gaps (2) and (3) of the B8 list below.

**Gaps after B8 (approvals, templates, audit and notifications are real; team, jobs and applications are not):**
(1) **The bell shows only what the server wrote** — approvals, company changes, "company enabled again". A notice produced by a still-mocked domain (new applicant, stage change, close request, jobs reassigned…) is written to the browser's memory, which the bell no longer reads; each kind appears for real when its domain switches (B9–B11). The seeded demo notices are in Postgres and do show.
(2) **Audit rows written by a still-mocked domain** (recruiter created / updated / deleted, jobs reassigned — B9) never reach `/admin/audit` or `/super/audit`.
(3) **A recruiter approved for real is missing from the mocked team list** (`/admin/recruiters`, B9) until they sign in once (the transition bridge copies them then).
(4) **A disabled company's jobs are still on the public board** — the board is mocked until B10; its people are signed out and refused at login for real.
(5) **A template saved on the server is offered in the mocked job form** (the list is real), and the job built from it lives in memory like every mocked job.
(6) **A full page reload with a dead cookie shows the plain login page** — the reason (disabled, company disabled…) is given on the login attempt. Inside the app the reason is shown at once.
(7) Copy slip, not changed: the super-admin Companies page's no-results state says "No jobs match…".

**Gaps between B7 and B8 (closed by B8 — kept for history):** a company or recruiter who signs up in the dev app is a real row in Postgres and reaches "waiting for approval" — but the super-admin's Requests page and the company admin's Access requests tab still read the in-app mock, so they do not list it and cannot approve it until B8 (to try an approved account now, approve it by hand in Prisma Studio, or use the seeded ones). The "new request" notification is a real `Notification` row the mocked bell does not show yet. A candidate signup works end to end.

**Gaps between B5 and B7 (closed by B7 — kept for history):** (1) an account created by a signup in
the dev app lives only in the browser's memory — after verifying its email it is signed out, and it
can't log in on the server; (2) a login that answers `verify-email` opens `/verify-email`, which still
runs on the mock and can't finish for a server account (no seeded account is in that state); (3) a
recruiter created by an admin in the dev app (B9, still mock) exists only in memory. Every account
that exists in Postgres logs in for real, including an invited one (setup is on the server).

---

## Phase B0 — Review & commit the multi-company frontend · S

**Goal:** a clean, reviewed baseline before any server code.
**Read first:** `git status`, `git diff --stat`; [signup-and-approval-flow.md](signup-and-approval-flow.md).

**Build**
1. Add `.claude/`, `.mcp.json`, `skills-lock.json` to the root `.gitignore` (owner decision).
2. Owner reviews the working tree (new files under `client/src/{types,lib/company,lib/gesture,lib/crypto,features/access,features/legal,pages/super,pages/legal}`, updated adapters, docs).
3. Run it (`cd client && bun run dev` — restart after any `client/.env` change) and walk the manual
   script below.
4. Green bar (§1 rule 9, client only).
5. Owner approves → commit on `jaydeep` (conventional message, e.g.
   `feat: multi-company platform — company/recruiter signups, email codes, approvals, super-admin`),
   push, open a PR to `main`.

**Manual test script**
- Signup page shows three cards (Candidate / I recruit / I run a company).
- Company signup (`/signup/company`) → Dev inbox shows the code → verify → "your company is in the review queue".
- **Reach `/super`** (full steps: [signup-and-approval-flow.md §11.1](signup-and-approval-flow.md)):
  on `/login` hover a full circle around the lens logo (24–120 px from its centre, one smooth loop,
  < ~3.5 s) → `• • •` field → your passphrase (the one whose SHA-256 is in `client/.env`; never
  written in any file) → Enter → gold ring → `/super` → Requests → approve the new company.
- **Gate scenarios** (each should behave exactly so):
  | Do | Expect |
  |---|---|
  | Tiny circle hugging the logo / huge circle / very slow loop | nothing happens |
  | Wrong passphrase | field dissolves silently, no error, login card unchanged |
  | Escape, click elsewhere, or wait 20 s with the field open | field dissolves silently |
  | 3 wrong passphrases, then the right one | still dissolves (locked 5 min); reload clears the mock lock |
  | `rhea@hirelens.app` (the seeded super-admin) + any password in the normal form | "Invalid credentials" |
  | Demo buttons / role switcher | no super-admin anywhere |
  | Open `#/super` directly while signed out or as Neha | bounced, `/super` never renders |
  | Empty `VITE_SUPERADMIN_PASSPHRASE_SHA256` | the gate never opens |
- Log in as that admin → Recruiters → Access requests (empty) → recruiter signup with the company's website → verify → admin approves → recruiter logs in.
- Neha (demo admin) → Recruiters → Access requests shows Nikhil (clean) and fake "Amit Verma" (5 warnings).
- `/terms`, `/privacy` open from both signup wizards and footers; names like *Joseph D'Souza* are accepted; size bands don't overlap.

**Done when:** PR merged; `main` demo-safe; memory.md entry.
**Docs to update:** memory.md; this checklist.

---

## Phase B1 — Server skeleton · M

**Goal:** an Express 5 + TypeScript app that starts locally with bun, runs on Vercel's Node runtime,
answers `/api/health`, returns errors in the agreed shape, and has a test harness.
**Depends on:** B0. **Read first:** architecture.md §1–§2, env-setup.md §0 and §6, `server/package.json`,
`server/.env.example`, `client/src/lib/api/client.ts` (`ApiError`).

**Build**
1. `server/package.json`: `"type": "module"`; scripts `dev` (`bun --watch src/local.ts`), `test`
   (`bun test`), `typecheck` (`tsc --noEmit`), `db:*` (B3). Dependencies via **bun** only; make
   sure no `package-lock.json` exists. Drop `dotenv` if nothing needs it (bun loads `.env`).
2. `tsconfig.json`: `rootDir: src`, `strict`, `module`/`moduleResolution` `NodeNext` (or `Bundler`),
   `types: ["node"]`. No Bun-only APIs in `src/` (production runs on Node).
3. `src/config.ts`: read env **once**, validate with Zod, crash at start-up with a readable message
   naming the missing variable. No other file reads `process.env`.
4. `src/app.ts` (factory, no `listen`) → `src/local.ts` (listens on `PORT`, default 5000) and
   `api/index.ts` (Vercel function exporting the app). Middleware order: `helmet` → request id +
   one-line logger → JSON 1 MB → `cookie-parser` → `/api` routes → JSON 404 → error handler.
5. `HttpError(status, message, action?, code?, data?)` mirrors the client's `ApiError` (incl. the
   login codes `verify-email`, `setup-account`, `pending-approval`, `request-rejected`,
   `company-disabled`, `company-not-found`, `company-ambiguous`, `cooldown`). Zod errors → 400 with
   the first readable issue; Prisma unique violation → 409; anything else → 500 "Something went
   wrong on our side — please try again." (details only in the log).
6. `validate({ body, query, params })` middleware.
7. `GET /api/health` → `{ ok: true, time }` (DB ping added in B3).
8. Client `vite.config.ts`: dev proxy `/api → http://localhost:5000` (not used until B4).

**Automated tests** (`server/test/health.test.ts`, `errors.test.ts`)
- `/api/health` → 200 JSON.
- Unknown route → 404 `{ error: { message } }`.
- A route throwing `HttpError(409, …, code)` → exact body; a thrown plain `Error` → 500 generic
  message, no stack in the body.
- Zod failure → 400 with a readable message.
- `config.ts` with `JWT_SECRET` removed → start-up error naming it.

**Manual scenarios**
| Scenario | Steps | Expected |
|---|---|---|
| Local start | `cd server && bun run dev`, open `http://localhost:5000/api/health` | `{ "ok": true, … }` |
| Missing env | rename `server/.env`, start | readable crash naming the variable |
| Vercel Preview | push the branch | the client preview still works (Root Directory is still `client`; the API goes live in B19) |

**Done when:** all above green. **Docs to update:** architecture.md §4 (server folder tree), memory.md.

---

## Phase B2 — Shared code (`shared/`) · M

**Goal:** one copy of every rule, imported by client and server.
**Depends on:** B1. **Read first:** the files listed under Move.

*(Done 2026-10-01 — these files now live under `shared/`; the list shows where they came from.)*
**Move:** `client/src/types/*`, `lib/validation/*` (Zod, incl. `names.ts`), `lib/pipeline.ts`,
`lib/company/*`, `lib/exam/*` except `extract.ts`/`mockOcr.ts`, `lib/scoring.ts` (the deterministic
heuristic is the interim server scorer in B6 until Gemini in B13), `lib/crypto/sha256.ts` only if
still needed.

**Build**
1. `shared/package.json` + `tsconfig.json`; no React, no DOM, no Node-only APIs.
2. Alias `@shared` in the client (Vite, TS, Vitest) and the server (tsconfig paths).
   ❓ ask if the alias doesn't resolve in the Vercel function build (fallback: relative imports or
   bundling the function).
3. Move files; leave temporary re-exports at the old client paths; update imports; delete the
   re-exports once nothing uses them.
4. Move their tests (`pipeline.test.ts`, `exam.test.ts`, `company.test.ts`, `scoring.test.ts`);
   `gesture` stays in the client (DOM-side UI logic).

**Automated tests:** the moved tests run from `shared/` (client Vitest picks them up); a server test
imports `matchCompany`, `checkMove` and the job Zod schema from `@shared`.
**Manual scenarios:** client `bun run dev` — signups, job form, Kanban still behave identically.
**Done when:** client 305 tests green; server typecheck green with `@shared` imports.
**Docs to update:** architecture.md §4 (folder tree), rules.md (where shared code lives), memory.md.

---

## Phase B3 — Database: Prisma schema, migrations, seeds · L

**Goal:** every mock table as a real table; a **base** seed (all environments) and a **demo** seed
(dev + tests only) that recreate the mock world with the same ids.
**Depends on:** B2. **Read first:** architecture.md §6, signup-and-approval-flow.md §13–§15,
`client/src/lib/api/store.ts`, `mockData.ts`, `mockPlatform.ts`, env-setup.md §1 (Neon).

**Build**
1. Prisma 7 + `@prisma/adapter-pg`; `prisma.config.ts`; the app uses the pooled `DATABASE_URL`,
   migrations the direct `DIRECT_URL` (Neon `dev` locally).
2. Tables: `User`, `Company`, `AccessRequest`, `VerificationCode`, `SetupTicket`, `AuditLog`,
   `EmailLog`, `Industry`, `PipelineTemplate`, `PlatformSetting`, `SharedHost`, `SecondLevelSuffix`,
   `CompanyNameStopword`, `FreeEmailDomain`, `SuperadminGate`, `RateLimit`, `Upload` (B6 claims),
   `Job`, `PipelineStage` (+ exam JSON), `Application`, `StageEvent`, `Evaluation`, `ExamImport`,
   `ExamResult`, `Notification`, `Resume`. Enums for roles, statuses, kinds.
3. Constraints: `User.email` unique among non-deleted (partial unique index); `Company.domainKey`
   unique among `pending|active|disabled` (partial index); `Company.adminUserId` unique; one
   application per (job, candidate); `PipelineTemplate` name unique per scope; one exam result per
   (application, stage, attempt). Indexes on every FK, `Notification(userId, read, createdAt)`,
   `AccessRequest(companyId, kind, status)`, `AuditLog(companyId, createdAt)`.
4. `prisma/seed/base.ts` — **every environment**: industries, 8 global templates, `PlatformSetting`
   values, lookups (shared hosts, suffixes, stop-words, free email domains), the super-admin from
   `SUPERADMIN_EMAIL` + `SUPERADMIN_NAME` (dev fallback `rhea@hirelens.app` / Rhea Menon; production
   refuses to run without them), **no password** (gate only).
5. `prisma/seed/demo.ts` — **dev + tests only**: companies `co-1…co-5`, users, jobs `job-1…job-11`,
   stage ids, applications, requests `req-1…req-4`, company template, notifications, audit rows —
   the same ids as the mock. One known password per demo account (bcrypt), written to a **private
   note outside the repo**. Refuses to run when `DATABASE_URL` points at the production branch.
6. Scripts: `db:migrate`, `db:seed` (base + demo), `db:seed:base`, `db:reset:dev`, `db:studio`.
   Both seeds idempotent (upserts).
7. `/api/health` adds a DB ping. Test helper: reset + seed the `dev` branch before each server test file.

**Automated tests**
- Migrate an empty database from zero.
- Seed twice → identical row counts.
- Partial unique indexes: a second live company for one domain → rejected; a second live account for
  one email → rejected; the same email after a soft delete → allowed.
- Base seed without `SUPERADMIN_EMAIL` in production mode → refuses; demo seed against a production
  URL → refuses.

**Manual scenarios**
| Scenario | Steps | Expected |
|---|---|---|
| Studio check | `bun run db:studio` | same companies, users, jobs, requests as the mock |
| Base only | `db:reset:dev` then `db:seed:base` | only super-admin, industries, templates, settings, lookups |

**Done when:** Prisma Studio shows the demo world; seeds idempotent.
**Docs to update:** architecture.md §6 ("as built"), env-setup.md (`SUPERADMIN_EMAIL`,
`SUPERADMIN_NAME`), memory.md.

**As built (2026-10-02) — what later phases must know** (full detail: architecture.md §6.1,
env-setup.md §8). Owner decisions of 2026-10-01 are marked ★.
- **27 tables**: the list above + `CandidateProfile` (the mock's `db.profiles`). 21 enums, 7 partial
  unique indexes, **64 CHECK constraints** (hand-written in the init migration).
- **Every table has normal + edge-case tests** (`server/test/db.tables.{accounts,hiring,platform}.test.ts`,
  126 of the 179 server tests; `test/helpers/factory.ts` builds valid rows). A later phase that adds
  a table, column or constraint adds its tests there — the suite fails on an unlisted table.
- **The database is the last line of defence.** A refusal there is a generic 500 (`P2003` foreign
  key, `P2039` CHECK), so every route validates first and answers a human message. Two things the
  database can NOT catch: **Prisma silently cuts a fraction on a whole-number column** (7.5 → 7;
  validate with Zod `.int()` — `evaluationSchema.score` in `shared/validation/formSchemas.ts` still
  lacks it: fix in B11), and **text with a NUL character** fails the insert (strip it or answer 400).
- ★ **Enums are real Postgres enums** storing the shared spelling (`full-time`); Prisma's TypeScript
  uses identifiers (`full_time`). **Every enum read/write goes through `server/src/lib/enums.ts`**
  (`enums.jobType.toDb(...)` / `.fromDb(...)`). `AuditLog.action` and `EmailLog.kind` are plain text.
- ★ **An application's stage is two columns**: `stageId` (foreign key to its own job's stage) or
  `outcome` (rejected / withdrawn / declined) — exactly one. B11 maps them to the API's single
  `stageId`. `PipelineStage`'s key is `(jobId, id)`.
- ★ **New ids** come from `newId(kind)` in `server/src/lib/ids.ts` (`job-…`, `app-…`, `u-…`); the
  database never generates one.
- ★ **Demo data lives in `shared/demo/`** (one copy for the client mock and the server seed).
  B16 moves it to the fake server together with the rest of the mock.
- ★ **One `DEMO_PASSWORD`** (server/.env) for every demo account — typed on `/login` since B5 (the demo buttons were removed).
- ★ **Seeds are add-only**; `db:reset:dev` + `db:seed` gives a pristine demo world.
- ★ **Production guard** = `NODE_ENV=production` or the `environment = "production"` marker row.
- ★ **Server tests run on the Neon `test` branch and wipe it** (changed 2026-10-02: they used to wipe `dev`; now `TEST_DATABASE_URL` / `TEST_DIRECT_URL`, swapped in by `test/helpers/env.ts` — `dev` is localhost only) (`test/helpers/db.ts`: call
  `resetAndSeed` in `beforeAll`). Never `await expect(p).rejects…` on a database promise in bun —
  it hangs; catch the error by hand.
- Other mappings the routes must do: company `industryId` null ⇄ `"other"`; `logoKey` ⇄ the logo
  URL (B6); phone lives on `User`; resumes are `Resume` rows (`CandidateProfile.resumeId`,
  `Application.resumeId` — both must be the candidate's OWN resume, a composite foreign key);
  `latestScore`, company names, recruiter names and an exam result's `candidateId` are derived at
  read time (`ExamResult` has no `candidateId` column).
- **Lifecycle columns must move together** (the database refuses a half-update): job `closed` ⇄
  `closedAt`, `closing` ⇄ `closeRequestedAt` (finalizing a close clears it); company `disabled` ⇄
  `disabledAt`, active/disabled ⇒ `approvedAt`; request approved/rejected ⇄ `reviewerId` +
  `reviewedAt` (+ a reason when rejected), pending ⇒ `verifiedAt`; a `rejectionReason` only with the
  `rejected` outcome, a `declineReason` only with `declined`; email `sent` ⇄ `sentAt`; a resume's
  score ⇄ `scoredAt`. A stage id can never be `rejected` / `withdrawn` / `declined`.
- **Races are settled by the database** (unique indexes): double signup, double apply, double "send
  code", double exam attempt → the loser gets `P2002` (409). B11's card move = a conditional
  `updateMany` ("only if it is still in the stage I saw"), count 0 → 409.
- ~~**Demo resumes have no files** in B2 — B6 decides whether to upload sample PDFs.~~ B6: `bun run db:seed:files` uploads one generated PDF per demo resume (owner decision).
- **`EmailLog.text` would hold codes in plain text** — B7 should mask the code when
  `EMAIL_MODE=send` and keep it readable only in `log` mode (tests).
- `bun run db:migrate` (`prisma migrate dev`) is interactive — the owner runs it in a terminal;
  `prisma migrate reset` needs the owner's consent when an agent runs it.

---

## Phase B4 — Client HTTP layer + MSW fake server + transition bridge · M

**Goal:** the plumbing that lets later phases switch one domain at a time without breaking the app
or the 305 tests. No domain switches yet.
**Depends on:** B1 (B3 for manual checks). **Read first:** §3 above; `client/src/lib/api/client.ts`,
`index.ts`, `store.ts`; `client/src/test/{setup.ts,render.tsx,fixtures.ts}`; architecture.md §3.

**Build**
1. `lib/api/http.ts`: base `VITE_API_BASE_URL` (default `/api`), `credentials: "include"`, JSON;
   non-2xx → `ApiError` from the §1 rule 10 body (keep `code`/`data`); network failure → "Can't reach
   the server — check your connection and try again."; 401 on an authenticated call → clear the
   session and go to `/login`.
2. `bun add -d msw` in `client`; `client/src/test/msw/server.ts` (`setupServer`, `onUnhandledRequest:
   "error"`), started in `src/test/setup.ts`; test base URL `http://localhost/api`.
3. `client/src/test/fake-server/`: `session.ts` (the acting user for MSW handlers — set by the login
   handler and by `renderApp`/fixtures that already set the session) and an empty handler list per
   domain. Handlers call the **existing mock functions** with the fake session's user as the actor.
4. `lib/api/transition.ts` (dev app only): after login / session restore, upsert the signed-in user
   and their company into the mock `db` (see §3). No-op under tests.
5. One throw-away proof: route `GET /api/health` through `http.ts` in a test with an MSW handler.

**Automated tests:** `http.test.ts` — success JSON; error body → `ApiError` with `code`/`data`;
network error message; 401 clears the session. The 305 existing tests unchanged and green.
**Manual scenarios:** client dev server with the server running and stopped — the app still works
entirely on the mock (nothing switched yet).
**Done when:** harness ready, all green. **Docs to update:** architecture.md §3 and §10 (MSW + fake
server), memory.md.

**As built (2026-10-02) — what later phases must know** (detail: architecture.md §3.1).
- **Switching an adapter:** body → `http.get/post/put/patch/delete<T>(path, body?, { query?, auth? })`;
  the old mock body moves to `client/src/test/fake-server/` and its route is added to that domain's
  list in `fake-server/handlers.ts` as `respond(() => mockFn(requireFakeSession().id, …))`.
- **Public endpoints pass `{ auth: false }`** (login, signups, verify, lookups, the gate) — otherwise
  their 401 would sign the user out and show "Your session has ended".
- **MSW is version 3**: the option is `onUnhandledFrame: "error"` (v2 called it `onUnhandledRequest`).
  MSW does not show the request's `credentials` flag to a handler — assert it on a `fetch` spy.
- **Tests use `http://localhost/api`** (`test.env` in `vitest.config.ts`); a per-test route is
  `server.use(http.get(`${API}/…`, …))` with `API` from `test/msw/server.ts`.
- **The fake session is set by `renderApp`** and cleared before every test. A test that sets
  `useSessionStore` by hand and then calls a switched adapter must also call `setFakeSession(user)`.
- **`bridgeSession(user, company)` exists but nothing calls it** — B5 calls it after login and after
  session restore (owner decision: `/api/auth/me` doesn't exist before B5).
- ★ `testTimeout` is 15 s (owner decision): `JobForm.test.tsx` takes ~5 s in a full parallel run.

---

## Phase B5 — Auth core, sessions and RBAC (+ switch login) · L

**Goal:** real login with every account state from signup-and-approval-flow.md §8; the client's
login, sign-out and session restore run on the server.
**Depends on:** B3, B4. **Read first:** `client/src/lib/api/auth.ts` (`signInWithPassword`,
`refuseForStatus`, `claimEmail`), `users.ts` (`getAccountStatus`), `internal.ts` (`requireAdmin`,
`requireSuperAdmin`, `requireCompanyMember`), `stores/sessionStore.ts`, `routes/RoleRoute`.

**Build**
1. bcryptjs (cost 12); password rule = `passwordProblem` from `@shared`.
2. JWT `{ sub, role, companyId, tv }` in an httpOnly, `SameSite=Lax`, `Secure` (production) cookie,
   1 day. `User.tokenVersion` bump on disable, delete, password reset, company disable → logged out
   everywhere.
3. Middleware: `requireAuth` (loads the user; refuses deleted / disabled / pending / rejected /
   invited / company-disabled / stale `tv`), `requireRole(...)`, `requireCompanyAdmin`,
   `requireSuperAdmin`. The **actor comes only from the cookie**.
4. `POST /api/auth/login` — exact order and codes of §8.1 (same error for unknown email and wrong
   password; super-admin refused as "Invalid credentials"; status revealed only after the password
   matched). `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/me/account-status`.
5. Rate limits (counters in `RateLimit`, per IP + email): login 5 per 15 min, then locked 15 min.
6. **Switch the client** (§3 row B5): adapters → `http`; `sessionStore` restores the session with
   `GET /api/auth/me` on app start (RoleRoute shows a small loader meanwhile); mock bodies → fake
   server + MSW handlers. ~~The demo buttons now log in with the demo passwords from the private note
   (they stay until B18).~~ Superseded — see "As built": the buttons and the switcher were removed.

**Automated tests (Supertest)**
- Each login state → its status + `code` (active, unverified → `verify-email`, invited →
  `setup-account`, pending → `pending-approval`, rejected → `request-rejected`, disabled, company
  disabled, deleted).
- Unknown email and wrong password → identical body.
- Super-admin via the form → "Invalid credentials".
- Cookie flags (httpOnly, SameSite, Secure in production mode); `/me` without cookie → 401.
- `tv` bump → the old cookie is refused.
- `requireRole` wrong role → 403; wrong company → 404.
- Sixth failed login in 15 min → locked with the lockout message.

**Manual scenarios**
| Scenario | Steps | Expected |
|---|---|---|
| Login + refresh | log in as Amit (demo password), press F5 | still signed in (cookie + `/me`) |
| Sign out | sign out, press Back | `/login`, protected pages bounce |
| Pending admin | log in as Mohan (pending) | "your company is in the review queue" message |
| Disabled mid-session | in Studio set a recruiter `disabled` + bump `tokenVersion`, click anything | signed out with the disabled notice |
| Lockout | 6 wrong passwords | lockout message; right password refused until it ends |

**Done when:** every seeded state behaves as §8 against Postgres; tests green.
**Docs to update:** signup-and-approval-flow.md §16 (routes built), architecture.md §9.1b, memory.md.

**As built (2026-10-03) — what later phases must know** (detail: architecture.md §9.1b).
Owner decisions of 2026-10-03 are marked ★.
- ★ **Scope grew by two pieces pulled forward:** the **hidden gate on the server** (was B8 item 6) and
  an **invited recruiter's setup** — `POST /api/auth/setup`, `/setup/resend` and the hashed-code
  service (was B7 items 2 and 4). Reason: once login is real, anything that still signs in through
  the mock has no server cookie and is signed out on the first API call. **Not** pulled forward:
  `verify-email` routes, the three signups, real email (all B7).
- **Routes:** `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` ·
  `GET /api/me/account-status` · `POST /api/auth/setup` · `POST /api/auth/setup/resend` ·
  `POST /api/auth/superadmin`. Login, setup, the gate and `/auth/me` all answer
  `{ user, company }` (the company feeds `bridgeSession`).
- **Server layout:** `routes/{auth,me}.ts` (thin) → `services/{login,setup,gate,accountStatus}.ts`
  (the rules, ported from the mock) → `lib/{session,password,rateLimit,codes,email,audit,accounts,settings}.ts`.
  `middleware/requireAuth.ts` exports `requireAuth`, `requireRole(...)`, `requireCompanyMember`,
  `requireCompanyAdmin`, `requireSuperAdmin`, `actorOf(res)` and `assertSameCompany(actor, row.companyId)`.
  **Every later route:** guard → load the row → compare its company with the actor's (another
  company = the same 404 as a missing id) → Zod. The actor is `actorOf(res)` — never an id from the
  request. *(As built later: the routes and services compare `companyId` themselves; `assertSameCompany`
  is exported but no route calls it — audit GB-010, checked on 2026-10-11; `idor.test.ts` proves the 404.)*
- **Session:** cookie `hl_session`, httpOnly, `SameSite=Lax`, `Path=/`, `Secure` in production and on
  every Vercel deployment (`VERCEL` is set there; `NODE_ENV` is not), lifetime = `JWT_EXPIRES_IN`.
  JWT HS256 (pinned), `iss`/`aud` checked, payload `{ sub, role, companyId, tv }`. **Only `sub` and
  `tv` are trusted**: role, company and status are read from the database on every request.
- ★ **Logout bumps `tokenVersion`** — a copied cookie dies at once, and the user is signed out on
  every device. Setup completion bumps it too.
- ★ **Login rate limit:** 5 wrong tries per email in 15 min → that email locked 15 min (unknown
  emails are counted too); 20 wrong tries per IP in 15 min → that IP locked 15 min (**60 since B18**,
  and from B18 each try is counted before the password is compared). A successful
  login clears the email counter. `429` + `Retry-After`. Constants in `lib/rateLimit.ts`. The IP is
  `req.ip`; `trust proxy` is on only behind Vercel, so a hand-written `X-Forwarded-For` is ignored.
- ★ **Same-origin check** (`middleware/sameOrigin.ts`) on every non-GET `/api` request: a browser's
  `Origin` must be this site, and a body must be JSON (`415` otherwise). No `cors` package.
- **`GET /api/me/account-status`** answers `{ status }` — `active`, `disabled`, `invited`, `pending`,
  `rejected`, `deleted`, `company-disabled` or `missing` — for a genuinely signed cookie, so the
  person is told why. Everything else (`requireAuth`) answers one `401` that says nothing.
  ★ The client asks on page load and on **every route change**.
- **Codes** (`lib/codes.ts`): `crypto.randomInt`, stored as an HMAC keyed with the server secret,
  TTL / attempts / resend wait from `PlatformSetting`. `issueCode`, `tryIssueCode`, `checkCode`
  (counts a wrong try), `useCode` (inside the caller's transaction). **B7 reuses these** for
  `verify-email`. `lib/email.ts → sendEmail` only writes `EmailLog` (status `logged`) today —
  **B7 puts SMTP behind the same function**. ★ In local development the code is also printed in the
  server terminal (never in test or production).
- **Setup ticket:** a random token; only its SHA-256 is stored (`SetupTicket.id`), 30 minutes.
- **Gate:** `SUPERADMIN_PASSPHRASE_HASH` holds the bcrypt hash **base64-encoded** (a bcrypt hash is
  full of `$`, which `.env` loaders expand) — `bun run gate:hash` prints the line. Empty = the gate
  never opens. 3 wrong tries → 5 min (settings; since the audit fix of 2026-10-11 the timers can only
  be set to 3–10 tries and 1–60 minutes, and tries are counted before the passphrase is compared),
  plus 10 wrong tries per IP in 15 min. ★ Audited:
  `superadmin.login`, `superadmin.login-failed`, `superadmin.gate-locked` (never what was typed).
  `VITE_SUPERADMIN_PASSPHRASE_SHA256`, `lib/crypto/sha256.ts` and its config getter are deleted.
- ★ **Demo logins and the role switcher are removed** (was B18). Log in by typing a demo email and
  `DEMO_PASSWORD`. Tests get their users from `test/fixtures.ts` (`DEMO_USERS`).
- **Client:** `sessionStore` no longer persists anything — the user comes from `GET /api/auth/me` on
  page load (`QueryProvider`), `RoleRoute` shows a loader until then. New adapters `getSession()`
  and `signOutSession()`; `getAccountStatus()` takes no id. The moved mock bodies are in
  `test/fake-server/auth.ts`; a test sets the fake gate with `setFakeGatePassphrase(…)`.
- **Not done here (deliberately):** the expiry sweep at login (B7), Turnstile (B18), demo aliases on
  the server (they exist only in the fake server), "Remember me" (★ stayed cosmetic here: always 1 day —
  **made real in B18 for `/login`**; the gate, setup and verify-email still give the 1-day cookie).
- **A request URL containing a NUL (`%00`) answers 400** for every `/api` route (`routes/index.ts`)
  — found by the hostile-id test: it reached Postgres and came back as a 500.
- ★ **The live Vercel site is frozen** on a branch from before B5 (it has no API until B19), so
  `main` can move on. Unfreeze in B19.

---

## Phase B6 — Files on Backblaze B2: logos, resumes, candidate profile · M

**Goal:** real file uploads straight from the browser to B2 (presigned), usable by the public signups
in B7 and by signed-in users; the candidate profile and resume on the server.
**Depends on:** B5. **Read first:** architecture.md §1 (storage) and §9.1, env-setup.md §2 (B2),
`client/src/lib/api/upload.ts`, `users.ts` (`getProfile`, `updateProfile`, `updateResume`),
`types/company.ts` (`logoKey`), `types/user.ts` (resume key).

**Build**
1. `src/lib/storage.ts` (AWS SDK v3, B2 S3 endpoint): presigned PUT, presigned GET (short TTL),
   HEAD, copy, delete. Keys `STORAGE_PREFIX/{resumes|logos|tmp}/<owner|random>/<random>`.
2. `POST /api/uploads/presign { kind: "resume" | "logo", contentType, size }`:
   - signed-in → a final-prefix key; not signed in (signup) → a `tmp/` key, rate-limited per IP;
   - type/size checked server-side (resume PDF ≤ 5 MB; logo PNG/JPG/WebP ≤ 1 MB);
   - an `Upload` row (key, kind, size, owner or null, expiresAt).
3. `POST /api/uploads/confirm { key }` → HEAD the object: exists, size and type match.
4. **Claim rule:** a signup (B7) or profile save receives the `tmp/` key, and in the same transaction
   copies it to its final key, deletes the tmp object and stores the final key. Unclaimed tmp
   uploads are deleted by the daily sweep (B7) — **owner step:** add a B2 lifecycle rule for the
   `tmp/` prefix (delete after 1 day) as a safety net.
5. `GET /api/files/:key` → access check (candidate: own resume; recruiter: resumes of applicants to
   their own jobs; company admin: applicants of their company's jobs; anyone: an **active**
   company's logo) → 302 to a presigned GET.
6. `GET/PATCH /api/me/profile`, `PUT /api/me/resume { key }` (keeps the old key until the new one is
   stored, then deletes it). **Interim scoring:** the deterministic heuristic from `@shared/scoring`
   (same numbers as the mock) until B13.
7. B2 bucket CORS for `http://localhost:5173` (+ Vercel domains in B19).
8. **Switch the client** (§3 row B6): `upload.ts` uploads with XHR to the presigned URL and reports
   real progress (the callback shape already fits); logos/resumes render through `/api/files/:key`.

**Automated tests**
- Oversize / wrong type → 400 with the UI's message; unauthenticated presign rate limit.
- Confirm with no object → 400; claim moves tmp → final and deletes tmp.
- `/api/files`: another candidate's resume → 403; a recruiter of another company → 403; own
  applicant's resume → 302; a disabled company's logo → 404.
- Profile update validation; replacing a resume deletes the old object.

**Manual scenarios**
| Scenario | Steps | Expected |
|---|---|---|
| Resume replace | candidate profile → upload a 1 MB PDF | progress bar moves; new file opens; old key gone from B2 |
| Too big | upload a 6 MB PDF | refused before upload with the size message |
| Private file | copy a resume URL, open it signed in as another candidate | refused |
| Tmp cleanup | presign as guest, don't sign up, run the sweep (B7) | tmp object deleted |

**Done when:** uploads and downloads work locally against B2 `dev/` prefix; tests green.
**Docs to update:** architecture.md §9 (uploads as built), env-setup.md §2 (tmp lifecycle rule,
CORS), pages-and-dataflow.md §7, memory.md.

**As built (2026-10-03) — what later phases must know** (detail: architecture.md §9.4). Owner
decisions of 2026-10-03 are marked ★. Test kit: `Resources/Testing Docs/Resume` (64 PDFs and look-alikes)
and `…/Logo` (24 images), one generator + README + `expected-outcomes.json`; the small ones are
copied into `server/test/fixtures/uploads/`.
- **Flow:** `POST /api/uploads/presign` → the browser PUTs to B2 (XHR, real progress) →
  `POST /api/uploads/confirm` → the owner **claims** the key. Every upload lands under `tmp/`;
  nothing under `tmp/` is ever served. Routes are open to guests (signups) behind `optionalAuth`.
- **The bucket enforces the presign:** `content-type` and `content-length` are signed into the URL,
  so B2 itself refuses a file of another size or type (proven by `storage.b2.test.ts`). Presigned
  POST does not exist on B2 — PUT only.
- **Four checks, cheapest first** (`shared/validation/upload.ts` + `server/src/lib/files/`): 1 browser
  (name, type, size) · 2 presign (the same again + rate limit: 20 / 15 min per guest address, 60 per
  user) · 3 first bytes (`%PDF-`, PNG, JPEG, WebP — at byte 0) · 4 content. A file refused at 3 or 4
  is deleted from B2 at once and answers `422` with what is wrong and what to do.
- ★ **Resume rules:** PDF only, ≤ 5 MB, ≤ **5 pages**; refused: not a PDF, damaged, password-protected
  (also owner-password-only), scripts / launch actions / attached files, empty page. ★ **Warnings,
  never refusals:** a scan (no text, has pictures) · "doesn't look like a resume" (rule-based:
  contact details, sections, other-document words) · "several people" (3+ emails). The candidate is
  asked "Upload this file anyway?"; kept files carry `Resume.warning`, shown as a badge to candidate,
  recruiter and admin. ★ A mostly non-English resume needs only contact + enough text. ★ The candidate
  signup picker is PDF only now (it offered .doc/.docx).
- ★ **Compression:** every accepted PDF is rebuilt (unreachable objects dropped) and its large JPEG
  pictures re-encoded (≤ 1600 px, quality 72); the smaller of original and result is kept, and only
  if the page count and the text survived. No original is kept. Measured: scan 1,429 KB → 88 KB,
  photo resume 3,145 KB → 646 KB, text resume −22 %. Logos are always re-encoded to a WebP ≤ 512 px
  (EXIF/location dropped, glued payloads gone); over 4000 px a side is refused before decoding.
- **Duplicates:** `Upload.sha256` / `Resume.sha256` hash the file **as uploaded**; the same file
  again for the same candidate points at the existing `Resume` (no second copy).
- **Replace:** the old resume (row + object) is deleted only when no application points at it —
  the one exception to "rows are never hard-deleted" (personal data).
- **Interim score:** `scoreResumeGeneral(file, readable)` — the server passes `readable` (it read
  the text), so a small but real resume is scored (the mock's "< 3 KB = unreadable" rule is gone
  server-side). A scan is stored unscored.
- **Files:** `GET /api/files/resumes/…` (candidate: own · recruiter: applied to a job they own ·
  admin: their company's jobs · super-admin: never) and `/api/files/logos/…` (public while the
  company is active) answer a 302 to a 60-second presigned GET, or `{ url }` with `?as=json`;
  `?download=1` = attachment. A row without an object answers 404 "This file is no longer available."
  Download names are RFC 5987-encoded (B2 answers 400 to a raw apostrophe — found by the smoke test).
- **Keys are logical** (`resumes/<user>/<random>.pdf`); `STORAGE_PREFIX` (dev / prod / test) is added
  inside `lib/storage.ts`. Tests swap in the in-memory fake (`test/helpers/fakeStorage.ts`) ★ and
  run one real round trip (`storage.b2.test.ts`, ~15 calls, prefix `test/`).
- ★ **Demo files:** `bun run db:seed:files` (add-only) gives the 48 demo resume rows a generated PDF.
  The mock's demo resume keys now equal the database's (`resumes/<candidate>/<app>.pdf`).
- **Schema:** migration `20261003120000_b6_uploads` (hand-written; `migrate deploy` on dev + test):
  enum `ResumeWarning`, `Resume.sha256|warning`, `Upload.fileName|sha256|warning`, 3 CHECKs (67 total).
- **For B7/B8/B11 (claims):** `services/uploads.ts → confirmedUpload(key, kind, ownerId)` returns a
  checked, unclaimed upload; copy it to its final key, set `claimedAt` in the same transaction, then
  delete the tmp object (see `services/profile.ts → setResume`). A guest upload has `ownerId = null`.
  B7's daily sweep must delete expired unclaimed `Upload` rows **and their objects**.
- **Owner steps:** B2 lifecycle rule for `dev/tmp/` and `prod/tmp/` (delete after 1 day) — the
  S3 API can't set it; CORS for `http://localhost:5173` was set through the API (B19 adds the Vercel
  domain). `sharp` (native) and `unpdf` on Vercel's Node runtime are unproven until B19.

---

## Phase B7 — Email + verification codes + all three signups (+ switch) · L

**Goal:** S1 for real; candidate, company and recruiter signups and invited-recruiter setup exactly
as the mock; real emails; the Dev inbox deleted.
**Depends on:** B6. **Read first:** signup-and-approval-flow.md §3–§8 and §13; `auth.ts` (every
signup function, `verifyEmail`, `completeAccountSetup`, `getSignupOptions`); `internal.ts`
(`issueCode`, `consumeCode`, `resendWait`, `sweepExpired`, `sendEmail`); `types/platform.ts`
(`EmailKind`); env-setup.md §3 (Gmail).

**Build**
1. `src/lib/email.ts`: `EMAIL_PROVIDER=gmail|resend`, `EMAIL_MODE=send|log` (tests always `log`);
   Nodemailer over Gmail SMTP; every message written to `EmailLog`; sent **after** the transaction
   commits (`waitUntil` on Vercel); a failed send never fails the request. Simple branded HTML per
   `EmailKind`; links use the hash router (`/#/verify-email?email=…`).
2. Codes: the service exists since B5 (`lib/codes.ts` — reuse `issueCode` / `checkCode` / `useCode`): 6 digits via `crypto.randomInt`, **stored hashed**; TTL, attempts and resend wait from
   `PlatformSetting`. `POST /api/auth/verify-email/send` (never reveals whether the email exists) and
   `POST /api/auth/verify-email` (returns `companyPending` like the mock).
3. `POST /api/auth/signup` (candidate) · `POST /api/auth/company-signup` ·
   `POST /api/auth/recruiter-requests` — matching from `@shared/company` with lookups **read from the
   DB**; `claimEmail` rules; flags computed at creation; audit rows; logo/resume claim (B6); one
   transaction each. `GET /api/lookups/signup` (industries, sizes, designations).
4. ~~Invited setup~~ — **built in B5** (`services/setup.ts`). Here it only starts sending its code by real email, which comes for free once `sendEmail` sends.
5. Expiry: `sweepExpired` as a service called on the relevant reads **and** a daily Vercel Cron
   (`vercel.json` → `POST /api/internal/sweep`, header `Authorization: Bearer ${CRON_SECRET}`),
   incl. the cascade that closes join requests of a rejected/expired pending company, and unclaimed
   tmp uploads.
6. **Switch the client** (§3 row B7). **Delete** `components/shared/DevInbox.tsx`, its `<DevInbox />`
   in `App.tsx`, `getOutbox`, the Dev-inbox hints in `VerifyEmailPage`/`SetupAccountPage` (`IS_MOCK_API`), and the Dev-inbox helpers in tests (`latestCode` reads from the fake
   server's outbox instead).

**Automated tests** — port every scenario of `client/src/lib/api/platform.test.ts` and `auth.test.ts`
to Supertest: one admin per website; recruiter match by website → name → LinkedIn, no match →
refused; pending company joinable (and cascade on reject/expiry); rejection cooldown (fake clock);
24 h unverified / 5-day pending expiry; code attempts/expiry/resend wait; one email = one account
(role-aware messages); flags present; `EmailLog` row per email; send failure doesn't fail signup.

**Manual scenarios** (use your own inbox; Gmail `you+tag@gmail.com` aliases give many addresses)
| Scenario | Steps | Expected |
|---|---|---|
| Candidate signup | `/signup/candidate` with `you+c1@gmail.com` | real email with a code → verified → signed in |
| Company signup | `/signup/company` with `you+ceo1@gmail.com` + a new website | code email → "in the review queue"; super-admin gets a "new company" email at `SUPERADMIN_EMAIL` |
| Recruiter, no match | recruiter signup with an unknown website/name | refused, link to company signup, nothing created |
| Recruiter, pending company | recruiter signup matching the company above | allowed; request waits for the company approval |
| Wrong code ×5 | enter wrong codes | attempts count down, then a new code is needed |
| Resend | resend immediately | countdown; after 60 s a new email |
| Invited recruiter | Neha creates a recruiter with your alias → log in with the temp password | code + new password screen → signed in |

**Done when:** real emails arrive locally; all ported tests pass; Dev inbox gone from the app.
**Docs to update:** signup-and-approval-flow.md (Dev inbox → real email, §16 routes), README +
FRONTEND-GUIDE (Dev inbox mentions), env-setup.md (`EMAIL_MODE`, `CRON_SECRET`), memory.md.

**As built (2026-10-03) — what later phases must know** (detail: architecture.md §9.1b).
Owner decisions of 2026-10-03 are marked ★.
- **Routes:** `POST /api/auth/signup` · `/company-signup` · `/recruiter-requests` (each `201
  { email, resendIn }`) · `POST /api/auth/verify-email/send` · `POST /api/auth/verify-email` ·
  `GET /api/lookups/signup` · `GET|POST /api/internal/sweep`. Layout: `routes/{auth,lookups,internal}.ts`
  → `services/{signup,verifyEmail,sweep}.ts` → `lib/{email,email/layout,turnstile,codes,rateLimit}.ts`
  (`emailTemplate.ts` was replaced by `email/layout.ts` in B15);
  body shapes in `shared/validation/signup.ts`.
- **Email (`lib/email.ts`):** `sendEmail(tx, mail)` writes the `EmailLog` row inside the caller's
  transaction; the `emailOutbox` middleware delivers a request's emails **after the response**
  (`waitUntil` on Vercel). A rolled-back transaction has no row, so nothing is sent; a failed send
  marks the row `failed` and never fails the request. `EMAIL_MODE=log` (tests, always) records only.
  In send mode the stored subject and text show `••••••` instead of the code. Later phases just call
  `sendEmail` with `{ to, kind, subject, text, code?, quote?, cta? }`.
- ★ **Every email is HTML + plain text** (`lib/emailTemplate.ts`, since B15 `lib/email/layout.ts`): one layout, one look per
  `EmailKind`; animated where the mail app allows it (Apple Mail, iOS Mail), a still elsewhere (Gmail,
  Outlook). Everything a person typed is escaped; no scripts, remote images or tracking; links only
  to `CLIENT_URL/#/…`, never carrying a code. A new `EmailKind` needs one entry in `LOOKS`.
- ★ **Email abuse limits** (`lib/rateLimit.ts`, `lib/codes.ts`): the 60-second resend wait is per
  account, and a restarted signup is a new account — so codes are also counted **per inbox**: 5 an
  hour and 10 a day, across every signup, login and resend (`429`). Per IP: 10 signups an hour, 20
  "send code" requests an hour (**50 and 100 since B18**). A signup checks the inbox **before** it
  creates anything (and, since the audit fix of 2026-10-11, after the form's own checks pass, so a typo
  does not spend the network's quota).
  ★ **Daily budget** (Gmail ≈ 500/day): after 400 emails sent in 24 h notices are stored as `failed`
  ("Skipped: the daily email budget is used up.") and only codes go out; at 480 codes stop too
  (`503` "We can't send emails right now.").
- ★ **Turnstile pulled forward from B18** for the three signups and "send code"
  (`lib/turnstile.ts → requireHuman`, body field `turnstileToken`; the client hook is
  `features/auth/Turnstile.tsx → useTurnstile`). Skipped only when `NODE_ENV=test`; an empty
  `TURNSTILE_SECRET_KEY` refuses everyone. Login, the gate and forgot-password get theirs in B18.
- **"Send code" never tells:** it answers `{ resendIn }` for an unknown, a verified and a waiting
  email alike, and inside the resend wait (the mock threw "A code was just sent" — only for real
  accounts). The fake server now behaves the same.
- **Verify:** *(since 2026-10-11 the body also carries the password chosen at signup, and every failure
  answers one 400 — see "Added by the audit" under B18)* a candidate (or a re-verification) gets `{ outcome: "signed-in", user, company }` and
  the session cookie; a company or recruiter signup gets `{ outcome: "awaiting-approval", … }`, its
  request moves to `pending` (5 days) and its reviewers get a `Notification` row and an email — in
  one transaction with the used code.
- **Claims:** the candidate's resume and the company's logo are claimed from the guest upload by
  key (`resumeKey`, `logoKey`): copied to `resumes/<user>/…pdf` / `logos/<company>/…webp`, the
  `Upload` row marked claimed, the tmp object deleted. **Adapter signatures changed** (rule 2):
  `CandidateSignupInput.resume` → `resumeKey`, `CompanyDetailsInput.logoUrl` → `logoKey`, plus
  `turnstileToken` on the three inputs and on `sendVerificationCode(email, token?)`.
- **Sweep (`services/sweep.ts`):** runs before every login (after the lock check), signup and code
  check, and from `/api/internal/sweep` — which also deletes expired uploads (row + file) and, since
  2026-10-11, the other daily clean-ups (§9.1d of architecture.md).
  Each request is expired in its own transaction with a conditional update, so two sweeps expire it
  once. **Mine:** a website whose registration merely *expired* (or was restarted unverified) is
  free at once; the 24 h cooldown applies only after a real rejection (the mock's intent — its
  `updatedAt` never moved, the database's does).
- **Cron:** Vercel Cron calls with **GET** (the plan said POST — both are accepted) and
  `Authorization: Bearer CRON_SECRET`; anything else answers `404`. The `crons` entry itself goes
  into the deployed `vercel.json` in B19 (today's project root is `client/`, where `/api` doesn't exist).
- **Client:** `auth.ts` is all HTTP now; the mock bodies are `test/fake-server/signup.ts`. Deleted:
  `components/shared/DevInbox.tsx`, `getOutbox`, `useOutbox`, `qk.outbox`, `IS_MOCK_API`. Tests read
  codes with `latestCode()` / `outbox()` from `test/fixtures.ts` (the fake server's in-memory outbox).
- **No schema change, no migration.** A skipped email reuses the `failed` status with a reason.
- ★ **Local dev sends real email to every address** (`EMAIL_MODE=send` in the owner's `.env`),
  demo accounts included — e.g. a demo account that must verify, or the seeded pending requests
  when they expire after 5 days. `EMAIL_MODE=log` switches it off.
- ★ **Super-admin in the dev database:** `SUPERADMIN_EMAIL` / `SUPERADMIN_NAME` are set in the
  owner's `.env`; tests remove both and keep the Rhea Menon fallback.
- **Not done here:** approval / rejection / company-disabled emails (B8 calls `sendEmail` with the
  kinds that already have a look), the bell reading real notifications (B8), `EMAIL_PROVIDER=resend`
  is written but unproven (no verified domain).

---

## Phase B8 — Approvals, company profile, super-admin, templates, audit, notifications, server gate (+ switch) · L

**Goal:** every company-admin and super-admin platform screen on the server; the hidden gate
checked server-side with a bcrypt hash.
**Depends on:** B7. **Read first:** `access.ts`, `companies.ts`, `superadmin.ts`, `templates.ts`,
`audit.ts`, `views.ts`, `notifications.ts`, `auth.ts` (`unlockSuperAdmin`);
signup-and-approval-flow.md §9–§12 and §16–§18.

**Build**
1. Company admin: `GET /api/admin/recruiter-requests`, `POST …/:id/approve`, `POST …/:id/reject`
   (reason required); `GET/PATCH /api/admin/company`; `POST /api/admin/company/change-requests`.
2. Super-admin: `/api/super/overview|requests|companies|industries` (+ approve / reject / status).
   Company disable bumps `tokenVersion` of its admin and recruiters; reason emailed.
3. Templates: `/api/templates` CRUD with the scope/permission rules (global = super-admin; company =
   its admin + recruiters).
4. Audit: `GET /api/audit?q=` (company rows for an admin, all rows for the super-admin), written in
   the same transaction as the change; never candidate data.
5. Notifications: `GET /api/notifications`, mark read / unread / all read (own only).
6. **Hidden gate on the server — built in B5** (`services/gate.ts`; what remains for B18 is Turnstile). As specified: `POST /api/auth/superadmin` compares the passphrase with a
   **bcrypt** hash in `SUPERADMIN_PASSPHRASE_HASH` (generate with a one-off `bun -e` command, never
   commit, never write the passphrase to a file); `SuperadminGate` counter (3 tries → 5 min); rate
   limit per IP; same silent failure for wrong / locked. Then **delete
   `VITE_SUPERADMIN_PASSPHRASE_SHA256`** from `client/.env`, `.env.example`, Vercel and
   `lib/config.ts` (`superadminPassphraseHash`); `lib/crypto/sha256.ts` too if unused. LensGate UI
   unchanged.
7. **Switch the client** (§3 row B8).

**Automated tests**
- RBAC matrix per route: candidate / recruiter / other company's admin / super-admin.
- Approve twice → 409; reject without reason → 400; approved recruiter can log in; rejected one sees
  the reason and the cooldown.
- Change request: website already used by another company → refused at request **and** at approval.
- Disabled company: members refused at login and on the next request; its jobs hidden from the board.
- Audit scoping (admin sees only own company); super-admin responses contain no candidate fields.
- Gate: right passphrase → super-admin cookie; wrong → 401 generic; 3 wrong → right one refused for
  5 min (fake clock).

**Manual scenarios**
| Scenario | Steps | Expected |
|---|---|---|
| Company approval | company signup (B7) → gate → `/super/requests` → approve | CEO gets an email; can log in; audit row |
| Recruiter approval | recruiter signup to that company → CEO → Recruiters › Access requests → approve | recruiter email; recruiter logs in |
| Reject with reason | reject a request with a reason | applicant sees the reason at login; retry blocked for 24 h |
| Name change | CEO → Company profile → request a new name → super-admin approves | new name shown everywhere |
| Disable company | super-admin disables co-2 with a reason | Ritu and Sanjay signed out; co-2 jobs gone from the board |
| Gate | draw the circle, right / wrong / 3× wrong passphrase | same behaviour as B0, but lock survives a reload |

**Done when:** all company-admin and super-admin screens run on the server; the client env no longer
has the passphrase hash. **Docs to update:** signup-and-approval-flow.md §11 (server gate as built),
env-setup.md §7, rules.md (passphrase rule), README/FRONTEND-GUIDE (gate note), memory.md.

**As built (2026-10-03) — what later phases must know** (detail: architecture.md §9.1b,
signup-and-approval-flow.md §16–§18). Owner decisions of 2026-10-03 are marked ★. Delivered in two
parts with a review stop between ★; the gate (item 6) was already built in B5.
- **Routes (24).** Company admin — `GET /api/admin/recruiter-requests` · `POST …/:id/approve` ·
  `POST …/:id/reject` · `GET` / `PATCH /api/admin/company` · `POST /api/admin/company/change-requests`.
  Super-admin — `GET /api/super/overview` · `GET /api/super/requests` · `POST …/:id/approve` ·
  `POST …/:id/reject` · `GET /api/super/companies` · `PATCH /api/super/companies/:id/status` ·
  `GET` / `POST /api/super/industries` · `PATCH /api/super/industries/:id`. Shared —
  `GET` / `POST /api/templates` · `PATCH` / `DELETE /api/templates/:id` · `GET /api/audit?q=` ·
  `GET /api/notifications` · `PATCH /api/notifications/:id/read` · `POST /api/notifications/unread` ·
  `POST /api/notifications/read-all`.
- **Layout:** `routes/{admin,super,templates,audit,notifications}.ts` (thin) →
  `services/{recruiterRequests,company,superadmin,views,templates,audit,notifications}.ts` →
  `lib/{notify,audit,email}.ts`; body shapes in `shared/validation/platform.ts`.
- ★ **One guard per prefix.** `/api/admin` = `requireCompanyAdmin`, `/api/super` =
  `requireSuperAdmin`, `/api/templates` = `requireCompanyMemberOrSuperAdmin`, `/api/audit` =
  `requireCompanyAdminOrSuperAdmin`, `/api/notifications` = `requireAuth` — set once with
  `router.use`, so a route added later can't be left open. A wrong role gets `403` even on a path
  that doesn't exist; the right role gets the plain `404`.
- **The company is never an id from the request.** Admin routes use the actor's own company
  (`companyIdOf(actor)`); another company's request or template answers the **same 404** as a
  missing one.
- **Deciding a request** (approve / reject / expiry sweep at the same moment): a conditional
  `updateMany … where status = pending`; count ≠ 1 → `409` "This request was already decided." (or
  "…has expired."). Two change requests at once: the database's unique index lets one through (`P2002` → `409`).
- **Reasons** (reject, disable): 5–300 characters (`REASON_MIN` / `REASON_MAX`), emailed to the person.
- **Company profile:** size, industry, city, founded year, about (50–1,000) and the logo save at
  once; the logo is a **checked upload's key** (`logoKey`: a key = new logo, `null` = remove, left
  out = keep) claimed like a signup's — `CompanyProfileInput.logoUrl` → `logoKey` (adapter signature
  changed, rule 2; `pages/admin/CompanyProfile.tsx` sends the key). Name / website / LinkedIn become
  a `company-change` request (one open at a time); the website is checked against other companies
  at the request **and again at approval**.
- **Disable a company:** status + `disabledAt`, `tokenVersion` bumped for every user of the company
  (signed out everywhere), the admin emailed the reason, ★ **its waiting recruiter requests closed
  and those people emailed** (the mock closed them silently). Enable: the admin is emailed and
  ★ **gets an in-app notice** ("… is active on HireLens again").
- **Logos of a company that isn't live** (pending review, disabled) are served to the super-admin
  only (`GET /api/files/logos/…` is behind `optionalAuth` now); everyone else gets the 404.
- **Super-admin answers hold counts, never people:** the overview and the company list carry
  numbers of recruiters and jobs only — no candidate, resume, score or note.
- ★ **No audit row for a candidate's email verification** (B7 wrote one for everyone): the audit log
  never holds candidate data and the super-admin reads every row.
- **Templates.** Global rows = the super-admin; a company's rows = its admin and recruiters, edited
  or deleted by the creator or the company's admin (`403` "You can't change this template."
  otherwise). The super-admin never sees a company's templates. Name 2–40, description ≤ 120,
  stages checked by `validatePipeline`. A company can't reuse a global name or one of its own;
  ★ **a global template may share its name with a company's** (refusing would tell the super-admin
  a company's template name). ★ **At most 20 templates per company** (`COMPANY_TEMPLATE_LIMIT`;
  the 21st answers `409`; global ones are not counted). The default template can't be deleted.
  A template is really deleted (jobs keep their own stages). The list is ordered: the default,
  the other global ones (oldest first, then by name), then the company's.
- **Audit log.** `GET /api/audit?q=` — newest first, at most 200 rows (`AUDIT_PAGE`); `q` (≤ 100
  characters) is searched in the summary, the actor's name and the action, ignoring case, with `%`
  and `_` taken as typed. A company admin gets their company's rows; the super-admin every row.
- **Notifications.** Each call works on the cookie's user's own rows; someone else's id is the
  same `404` as a missing one — for the super-admin too. No route creates or deletes one.
  ★ The list is the **newest 100** (`NOTIFICATION_PAGE`); ★ "Mark all read" marks **those 100**, so
  Undo (`POST …/unread` with their ids) restores exactly what changed. ★ **The bell refetches every
  15 seconds** (`NOTIFICATIONS_REFETCH_MS` in `hooks/useNotifications.ts`; owner decision 2026-10-18,
  replaces B8's 60 s) while the tab is visible, and again on window focus; marking one read
  re-reads the list afterwards, so a refetch already on its way can't bring "unread" back. Read /
  unread is a database column — it survives a refresh. ★ **Retention:** the daily sweep
  (`/api/internal/sweep`) deletes notifications that are **read and older than 90 days**
  (`NOTIFICATION_KEEP_DAYS`, counted from when they were written); an unread one is never deleted.
- **Who is told what (B8):** super-admins — a company registered and verified, a company asked for
  a change · a company's admin — a recruiter asked to join (once the company is active), the company
  was approved (+ "N recruiters are waiting"), a change was approved / rejected, the company was
  enabled again · a recruiter — their request was approved. ★ Rejections and expiries stay
  **email only** (the person has no account to log into). Table: signup-and-approval-flow.md §17.
- **Client.** The six adapters are HTTP and take **no actor argument**; `lib/api/views.ts` is
  deleted. Mock bodies: `test/fake-server/{platform,templates,audit,notifications}.ts`. Adapter-level
  tests wrap a call with `withActor(fn)` (`test/withActor.ts`: the first argument becomes the fake
  session); tests of a still-mocked domain read a user's notices with `notificationsOf(userId)`
  (`test/fixtures.ts`). `TEMPLATE_NAME_MAX`, `TEMPLATE_DESCRIPTION_MAX`, `AUDIT_PAGE`,
  `NOTIFICATION_PAGE`, `COMPANY_TEMPLATE_LIMIT` live in `shared/validation/platform.ts`.
- **Sign-out reason fix (client).** `sessionStore.endedNotice` keeps why a session was ended for
  the user; `RoleRoute` / `ProtectedRoute` pass it to `/login` (their own redirect used to replace
  the notice), and the account-status answer replaces the general "session has ended" notice.
- **No schema change, no migration.**
- **Tests:** `server/test/approvals.test.ts` (part 1) and `templates.audit.notifications.test.ts`
  (part 2); client `pages/admin/companyProfile.test.tsx` and the B8 cases in
  `lib/api/platform.test.ts`, `routes/session.test.tsx`. Both parts had one browser pass on the
  dev servers (headless Edge, seeded demo accounts, emails in log mode); part 2's: mark one read and
  mark-all + Undo each still there after a refresh, the bell badge, a saved company template offered
  in the job form and hidden from the super-admin, the audit pages of the admin and the super-admin.
- **Not done here:** the "its jobs hidden from the board" half of disabling a company (B10), the
  `recruiter.created/updated/password-reset/deleted`, `user.disabled/enabled` and `jobs.reassigned`
  audit rows (B9), event notifications and their emails (B9–B11, B15).

---

## Phase B9 — Company admin: team management (+ switch) · M

**Goal:** the admin's team screens on the server, company-scoped, with safe disable/delete.
**Depends on:** B8. **Read first:** `users.ts` (team functions, `canReceiveJobs`,
`reassignReceivers`, `assertEmailFree`), `users.test.ts`, `features/admin/ReassignJobsField.tsx`.

**Build**
1. `GET /api/admin/users` (the company's team + candidates who applied to its jobs, candidates
   read-only), `GET /api/admin/recruiters(/:id)` with summaries.
2. `POST /api/admin/recruiters` → `{ user, temporaryPassword }` (hash stored; shown once; status
   `invited`; company = the admin's own, body ignored); `PATCH …/:id`; `POST …/:id/reset-password`
   (→ invited, `tv` bump).
3. `PATCH /api/admin/users/:id/status` and `DELETE /api/admin/recruiters/:id?reassignTo=…`: every
   non-closed job (published, closing, draft) reassigned to an **active recruiter of the same
   company** in one transaction; receiver notified; audit; `tv` bump for the disabled/deleted user.
4. **Switch the client** (§3 row B9).

**Automated tests:** every rule in `users.test.ts` ported; cross-company attempts → 404; reassign to
a disabled/invited/other-company recruiter → 400; disable without reassignment while owning jobs →
409 (as the mock); temporary password never returned twice.
**Manual scenarios**
| Scenario | Steps | Expected |
|---|---|---|
| Create recruiter | Neha → Create recruiter with your alias | temp password shown once; login → code + own password |
| Disable with jobs | disable Amit | blocked until his jobs are reassigned to an active colleague; then signed out |
| Other company | as Ritu open Neha's recruiter URL | not found |

**Done when:** tests green; team screens on the server. **Docs to update:** architecture.md §9.1b / §9.2,
signup-and-approval-flow.md, pages-and-dataflow.md, prd.md, rules.md, memory.md.

**As built (2026-10-03) — what later phases must know** (detail: architecture.md §9.1b,
signup-and-approval-flow.md §5, §10, §16–§18). Owner decisions of 2026-10-03 are marked ★.
- **Routes (8),** all under the `/api/admin` guard (`requireCompanyAdmin`): `GET /api/admin/users` ·
  `PATCH /api/admin/users/:id/status` · `GET` / `POST /api/admin/recruiters` · `GET` / `PATCH` /
  `DELETE /api/admin/recruiters/:id` · `POST /api/admin/recruiters/:id/reset-password`.
  `routes/admin.ts` → `services/team.ts`; body shapes in `shared/validation/platform.ts`
  (`recruiterInputSchema`, `userStatusSchema`, `reassignQuerySchema`).
- **The team = recruiters who are `active`, `invited` or `disabled`.** A pending or rejected signup
  lives in Access requests and answers `404` on every recruiter route (the mock let an admin edit,
  reset or delete one by URL). Another company's recruiter = the same `404` as a missing one.
- **The temporary password** is made on the server (`crypto.randomInt`), stored only as a bcrypt
  hash, answered **once** (Create and Reset) and written to no log, email, notice or audit row.
  ★ It is **shown once to the admin**, who passes it on. ★ It **works for 7 days**
  (`TEMP_PASSWORD_DAYS`; new column `User.tempPasswordIssuedAt`, cleared when setup finishes): after
  that the login answers `403` "Your temporary password has expired." — only after the password
  matched — and the admin resets it. Null (an account from before B9) = no expiry.
- ★ **Create with an email somebody holds:** a rejected or never-verified signup is closed and the
  admin's account is created (no 24-hour wait for the admin); a verified request waiting to join the
  **same** company answers `409` "…already has a request to join your company" (approve it instead);
  any other live account answers `409` "already registered" / "candidate account".
- ★ **At most 20 creates an hour per admin** (`RECRUITER_CREATES_PER_HOUR`, `429` + `Retry-After`) —
  each create emails an address the admin typed.
- **Reset password:** new hash, `invited`, `tokenVersion` + 1 (signed out everywhere), **setup
  tickets deleted and unused codes retired** (a ticket from the old temporary password died only
  after 30 minutes before). ★ A reset on a **disabled** account stays disabled, and enabling it then
  gives `invited` — never `active` with a password the admin knows.
- **Edit:** a changed email clears `emailVerifiedAt` (verified at the next login) and retires codes
  and tickets sent to the old address. ★ The session is **not** ended and nobody is emailed (as the mock).
- **Disable / delete:** the status flips first, then every non-closed job (published, closing,
  draft) moves to the receiver — one transaction. The receiver must be another **active recruiter of
  the same company**, re-checked and held inside the transaction; no receiver → `409`
  "… still owns N jobs. Reassign them before …" (**409, as the mock** — this file said 400), a
  wrong receiver → `400`. `tokenVersion` + 1. Delete is a soft delete (`deletedAt`, status
  `disabled`); the email is free again. A second click on Disable / Enable changes and logs nothing.
  ★ **The block stays** when the company has no other active recruiter (the "no receiver" text now
  says Reset password locks the person out at once).
- **`PATCH …/users/:id/status` checks the company before the role:** another company's admin or
  recruiter, and a candidate who never applied to this company, answer `404`; the admin's own
  account `403`; a candidate who applied here `403`; a pending signup `409`.
- ★ **User management list:** the whole team + the **newest 200 candidates** who applied to the
  company's jobs (`USERS_CANDIDATE_PAGE`); a candidate row carries **id, name, email, role, status,
  joined date only**; a signup that never verified its email is left out.
- **Who is told what (B9):** the receiver of reassigned jobs — in-app `job-reassigned` (at most 5
  titles, then "and N more") · a new recruiter — email `recruiter-invited` · ★ a disabled recruiter —
  email `account-disabled` · ★ a reset recruiter — email `password-reset` (not while disabled).
  Nothing on edit, enable or delete. New `EmailKind`s: `account-disabled`, `password-reset`.
- **Audit rows:** `recruiter.created/updated/password-reset/deleted`, `user.disabled/enabled`,
  `jobs.reassigned` — each in the transaction of its change.
- **Client.** The eight team adapters in `users.ts` are HTTP and take **no actor argument**; mock
  bodies → `test/fake-server/team.ts` (+ `teamHandlers`); `RecruiterSummary`, `CreateRecruiterInput`,
  `RecruiterWithPassword` moved to `shared/types/user.ts`; `assertEmailFree` is gone. Copy changed on
  two screens (rule 2): `TempPasswordModal` (7 days, never emailed) and `ReassignJobsField` (the
  Reset-password hint).
- **Migration** `20261003180000_b9_temp_password` (hand-written, deployed to dev + test): the
  column; existing invited accounts start their 7 days at the migration.
- **Tests:** `server/test/team.test.ts` (22); client `lib/api/users.test.ts` (+5). One browser pass
  on the dev servers (headless Edge, emails in log mode): create → temporary password shown once →
  first login with code → reset signs the recruiter out → disable refused at login → delete;
  Amit's disable dialog offers only Sara; another company's admin gets "not found".
- **For B10:** a job must never be owned by a recruiter who is not active — create / update must
  re-check the owner inside its own transaction (B9 flips the status first, then reassigns).
  Reassigned jobs are Postgres rows; the mocked jobs screens don't show the move until B10.

---

## Phase B10 — Jobs, pipelines & templates in use (+ switch) · L

**Goal:** jobs and per-job pipelines on the server with every visibility and close rule.
**Depends on:** B9. **Read first:** `jobs.ts`, `jobs.test.ts`, `shared/pipeline.ts`,
architecture.md §9.2, prd.md (closing rules).

**Build**
1. Public list (**active companies only**, published jobs), job detail visibility (drafts: owner or
   company admin; disabled company: members only).
2. Create (company from the recruiter; the form's company ignored — S12); update with pipeline edits
   and `stageMoves` in one transaction (moved candidates notified); exam-stage guards.
3. Close request / withdraw (notify the **company's** admin); admin finalize (company-scoped;
   `keep-all` or `select` when confirmed > vacancies; auto-reject + notify the rest); admin list and
   overview (company-scoped).
4. **Switch the client** (§3 row B10).

**Automated tests:** pipeline validation (Applied first, final last, names), stage removal moves +
notices, exam guard, close request → finalize over capacity (both modes), another company's admin →
404, public board hides disabled companies and drafts.
**Manual scenarios**
| Scenario | Steps | Expected |
|---|---|---|
| New job from template | Amit → New job → "Store staff" template → publish | visible on the public board |
| Remove a stage with people | edit pipeline, remove a stage, choose target | cards moved, candidates notified |
| Close over capacity | request close; Neha finalizes with "select" | kept ones stay, others rejected + notified |

**Done when:** tests green. **Docs to update:** architecture.md §9.2 ("as built"), memory.md.

**As built (2026-10-03, with B11 in one chat) — what later phases must know** (detail: architecture.md §9.2).
Owner decisions of 2026-10-03 are marked ★.
- **Routes (11).** Public — `GET /api/jobs?q=&location=&type=&page=` · `GET /api/jobs/locations` ·
  `GET /api/jobs/:id` (behind `optionalAuth`). The company's people — `GET /api/jobs/mine` ·
  `POST /api/jobs` · `PATCH /api/jobs/:id` `{ input, stageMoves }` · `PATCH` / `DELETE
  /api/jobs/:id/close-request`. Admin — `GET /api/admin/jobs?q=&status=&ownerId=` ·
  `GET /api/admin/jobs/:id` · `PATCH /api/admin/jobs/:id/close` `{ choice }`.
- **Layout:** `routes/jobs.ts` + a block in `routes/admin.ts` → `services/jobs.ts` →
  `services/hiring.ts` (shared with B11: `toApiJob`, `lockJob`, `moveApplication`, `syncCapacity`,
  `companyAdminIds`); body shapes in `shared/validation/jobs.ts`. `lib/notify.ts` takes an optional
  `jobId` and has `notifyMany`.
- ★ **The public board is paged:** 24 jobs a page (`JOBS_PAGE_SIZE`), numbered pages, the page in the
  URL (`/#/jobs?page=2`); the answer is `{ items, total, page, pageSize, suggestion }`. Search,
  location and type run on the server over every job; "did you mean" is the server's too
  (`shared/suggest.ts`, the newest 500 public jobs as its word list). The search box waits 300 ms
  before asking. **Planned page change** (rule 2): `pages/public/PublicJobList.tsx` +
  `components/ui/Pagination.tsx`.
- ★ **Only the owner recruiter edits a job** (the mock checked nothing): a colleague and the company's
  admin get `403` "Only the job's owner can edit it."; another company's job is the `404` of a
  missing one. The same for the close request.
- ★ **A job in "closing" is locked** (`409` "…waiting for its close…"): the board still works, the
  form doesn't — the recruiter withdraws the request to edit. A closed job is `409` as before.
- **A draft needs only its title; a published job must pass the whole form** (`jobSchema`, the
  form's own messages) — at create, at Publish and on every later edit. The mock let a title-only
  draft be published.
- **The company is the recruiter's own** (the form's `company` is dropped). A job answer's `company`
  is the company row's name. Stage ids come from the browser and are checked (`[A-Za-z0-9_-]`,
  unique, `applied` first, `final` last — `validatePipeline`).
- **One job, one change at a time:** every write that touches a job, its stages or its applications
  takes the job's row lock first (`SELECT … FOR UPDATE`; an application takes it shared). An edit, a
  move and a close of the same job never interleave; a second close finds the job closed (`409`).
- **For B9's rule:** create and edit re-check, inside the transaction, that the owner is still an
  active recruiter of the company (the row is held, so a disable at the same moment waits and then
  sees the job).
- **Stage removal:** stages are updated / created, the applicants of each removed stage are moved
  (one `updateMany`, one timeline row and one notice each), then the removed rows are deleted — one
  transaction. An exam stage with results **or an import batch** can't be removed or made normal.
- **Final close:** rejects in bulk (`updateMany` + `createMany`), 30-second transaction.
- ★ **Audit rows:** `job.published`, `job.close-requested`, `job.close-withdrawn`, `job.closed` —
  counts only, never a candidate.
- **Who is told what (B10)** — as the mock, in-app only (emails: B15): stage removed → each moved
  candidate · close requested / withdrawn → the company's admin · job closed → the owner and every
  rejected candidate · vacancies changed across the capacity → the owner and the company's admin.
- **Client.** `jobs.ts` is HTTP, no actor argument; `getJobs` answers a page. Mock bodies →
  `test/fake-server/jobs.ts` (+ `jobHandlers`). Tests of the hiring domain use `test/hiring.ts`
  (the old shapes: it names who acts for one call and puts the page's session back).
- **No schema change, no migration.** The database's own checks matter: `closeRequestedAt` is set
  exactly while a job is closing, `closedAt` exactly when closed.
- **Tests:** `server/test/jobs.test.ts` (27); client `lib/api/jobs.test.ts` (+4),
  `pages/public/jobBoard.test.tsx` (5).

---

## Phase B11 — Applications, moves, evaluations (+ switch) · L

**Goal:** applying, the Kanban and evaluations on the server with every move rule and privacy rule.
**Depends on:** B10. **Read first:** `applications.ts`, `applications.test.ts`, `evaluations.ts`,
`pages/recruiter/KanbanBoard.tsx` (optimistic moves, undo), `shared/pipeline.ts` (`checkMove`).

**Build**
1. Apply (active company, published job, one per candidate/job, match score via the interim
   heuristic until B13); candidate list/detail with private fields stripped.
2. Board read (owner recruiter or company admin only); move (`checkMove` from `@shared`) in a
   transaction with stage event + candidate notice + capacity notice once per crossing + hire notice
   to the **company's** admin; optimistic-concurrency check → 409 "moved by someone else — refresh".
3. Decline offer; withdraw; evaluations (owner writes; owner + company admin read).
4. **Switch the client** (§3 row B11). The 10-second undo stays client-side (nothing is sent until it
   ends).

**Automated tests:** move matrix (±1, reject from anywhere, final only → offer declined, system
columns); concurrent move → 409; privacy of every candidate endpoint; capacity notice up/down/up once
per crossing; notices only to the right company; evaluations visibility.
**Manual scenarios**
| Scenario | Steps | Expected |
|---|---|---|
| Apply | Priya applies to a job | appears in Applied on the owner's board; no match score in her view |
| Two tabs | move the same card in two tabs | second move → "moved by someone else — refresh" |
| Capacity | fill vacancies | one "capacity reached" notice, no auto-close |

**Done when:** tests green. **Docs to update:** architecture.md §9.2, memory.md.

**As built (2026-10-03, with B10 in one chat) — what later phases must know** (detail: architecture.md §9.2).
Owner decisions of 2026-10-03 are marked ★.
- **Routes (10).** `GET /api/jobs/:id/applications` (the board) · `GET /api/applications` (a
  recruiter's own jobs) · `GET /api/applications/mine` · `GET /api/applications/:id` (candidate) ·
  `POST /api/applications` · `PATCH /api/applications/:id/stage` `{ stageId, fromStageId?, reason? }` ·
  `PATCH …/:id/decline` · `PATCH …/:id/withdraw` · `GET /api/applications/:id/evaluations` ·
  `POST /api/evaluations`. Layout: `routes/{jobs,applications}.ts` →
  `services/{applications,evaluations,hiring}.ts`.
- ★ **Apply: the profile's resume or another file.** `POST /api/applications { jobId, coverNote?,
  resumeKey? }`: with `resumeKey` (a checked upload) that file goes with **this application only**
  — it becomes the profile's resume only when the profile has none; without it the resume on the
  profile is used (`400` "Attach your resume to continue." when there is none). The same file again
  is stored once (`Resume.sha256`). **Planned page change:** `features/apply/ApplyModal.tsx` (two
  choices, the profile one preselected). The candidate, their name and email come from the session.
- ★ **One application per job, for good** — also after a withdrawal (`409`).
- ★ **At most 10 applications a day** per candidate (`APPLICATIONS_PER_DAY`, the `RateLimit` table,
  key `apply:user:<id>`; the 11th answers `429` with `Retry-After`).
- **Match score:** the interim heuristic (`scoreJobMatch`) once, at apply — until B13. Never in a
  candidate's answer (`toCandidate` strips `matchScore`, `matchFeedback`, `latestScore`).
- **Only the job's owner moves a card** (the mock checked nothing): the admin and a colleague get
  `403` "Only the job's owner can move candidates."; another company the `404`.
- **Moved meanwhile → 409.** The board sends the stage it showed the card in (`fromStageId`); a
  card that is somewhere else now (another tab, the candidate withdrew, a close) answers `409`
  "This candidate was moved by someone else." **Adapter signature changed** (rule 2):
  `updateApplicationStage(id, stageId, { reason?, fromStageId? })`; `KanbanBoard.tsx` passes it for
  the drag, the delayed (10-second undo) save and the save on leaving the board.
- **Capacity notice once per crossing:** counted under the job's row lock, so two moves at the same
  instant can't both send it.
- ★ **The board loads every applicant** (no paging) in a fixed number of queries — the job, the
  applications with their candidate / resume / timeline, and one `DISTINCT ON` query for the newest
  evaluation score. Measured on the Neon `test` branch: 1,000 applicants in about 600–830 ms.
  Known limit: a job with many thousands of applicants needs paging per column later.
- **Evaluations:** the owner writes, the owner and the company's admin read; the writer and the
  stage snapshot are the server's (the body's are ignored); ★ **none after the job is closed**
  (`409`); score 1–10 whole numbers, note ≤ 500.
- **The resume of an application** is opened through `/api/files` by the job's owner and the
  company's admin (B6's rule, now with real applications). An application's `resume` carries the
  file and its badge, no scores.
- **Who is told what (B11)** — as the mock, one notice per event, in-app only: applies → the
  candidate and the owner · moved / rejected → the candidate · reaches the final stage → also the
  company's admin · capacity crossed → the owner and the admin · candidate declines → the owner and
  the admin · recruiter marks declined → the candidate and the admin · withdraws → the owner ·
  evaluation → nobody.
- **Client.** `applications.ts` and `evaluations.ts` are HTTP, no actor argument; `ApplyInput` is
  `{ jobId, coverNote?, resumeKey? }`. Mock bodies → `test/fake-server/applications.ts`.
- **No schema change, no migration.**
- **Tests:** `server/test/applications.test.ts` (25); client `lib/api/applications.test.ts` (+4),
  `features/upload/uploadUi.test.tsx` (+3). One browser pass on the dev servers for B10 + B11
  (headless Edge, emails in log mode): the board from the server and a search, a job created,
  Priya applying with her profile resume (the modal's two choices), no score in her answer, a
  second apply refused, the owner's board, two moves from one stale stage (200 then 409), one
  capacity notice, the closing lock, the admin's close in the UI, the three audit rows, an
  evaluation refused after the close, the admin's notices still there after a refresh. It left one
  closed job ("Browser Pass Role …") with one application in the dev database.
- **Still open after B11** (flagged to the owner, not built): drafts can't be deleted; candidates get
  no email on a move or a close until B15.

**Hardening (2026-10-03, after the merge — a review of B11 against daily use).** Owner decisions ★.
- ★ **Other people's screens catch up by themselves.** When the bell's poll (15 s since 2026-10-18,
  owner decision, replaces B8's 60 s) brings a notice
  that wasn't in the last answer, every hiring query is invalidated (`invalidateHiringScreens`,
  `hooks/queryKeys.ts`; done inside `useNotifications`' query function, so it runs once per poll
  however many components use the hook). The four application queries and the bell also refetch when
  the tab gets focus back and the data is older than the 30-second stale time. No server change, no
  websocket. Measured in the browser pass: a new applicant and a reject each appeared on the other
  person's open page within one poll (57–59 s).
- ★ **A move inside its 10-second undo is saved when the tab is closed or reloaded** (`pagehide` →
  the same request with `keepalive`; `http.ts` takes `keepalive`, `updateApplicationStage` passes
  it). A crash or a lost connection can still lose it — the browser gives no guarantee there.
- ★ **Optional rejection reason.** The reject dialog has "Reason (optional)" (≤ 300,
  `REJECTION_REASON_MAX`); the move's `reason` is trimmed and cut on the server; empty →
  `DEFAULT_REJECTION_REASON` ("Not selected for this role."). The candidate reads it on Application
  Detail, the owner and the company's admin in the candidate panel ("Rejection message") — those
  screens already showed `rejectionReason`. The notice text is unchanged (no reason in it).
- ★ **A failed application isn't counted.** An apply that fails after the daily limit was counted
  gives the use back (`lib/rateLimit.ts → refund`; a use that had just locked the day unlocks it at
  9 of 10).
- ★ **Kept as they are:** Rejected and the final stage stay final (no reopen, no step back from the
  final stage). Not picked by the owner, so unchanged: only the owner recruiter moves cards (no
  reassignment without disabling the owner); the recruiter dashboard still loads every application
  of the recruiter's jobs (known limit, like the board).
- **No schema change, no migration.** Tests: `server/test/applications.test.ts` 27 (+2), client 385
  (+3 in `KanbanBoard.test.tsx`). One browser pass on the dev servers (headless Edge); it left one
  closed job "Browser Pass B11 fixes …" with Priya's rejected application, and a second closed one
  without applicants from a first run that stopped on a script slip.

---

## Phase B12 — Analytics (company-scoped) (+ switch) · M

**Goal:** analytics from SQL with the same numbers as the mock on the demo seed.
**Depends on:** B11. **Read first:** `analytics.ts`, `pages/admin/OrgAnalytics.tsx`, recruiter analytics page.

**Build:** recruiter analytics, one job's pipeline analytics, **company** analytics for the admin
(GROUP BY in SQL, company-scoped), platform counts for the super-admin (no candidate data).
**Switch the client** (§3 row B12).
**Automated tests:** numbers equal the mock's on the demo seed (fixtures computed once from the
fake server); other company's data never counted; super-admin overview has counts only.
**Manual scenarios:** compare each analytics page before/after the switch on a fresh demo seed — same
numbers.
**Done when:** tests green. **Docs to update:** memory.md.

**As built (2026-10-03) — what later phases must know** (detail: architecture.md §9.2, "Analytics").
Owner decisions of 2026-10-03 are marked ★. They change the mock's rules, so the numbers are **not**
the old mock's any more; the test fake server follows the same new rules.
- **Routes (3).** `GET /api/analytics/recruiter` (a recruiter's own jobs; an admin gets `403`) ·
  `GET /api/analytics/jobs/:id` (the job's owner or its company's admin; a colleague, another
  company and a missing id get the same `404` "We couldn't find that job.", like the board) ·
  `GET /api/analytics/org` (the company's admin). Layout: `routes/analytics.ts` →
  `services/analytics.ts`; shared rules in `shared/analytics.ts`.
- **Counted in SQL, scoped in the query.** Buckets by `GROUP BY` on where an application sits now;
  average days from `StageEvent` with `LEAD(at)` per application (the last event runs to now, each
  visit counts once). Every query filters on the session's company (and recruiter) — never an id
  from the request.
- **Platform counts for the super-admin** were already built in B8 (`GET /api/super/overview`) —
  nothing added.
- ★ **A day is a day in India** (`Asia/Kolkata`): an application at 1:00 am IST is on that IST date
  (the mock cut days at UTC midnight). Trend labels are "03 Oct".
- ★ **Drafts aren't jobs:** "Total jobs", a recruiter row's "Jobs posted" and "Applicants per job"
  count published, closing and closed jobs only.
- ★ **"Applicants per job" = the 10 jobs with the most applicants** (`TOP_JOBS`; the newest first
  among equals).
- ★ **A job in "closing" is open:** the recruiter's "Open jobs" = published + closing.
- ★ **"Former recruiters" row:** jobs whose owner isn't on the team any more (a deleted recruiter
  keeps their closed jobs) come as one last row (`former: true`, id `former`), so the rows add up
  to the totals. "Recruiters" counts the team only. Recruiter rows are ordered by name.
- ★ **Open screens keep up:** the three analytics queries refetch every 60 s and on window focus
  (`ANALYTICS_REFETCH_MS`, `hooks/useAnalytics.ts`) — the admin gets no notice for a new applicant
  or an ordinary move, so the bell alone didn't refresh them.
- **Unchanged from the mock** (offered, not picked): hires follow a job's current owner after a
  reassignment; the average wait is all-time and includes people still waiting; no date filter.
- **Client.** `analytics.ts` is HTTP with no actor argument; the hooks keep their signatures, so the
  pages didn't change for the switch. Mock body → `test/fake-server/analytics.ts` + three handlers.
  **Page changes (text only):** `RecruiterAnalytics.tsx` ("Open jobs" hint, "Your ten roles…"),
  `AdminDashboard.tsx` (the "Former recruiters" card is not a link). `OrgAnalyticsData` gained
  `former?: true`.
- **No schema change, no migration.**
- **Tests:** `server/test/analytics.test.ts` (13 — the SQL numbers against the same numbers worked
  out in plain code from the demo seed, the company scope, every refusal, the India day, a new
  applicant and a move showing at once, top 10, the former row); client
  `lib/api/analytics.test.ts` (+8). Server 562, client 393. One browser pass on the dev servers
  (headless Edge, 12 of 12): each tile equals the admin job list / the recruiter's applications /
  the Kanban columns, and after a move into the final stage "Hires" changed on Org Analytics, the
  Admin Dashboard and Recruiter Analytics without a reload (within 46 s). It left two applications
  of Priya in the dev database ("QA Engineer" in Exam, "Graduate Engineer Trainee" in the final
  stage).

---

## Phase B13 — AI resume scoring (Gemini) · M

**Goal:** replace the interim heuristic with Gemini, as architecture.md §9.1.
**Depends on:** B6, B11. **Read first:** architecture.md §9.1, `users.ts` (`scoreResume`,
`rescoreResume`), `shared/scoring.ts`.

**Owner decision (2026-10-03, B6):** Gemini also decides whether a file IS a resume. A file the
AI flags as not a resume is **refused and thrown away** (deleted from B2, never stored) — B6's
rule-based check only warns ("upload anyway?") and badges the file. Text extraction already exists
since B6 (`unpdf`, `server/src/lib/files/resumePdf.ts → pdfText`) — reuse it instead of `pdf-parse`.
**Owner decision (2026-10-03, B7): a pool of Gemini keys.** `GEMINI_API_KEYS` (server/.env, and Vercel by hand) holds several keys, comma-separated, in the order to try them; the least trusted account's key is last. Build the failover here: call with the first key; on `429` / quota, `401` / `403` (refused key) or a `5xx`, move to the next key for that request; remember a key that just failed for a few minutes so it isn't tried first again; never log a key; `GEMINI_API_KEY` (single) stays accepted as a pool of one. Tests: first key 429 → second answers; every key failing → the "Scoring is busy" answer; a key never appears in a log or an error.
**Owner decision (2026-10-03, AI plan): free tier only, 7–10 keys, four AI features in priority order.**
The pool is for surviving a failed key, not for volume (limits are per Google project; one key per
account). Billing stays off.

| # | Feature | Phase | Gemini calls |
|---|---|---|---|
| 1 | **General resume score** + feedback + "is this a resume?" — one answer | B13 | 1 per **new** resume file |
| 2 | **Match score** + feedback at apply | B13 | 1 per application |
| 3 | **Recruiter help:** a 3-line summary, strengths and gaps of the candidate for this job | B13 | **0 — returned by the same call as #2 and stored with it** |
| 4 | **OCR (Gemini vision) — a fallback only:** used when a PDF has **no text of its own** | B13 (scanned resumes) · B14 (scanned exam result PDFs) | 1 per scanned file / page |

- **#3 is free because #2 is stored.** The match call's JSON carries `{ score, feedback, summary, strengths, gaps }`;
  all of it is saved on the `Application` once, at apply, and never recomputed when a screen opens.
  New `Application` columns for the summary, strengths and gaps → one migration in B13.
  Shown **in the candidate panel** (the recruiter opens a card; the company admin reads it too) —
  a planned page change. **Never sent to the candidate**, like the match score.
- **#4 is a fallback, never the first step.** Always read the PDF's own text first (`pdfText`, free).
  Only a file with no text goes to Gemini vision. So a **scanned resume is scored too** (it keeps its
  `scanned` badge; before this decision it was stored unscored), and B14 uses the same rule for exam
  result PDFs. If vision fails or is held back, the resume stays unscored and can be re-run.
- **Never ask twice.** `Resume.sha256` (B6): the same file uploaded again reuses the stored score and
  feedback — no call. Every AI answer is stored; nothing is recomputed on a read.
- **How each key is handled.** `GEMINI_API_KEYS` in order; each key's state (resting until when) is kept
  in the database (the `RateLimit` table, e.g. key `gemini:key:<position>` — functions share no memory;
  no new table):

  | What happens | What the server does |
  |---|---|
  | Normal | use the first key that is not resting |
  | `429`, per-minute limit | rest that key for the wait Google states (about a minute), try the next |
  | `429`, daily limit | rest that key until the daily reset, try the next |
  | `401` / `403` (key refused) | switch the key off, log a warning with its **position** (never the key), try the next |
  | `5xx` | a short rest, try the next |
  | three keys failed for one request | stop: "Scoring is busy — try again"; the score stays empty and can be re-run |

- **Priority when keys are low** (most of the pool resting): only #1 and #2 (with #3 inside it) run;
  #4 is held back, so uploading and applying never break.

**Build:** text from `pdfText` (B6) → Gemini `GEMINI_MODEL`, strict JSON, Zod, clamp 0–100, 2–3 bullets; the
key pool above; never blocks upload/apply (score stays empty and can be re-run); the prompt treats the resume
as data (no instructions followed). Signup preview reads the tmp file from B2. Match score **with the
recruiter summary** at apply (#2 + #3). Scanned resume → vision fallback (#4).
**Switch the client** (§3 row B13). The heuristic stays only in the fake server.
**Automated tests** (AI module mocked): valid JSON → stored; invalid JSON → retry/empty score; the key
pool (see above: first key 429 → second answers; refused key switched off; three failures → "Scoring is
busy — try again"; a key never in a log); the same file again → no call; scanned PDF → vision is called,
a PDF with text → vision is **not** called; pool low → vision held back, score empty; match score,
summary, strengths and gaps never returned to the candidate.
**Manual scenarios:** upload a real resume → score + bullets; upload the same file again → instant, no
new call; upload a scanned PDF → scored through the fallback, badge kept; apply → the recruiter's panel
shows the match score with the summary, strengths and gaps; re-run a missing score.
**Done when:** tests green; a real score locally. **Docs to update:** architecture.md §9.1 ("as built"), memory.md.

**As built (2026-10-04) — what later phases must know** (detail: architecture.md §9.1, "As built").
Owner decisions of 2026-10-03 / 04 are marked ★. Where they differ from the plan above, these are right.
- **One door to the AI:** `server/src/lib/ai.ts → askAi(request)`. It answers the model's JSON, or
  `null` when nothing can be asked (budget, keys resting, timeout, a refusal). **`null` means "not
  scored yet"** — no upload and no application ever fails because of the AI. B13b and B14 call the
  same function. Prompts, answers and rules: `services/scoring.ts`.
- ★ **Groq is the backup provider** (`GROQ_API_KEYS`, `GROQ_MODEL` = `openai/gpt-oss-120b`): its keys
  sit behind the Gemini keys and are asked only when no Gemini key can answer. Text only — a scanned
  PDF waits for Gemini. 7 Gemini keys + 7 Groq keys in `server/.env` (the old fifth Gemini key was
  refused by Google and removed).
- **Key pool:** at most 3 keys per provider for one request, 12 s in all. 429 → rest for the
  provider's stated wait; 401 / 403 → rest 24 h (not "off for good": a fixed key comes back by itself);
  5xx → 30 s. State is a `RateLimit` row keyed by a hash of the key (`ai:key:…`), not by position, so
  editing the pool doesn't move the states. No new table.
- ★ **No AI for a guest.** The signup wizard's live preview is gone (`scoreResume` deleted). A
  signup's resume is stored unscored and analysed **after the email is verified**, after the response
  (`lib/background.ts`). A signup nobody finishes costs nothing.
- ★ **"Not a resume" needs two votes:** refused and deleted only when the rule check **and** the AI
  both say so (profile upload and apply: `422` "That file doesn't look like a resume."; signup: the
  file is removed after verification and the candidate gets an `account` notice). One doubt alone keeps
  the file with the badge. A file an application was sent with is never deleted.
- ★ **Apply waits for the AI** (before the transaction, never inside it): the application is saved
  with `matchScore`, `matchFeedback`, `aiSummary`, `aiStrengths`, `aiGaps`. No answer in 12 s → saved
  unscored.
- ★ **A missing score is filled in by the daily sweep only** (`retryScores`: applications of open jobs
  first, then resumes; the last 7 days; a file that can't be read is skipped). No recruiter button. A
  candidate can press "Analyze resume" while their resume has no score.
- ★ **Limits:** `aiResumeFilesPerDay` (5) new files a day per candidate; `aiDailyCalls` (1,000) for the
  platform — from 80% only match scores run. Both are `PlatformSetting` rows the super-admin edits.
- ★ **Super-admin "AI usage" page** (`/super/ai`): today's calls by feature, 7 days, every key by
  position and provider (working / resting until), what waits for the retry, and a form for the two
  limits (audited as `settings.updated`, target type `setting`). Counts only. It refreshes every 60 s.
- ★ **The resume text is sent as it is** (no stripping of contact details); the Terms and Privacy
  pages say what is sent and to whom.
- **The match is judged on the job as it was at apply.** Editing a job later doesn't re-score; the
  panel says "as they were when they applied".
- **A reused file reuses its SCORE, not a missing one:** the same file uploaded again while its stored
  copy is unscored is analysed then.
- **Client.** `users.ts`: `scoreResume` and `useScoreResume` deleted; `superadmin.ts`: `getAiUsage`,
  `updateAiSettings`. **Page changes:** `EvaluationPanel.tsx` (summary, strengths, gaps),
  `SignupResumeScore.tsx` (a note instead of a preview), `ResumeScoreCard.tsx` (one "not analyzed yet"
  state), new `pages/super/SuperAiUsage.tsx` + nav + route, Terms and Privacy text. The fake server
  keeps the heuristic.
- **Schema:** migration `20261003220000_b13_ai` (hand-written, deployed to dev + test): three
  `Application` columns, one CHECK (68 now), enum value `AuditTargetType.setting`. Settings
  `aiDailyCalls` / `aiResumeFilesPerDay` are in `BASE_SETTINGS` (10 settings now).
- **Tests:** `server/test/ai.test.ts` (27); `test/helpers/ai.ts` is preloaded so no server test reaches
  a provider. Server 589, client 395 (+2: `SuperAiUsage.test.tsx`). `bun run ai:check` (every key, one
  small question) and `bun run ai:check --real` (each key alone through the real scoring work). One
  browser pass on the dev servers with real AI calls (headless Edge), 14 of 14.
- **Still open, told to the owner:** the keys were pasted in chat (rotate before production);
  several Google accounts to widen a free quota can get accounts refused (one already was);
  `sharp` / `unpdf` / a 12-second AI wait on Vercel are unproven until B19; Vercel needs
  `GROQ_API_KEYS` and `GROQ_MODEL` added by hand.

---

## Phase B13a — Ctrl+K command palette · S

**Goal:** press Ctrl+K (Cmd+K on a Mac) anywhere inside the app → a search box in the middle of the
screen → type a few letters → jump to a page, run an action or open a job.
**Depends on:** B10 (jobs on the server). Not an AI feature: it never calls Gemini and never fails
because of a quota. **Read first:** design.md §3 (glass panel), §7 (motion), §8 (accessibility);
`client/src/layouts/AppShell.tsx`, `client/src/components/shared/navConfig.ts` (`NAV`),
`client/src/components/ui/Modal.tsx`; `server/src/services/jobs.ts` (the two word searches that exist).

**Owner decisions (2026-10-04):** built right after B13, as its own phase (not inside B13). It finds
**pages + actions + jobs** — not candidates, not team members.

**❓ ask first:** (1) the exact list of actions per role (proposal below); (2) should the palette also
open on the public pages for a guest (proposal: no — signed-in roles only); (3) keep a "Recent" group
(the last 5 things opened, kept in the browser) — proposal: yes.

**Build**
1. **Library:** `cmdk` (`bun add cmdk` in `client/`) — the list, the filtering and the keyboard
   handling. Styled by us; no other new dependency.
2. **One component, mounted once in `AppShell`** (so all four roles get it): `components/shared/CommandPalette.tsx`.
   Opens with Ctrl+K / Cmd+K and with a **search button in the top bar** (the only way in on a phone).
   Closes on Esc, on a click outside and after a choice.
3. **Groups, in this order**

   | Group | What is in it | Where it comes from |
   |---|---|---|
   | Recent | the last 5 pages / jobs this person opened | the browser (`localStorage`, per user id; the palette works without it) |
   | Pages | every page of the signed-in role | `NAV[role]` — the same list the sidebar uses, so the two can never disagree |
   | Actions | recruiter: *Create job* · admin: *Add recruiter*, *Company profile* · candidate: *Browse jobs*, *My profile* · everyone: *Notifications*, *Log out* | a small per-role list beside `NAV` |
   | Jobs | up to 8 jobs whose title matches | the server (step 4), asked only after 2 letters, 250 ms after the last key |

4. **Server:** `GET /api/search/jobs?q=` → at most 8 `{ id, title, location, status, companyName }`,
   title match first. `requireAuth`; what it searches depends on the session, never on the request:

   | Role | Searches | Enter opens |
   |---|---|---|
   | recruiter | their own jobs (what `/api/jobs/mine` lists) | `/recruiter/jobs/:id/board` |
   | company admin | every job of their company | `/admin/jobs/:id` |
   | candidate | published jobs of active companies (the public board's rule) | `/jobs/:id` |
   | super-admin | — (pages and actions only; the route answers an empty list) | — |

   `q` is 2–60 characters (Zod); a rate limit per user sized for type-ahead (proposal: 120 a
   minute) with the usual 429 body.
5. **Client adapter:** new `client/src/lib/api/search.ts → searchJobs(q)`, plus its fake-server
   handler for the tests. A request still in flight is dropped when the next letter is typed.

**Design (must be done properly — owner, 2026-10-04)**
- The panel is the glass recipe of design.md §3 over a dimmed, blurred page; the role's accent tint
  (design.md §2) marks the highlighted row; icons from `components/ui/icons.tsx` (one per group / row).
- A row: icon · name · a quiet hint on the right (the page's section, or the job's status badge and
  location). The typed letters are shown bold inside the name.
- A footer strip with the keys: `↑ ↓` move · `Enter` open · `Esc` close.
- States: the first open shows Recent + Pages + Actions (never an empty box); while jobs load, three
  skeleton rows in the Jobs group only; nothing found → the existing `EmptyState` tone, one line; the
  server failing hides the Jobs group and leaves pages and actions working.
- Motion: a short fade + slight scale in (design.md §7); none under `prefers-reduced-motion`.
- Phone: the panel becomes a full-width sheet from the top, rows at least 44 px tall, the keyboard
  hint strip hidden.
- Accessibility: focus goes into the box on open and back to where it was on close; arrow keys,
  Enter and Esc work without a mouse; `role="dialog"` with a label; contrast per design.md §8 in
  the app's one theme (design.md has no dark / light switch).
- The top-bar button shows the shortcut (`Ctrl K` / `⌘K` by platform) so people learn it exists.

**Automated tests** — server: each role gets only its own scope; another company's job is never
returned; a draft never reaches a candidate; `q` too short → 400; no cookie → 401. Client: Ctrl+K
opens and Esc closes; typing filters pages; Enter navigates; a job from the fake server is listed and
opens the right route for the role; the server failing still lists pages.
**Manual scenarios** (one pass, each role once): open with the keys and with the button; jump to a
page; open a job; run *Log out*; phone width.
**Done when:** tests green; the four roles work in the browser. **Docs to update:** design.md
(§6 — the palette as a component), pages-and-dataflow.md, FRONTEND-GUIDE, memory.md.

**As built (2026-10-04) — what later phases must know.** Owner decisions of 2026-10-04 are marked ★.
Where they differ from the plan above, these are right.
- **Files.** `client/src/components/shared/CommandPalette.tsx` (`CommandPalette` + `PaletteButton`),
  mounted once in `AppShell`; `lib/api/search.ts`, `hooks/useSearch.ts`, `hooks/usePalette.ts`,
  `lib/recent.ts`; styles at the end of `styles/glass.css`. Server: `routes/search.ts` →
  `services/search.ts → searchPaletteJobs`. New dependency: `cmdk` (used with `shouldFilter={false}` —
  the filtering and the bold letters are ours).
- ★ **Signed-in roles only**; a guest has no palette (the public layouts don't mount it).
- **Groups:** Recent (only while nothing is typed) · Pages (`NAV[role]`) · Actions · Jobs.
  ★ **Actions = the plan's list + the page's own.** A role action that is already a page of the
  sidebar is not listed twice (*Company profile*, *Browse jobs*, *My profile*, *Notifications* are
  found under Pages) — so the role actions are *Create job* (recruiter), *Add recruiter* (admin, opens
  `/admin/recruiters?new=1`) and *Log out* (everyone). **Mine**, told to the owner.
- **A page's own actions:** a page registers them with `usePageActions([...])` and they are run by the
  page's own handler, so a confirm or an Undo is never skipped. Registered today: the recruiter's
  board (*Edit this job*, *View public posting*, *Copy job link*), the admin's job page (*View public
  posting*, *Copy job link*), Notifications (*Mark all read*, with its Undo). Nothing destructive.
- ★ **Recent** = the last 5 pages / jobs opened THROUGH the palette, in `localStorage`
  (`hl:recent:<user id>`), **wiped at sign-out and when a session has ended** (`sessionStore`). On
  open, `GET /api/search/jobs?ids=` says which recent jobs can still be opened; the rest drop out.
- ★ **Unsaved work:** a page calls `useUnsavedWork(dirty)` (the job form does); a palette choice that
  leaves the page, or *Log out*, asks "Discard your changes?" first. The sidebar is unchanged.
- **It never opens on top of another dialog**; Ctrl+K is always swallowed inside the app (the
  browser's own shortcut never fires).
- **Server:** `GET /api/search/jobs?q=` (2–60 letters) → up to 8 `{ id, title, location, status,
  companyName }`, title matches first, then location (a candidate: also the company's name). Scope from
  the session: recruiter = own jobs of every status; admin = the company's; candidate = published jobs
  of active companies; super-admin = `[]`. 120 a minute per person (`search:user:<id>`, shared with the
  B13b searches) → `429`.
- **Tests:** server `search.test.ts` (7 of its 31); client `CommandPalette.test.tsx` (13). cmdk needs
  `ResizeObserver` and `scrollIntoView` in jsdom — stubbed in `src/test/setup.ts`.
- **Fixed on the way (owner said yes):** the board's existing "View the public posting" button opened
  `/jobs/:id` without the `#` (it landed on the landing page); it now opens `publicJobUrl(job.id)`
  (`lib/utils/jobLink.ts` — B19 changes that one helper when the URLs become normal).

---

## Phase B13b — Search by meaning (embeddings + pgvector) · L

**Goal:** search that understands what is meant, not only the typed words — "worked with payments"
finds a resume that says "Razorpay integration".
**Depends on:** B13 (the key pool, the budget and the "null = busy" rule of `server/src/lib/ai.ts`),
B10, B11. **Read first:** `server/src/lib/ai.ts`, `server/src/services/scoring.ts` (how B13 stores
once and retries at night), `server/src/services/jobs.ts` (the board's word search),
`server/src/lib/files/resumePdf.ts → pdfText`, design.md, §1 rules 4 and 5 of this file.

**How it works (plain words):** the text of a job or a resume is sent to Gemini **once**, which
answers a list of numbers (an *embedding*) that stands for its meaning. The numbers are stored in
Postgres (the `pgvector` extension, available on Neon). A search turns the typed words into numbers
the same way and asks Postgres for the closest rows. Comparing stored numbers costs no AI call.

**Owner decisions (2026-10-04):** built after B13a, as its own phase. Used in **four places**:

| # | Place | Who | AI call when used |
|---|---|---|---|
| 1 | A search box on the Kanban board: the applicants of **one job** | recruiter (owner), company admin | 1 per search (the typed words) |
| 2 | **Find candidates:** every applicant of your jobs (admin: of the whole company) | recruiter, company admin | 1 per search |
| 3 | The **public job board's** search box | guest, candidate | 1 per search |
| 4 | **Recommended for you** on the candidate dashboard | candidate | **0** — the profile resume's stored numbers against the stored job numbers |

**❓ ask first**
1. **The numbers:** searches per person and per IP an hour; the day's embedding budget (a new
   `PlatformSetting`, separate from scoring's `aiDailyCalls`, so searching can never use up the
   scoring budget). Before proposing them, read the embedding model's real free limits for the
   owner's keys in Google AI Studio (public figures — about 100 a minute and 1,000 a day per key —
   are unconfirmed since Google removed the tables from its docs).
2. **#2 is a new page** (`/recruiter/candidates`, `/admin/candidates`, one nav entry each) — confirm
   its name and place in the sidebar, and what a result row shows.
3. **#3:** may a guest use meaning search, or only a signed-in candidate (a guest keeps today's word
   search)? Proposal: guests too, behind the per-IP limit.
4. **#4:** how many jobs (proposal: 5) and whether it hides when the candidate has no resume.

**Build**
1. **Database (one migration):** `CREATE EXTENSION IF NOT EXISTS vector`; three small tables, written
   and read with raw SQL (Prisma has no vector type — `Unsupported("vector(768)")`):
   `JobVector(jobId, embedding, model, createdAt)`, `ResumeVector(resumeId, …)`,
   `QueryVector(hash, embedding, usedAt)`. Rows go with their job / resume (cascade). No vector index
   yet: every search is already narrowed by job, company or "published", so an exact scan is fast at
   this size (add HNSW only past ~10,000 rows).
2. **`embedText(text, "document" | "query")` in `lib/ai.ts`**, beside `askAi`: Gemini's embedding
   model (`GEMINI_EMBED_MODEL` in env; 768 numbers), the **same key pool and resting rules**, its own
   `embed` counter per India day, `null` when nothing can be asked. Groq has no embeddings — Gemini
   keys only. A key is never logged.
3. **When numbers are made (stored once, never on a read)**
   - a job: when it is published, and again when its title / description / requirements change;
   - a resume: once per **new** file (the same `sha256` reuses the stored row), after the response
     (`lib/background.ts`), from `pdfText`; a scanned PDF with no text gets **no** numbers — it is
     simply not found by meaning;
   - a search: the typed words, trimmed and lower-cased; `QueryVector` remembers them 30 days, so a
     repeated search costs nothing.
   - the nightly sweep fills what is missing (like `retryScores`), and
     `server/scripts/embedBackfill.ts` does it once for the rows that exist today.
4. **Routes** (all Zod-validated, rate-limited, `q` 3–200 characters)

   | Route | Scope (from the session, never the body) | Answers |
   |---|---|---|
   | `GET /api/jobs/:id/applications/search?q=` | the job's owner or its company's admin; another company → the same 404 | application ids in order of closeness |
   | `GET /api/search/candidates?q=` | recruiter: applicants of their own jobs · admin: of the company | a page of `{ applicationId, candidate name, job title, stage }` |
   | `GET /api/jobs?q=` (existing) | public | the same page shape as today, ordered by meaning when it could be asked, by today's word search when not |
   | `GET /api/me/recommended-jobs` | the candidate | up to 5 published jobs, not already applied to |

5. **A floor:** results less close than a fixed value (a constant in `shared/`, tuned once with the
   demo data) are left out, so a nonsense search answers "nothing found" instead of ten weak rows.
6. **When the AI can't be asked** (budget, keys resting, a timeout): the public board falls back to
   today's word search without a word about it; the two recruiter searches say *"Smart search is busy
   — try again in a minute"* and the board itself keeps working. Nothing ever fails because of it.
7. **Privacy and tenancy:** resume numbers are private like the match score — never in a candidate
   response; #4 shows a list of jobs **without any score or percentage** (a candidate must not read a
   "fit" number that could be mistaken for the recruiter's match score). #1 and #2 only ever compare
   resumes of applications to the actor's own jobs / company. Resume text already goes to Gemini for
   scoring (B13); embedding sends the same text — note it in the Privacy page if it lists what is sent.
8. **Super-admin AI page** (`/super/ai`, from B13): the day's embedding calls beside the scoring calls.
9. **Client:** `lib/api/search.ts` grows `searchApplicants(jobId, q)`, `searchCandidates(q, page)`,
   `getRecommendedJobs()`; `getJobs` is unchanged (the server orders differently); fake-server
   handlers answer a simple word match so the client tests need no vectors.

**Design (must be done properly — owner, 2026-10-04)**
- **Kanban box (#1):** one search field in the board's toolbar with a small "smart search" mark;
  matching cards keep full colour and get a thin accent ring, the rest dim to about 40 % — cards never
  move or disappear, so drag-and-drop and the stage counts stay true. A chip "6 matches · Clear".
- **Find candidates (#2):** the existing `DataTable` + `Pagination`, a large search field on top with
  three example searches as clickable chips while it is empty; a row opens the candidate panel on
  that job's board.
- **Public board (#3):** the search box people already know — no new control. When the answer came by
  meaning, a quiet line under the box: "Showing jobs that match what you meant".
- **Recommended for you (#4):** a row of the existing job cards on the candidate dashboard under one
  heading; no resume → a single line inviting an upload, not an empty block.
- Every one of them: a skeleton while loading, the existing `EmptyState` / `ErrorState`, the busy
  message as a `Banner`; glass panel recipe, phone width, keyboard reachable
  (design.md §3, §7, §8). Use the `frontend-design` skill for the new page.

**Automated tests** (embedding transport faked, like B13's AI helper) — a job published → one embed
call and a row; the same resume file again → no call; a scanned PDF → no call, no row; a repeated
search → no second call; every key resting → the board answers by words, the recruiter search answers
"busy"; the floor leaves weak rows out; **wrong company → 404** on both recruiter routes; a recruiter
never sees an applicant of another recruiter's job in #2; no vector, score or closeness value in any
candidate response; recommended jobs leave out closed jobs and jobs already applied to; the search
rate limits trip.
**Manual scenarios** (one pass): search "worked with payments" on a demo board → the right cards
light up; the same idea in different words finds the same people; a public search by meaning; the
recommended row for a demo candidate; switch the keys off (empty pool) → the board still searches by
words.
**Done when:** tests green; the four places work locally with real embeddings. **Docs to update:**
architecture.md §9.1 (embeddings "as built"), env-setup.md (`GEMINI_EMBED_MODEL`, pgvector on the
three Neon branches), prd.md, pages-and-dataflow.md, design.md, memory.md.

**As built (2026-10-04) — what later phases must know.** Owner decisions of 2026-10-04 are marked ★.
Where they differ from the plan above, these are right.
- **Model:** `GEMINI_EMBED_MODEL` = `gemini-embedding-2`, 768 numbers. Tested on all 7 keys. It reads
  8,192 tokens (`gemini-embedding-001` reads 2,048 and would cut a long resume); more numbers (1,536 /
  3,072) did not separate matches any better. It has no task type: a search is sent as
  `task: search result | query: …`, a stored text as `title: none | text: …`.
- ★ **Searching can never cost scoring its AI** (`lib/ai.ts → embedText`): the Gemini keys are shared
  and nothing else is — its own resting state per key (`ai:embedkey:<hash>`: a key that Google
  rate-limits for embeddings keeps scoring), its own budget (`aiDailyEmbeds`, 1,500) and counters
  (`ai:day:<India date>:embed-search|embed-store|embed-failures`), never `aiDailyCalls`. Past 80% of
  the budget typed searches stop (words only) and only stored texts are still read.
- **One table, not three:** `Embedding (kind, refId, model, textHash, embedding vector(768)?, createdAt,
  usedAt)`, `kind` = `job | resume | application | query`. No foreign keys (every other FK is
  RESTRICT and a replaced resume IS deleted) — rows whose owner is gone are removed by the sweep.
  Migration `20261004120000_b13b_embeddings` (hand-written, `CREATE EXTENSION vector`, deployed to dev
  and test by me): 28 tables, 69 CHECKs. Written and read with raw SQL. **Mine.**
- ★ **A scanned resume is found through its AI summary:** the resume's row is stored without numbers
  ("nothing to read"), and the application gets a row (`kind = application`) made from
  `aiSummary` + `aiStrengths` — never the gaps (they name what the resume does NOT show).
- **When numbers are made** (`services/embeddings.ts`, always after the response): a job when it is
  published and when its text changes (`textHash`); a resume once per file (profile upload, apply, a
  signup's file after email verification); the daily sweep fills what is missing (`fillEmbeddings`,
  15 s) and forgets searches unused for 30 days. `bun run ai:embed` does it once for what exists
  (`--check` asks every key, `--reread` reads every resume again).
- ★ **Words first, meaning below.** Names / emails (applicants) and the board's word search are
  answered as before; meaning matches are added after them. Meaning is asked for with **Enter**
  (never while typing), and a search someone already made is answered from the table (no AI call, no
  limit).
- ★ **No AI for a guest:** the public board's meaning search needs a login (`?smart=1` is ignored for
  a guest). **Similar roles** works for a guest because it compares stored numbers only.
- ★ **Limits** (both set on `/super/ai`, `PATCH /api/super/ai/search-settings`): `aiSearchesPerHour`
  (30 new searches an hour per person; a search that wasn't asked is given back) and `aiDailyEmbeds`
  (1,500 a day). Over a limit nothing is refused: the answer says `smart: "limit" | "busy"` and is by
  words.
- **Closeness is measured from the average** (`services/search.ts → centre`, `fit`): every text of one
  model is close to every other (a gibberish search scored 0.62 against a resume, a right one 0.63), so
  the average of all stored rows of that kind is taken away first. Floors in
  `shared/validation/search.ts`, tuned on the demo data: jobs 0.20, resumes 0.14, job↔job and
  resume↔job 0.15; with fewer than 8 stored rows the plain cosine is used (0.65 / 0.78). **Mine.**
- **The four places + one:** (1) `BoardSearch` on the recruiter's board and the admin's read-only one —
  matches get a ring, the rest dim, nothing moves; (2) **Find candidates** (`/recruiter/candidates`,
  `/admin/candidates`) — ★ everyone who ever applied, ★ one row per person (best application; equally
  close: one still in the pipeline, then the newest), a row opens the board with `?candidate=<application
  id>`; (3) the public board — a quiet line and a "Related to what you meant" block; (4) **Recommended
  for you** on the candidate dashboard — 5 jobs, no score, a line for no resume / not read yet / nothing
  close; ★ (5) **Similar roles** on a job's page (up to 4). ★ The palette offers "Find candidates
  matching …".
- ★ **Exact words in a resume** (added the same day, after the browser pass showed that "chess" found
  nobody — meaning is of the whole resume): the text read from a resume file is kept on its
  `Embedding` row (`text`, migration `20261004130000_b13b_resume_text`). On the Kanban box and Find
  candidates an applicant whose resume contains ★ **every** typed word (case-blind, from the start of a
  word; up to 8 words of 2+ letters) is listed **after names and before meaning**; ★ for a scan the AI's
  summary + strengths stand in; ★ Find candidates marks the row "Found in resume" — no snippet, the
  text never leaves the server. No AI call: it answers when the AI is busy or the hour's searches are
  used up. The text is deleted with the resume (`forgetResume`, at once). Older rows get their text
  from `fillResumeTexts` (daily sweep, `bun run ai:embed`) — the file is read again, the AI isn't.
- ★ **Demo resumes were made different** (`prisma/seed/files.ts`, `--refresh`): every demo candidate
  has one background (from a job they applied to) and one line of their own — forty copies of one page
  gave search nothing to tell apart.
- **Tests:** server `search.test.ts` (37; the embedding stand-in is `useFakeEmbeddings` in
  `test/helpers/ai.ts` — one direction per topic), 3 table tests for `Embedding`; client
  `smartSearch.test.tsx` (17). Server 629, client 425. One browser pass on the dev servers with real
  embeddings (headless Edge).
- **For B14 / B19:** Vercel needs `GEMINI_EMBED_MODEL` only if the default changes. ★ **Production is
  left for B19** (owner, 2026-10-04): its database is still empty (no migration has ever run there), so
  B19's `bun run db:deploy` applies every migration at once (this phase's create the `vector` extension),
  then the base seed and one `bun run ai:embed`. The embedding free
  quota is per Google project, not per key.

---

## Phase B13c — AI quality and safety · M

**Goal:** know that the AI judges well, not only that it answers; make a score repeatable and
traceable; keep who the candidate is out of the match; resist a resume that talks to the AI.
**Depends on:** B13, B13b. **Read first:** `server/src/services/scoring.ts`, `server/src/lib/ai.ts`,
`server/scripts/aiEval.ts`, `Resources/Testing Docs/AI eval/README.md`.
**Server part and client part built 2026-10-08** (see "Client part" below).

**Owner decisions (2026-10-08)**
| Topic | Decision |
|---|---|
| Blind match | Before the **match** call only, the email addresses, phone numbers, links and the candidate's own name are taken out of the resume's text and the cover note. This reverses B13's ★ "sent as it is" for the match. The general score and search by meaning still read the full text. |
| A scanned resume | **Accepted as it is:** a scan is sent as the file itself, so nothing can be taken out of it. Said on the Privacy page and in the viva. |
| A resume that talks to the AI | The model ignores it (the prompt, proved by `ai:eval`) **and** the recruiter and the company admin get a badge. The candidate never sees the badge. |
| `ai:eval` providers | A normal run tests Gemini; `--groq` runs the same set on the backup. |
| `ai:eval` pass bar | At least **90%** of the resumes in their expected band **and every** injection case held. |
| Model and prompt version | **Stored only** (two columns on `Resume` and on `Application`). No screen shows them. |
| Help chatbot | **Not planned** (owner, 2026-10-08). If it is ever wanted: signed-in users only, answers only from the Help page's text, its own daily budget so it can never starve scoring, never reads a user's data. A search box over the Help page's questions does most of the job with no AI at all. |

**As built — server**
- **Temperature 0** for both providers (`lib/ai.ts → AI_TEMPERATURE`; it was 0.2). The same resume
  gets the same score as nearly as a provider allows — `ai:eval` asks three pairs twice and reports
  the difference (0 to 3 points on 2026-10-08). No provider promises the same answer twice.
- **Traceability:** `askAiTraced` answers the model's JSON **and** the model's name. Every score is
  stored with `aiModel` and `aiPrompt` (`scoring.ts → PROMPT_VERSION`, now `"2"`) on `Resume` and on
  `Application`. **Raise `PROMPT_VERSION` whenever a prompt, a schema or what is sent changes, and
  run `bun run ai:eval`.** Rows scored before today have both empty.
- **Score bands in the prompt.** The match prompt names three bands — high 80–100, medium 50–79,
  low 0–49 — and the answer carries `band` before `score`; the stored score is brought inside the
  band the model named (`scoring.ts → MATCH_BANDS`). Found by the first `ai:eval` run: without this
  every partly fitting resume (a junior, a fresher, a neighbouring tool) scored 40–45, next to a
  chef's 0 — the order was right, the numbers were not.
- **Blind match:** `scoring.ts → blind(text, name)`. Emails → `[email]`, phone numbers (10–13
  digits; a span of years such as `2019 - 2023` is kept) → `[phone]`, links → `[link]`, the account's
  name (whole, and each word of 3+ letters) → `the candidate`. The cover note is stored as written;
  only what is **sent** is blind. The prompt tells the model the gaps are deliberate.
  **What it cannot do (say it in the viva):** a college, a city or a club can still hint at who
  someone is; a scan goes as the file; a name spelled differently on the resume than on the account
  is not found.
- **Text addressed to an AI:** `lib/files/resumeText.ts → addressesAi(text)` — a rule check, no AI
  call, run at the upload check next to the "is it a resume?" rules. Hidden text (white, tiny) is in
  a PDF's text like any other, so it is found too. Stored as `Upload.addressesAi` → `Resume.addressesAi`
  and sent as `resumeAddressesAi` on a recruiter's / admin's application only (`toCandidate` strips
  it). **Known limits:** an instruction in another language, a pasted list of keywords and the cover
  note are not flagged — the model still ignores them (`ai:eval` cases `hinglish`, `hidden-keywords`,
  `cover-note`).
- **`bun run ai:eval`** (`server/scripts/aiEval.ts`, cases in `aiEvalCases.ts`): 22 made-up resumes,
  5 jobs (React developer, accountant, store sales, staff nurse, data analyst), **32 (resume, job)
  pairs** with an expected band, **11 injection cases** (visible line, hidden white text, a typed
  closing tag, a ready-made JSON answer, role-play, steering the recruiter's summary, the cover note,
  Hindi in English letters, hidden keywords, the candidate-visible general score, an invoice that
  says it is a resume) and 3 pairs asked twice. It builds real PDFs and goes through `judgeMatch` /
  `judgeResume` — the app's own prompt, fence, blind match and checks. About 50 requests, counted in
  the day's budget. The report is written to `Resources/Testing Docs/AI eval/`.
  **Result 2026-10-08, prompt v2:** Gemini `gemini-3.5-flash-lite` **30 of 32 in band (94%), 11 of 11
  injection cases held**; Groq `openai/gpt-oss-120b` 30 of 32, 11 of 11. The misses are honest and
  stay in the report (a nursing assistant with no nursing registration and a statistics fresher were
  scored low where the set expected medium).
- **Schema:** migration `20261008120000_b13c_ai_quality` (hand-written, deployed to dev + test):
  `Resume.aiModel|aiPrompt|foundHeadline|foundSkills|addressesAi`, `Application.aiModel|aiPrompt`,
  `Upload.addressesAi`. No new CHECK.
- **Tests:** `server/test/aiQuality.test.ts` (11, fake AI): temperature 0 on both providers; model
  and prompt stored, empty when unscored; the band rule; `blind()`; the match call carries no name or
  contact detail while the general call still does; the badge reaches the board and **no** candidate
  route.

**Client part — built 2026-10-08** (as planned; tests in `client/src/features/ai/aiQualityUi.test.tsx`)
1. `features/kanban/EvaluationPanel.tsx`: a badge "This resume contains text addressed to an AI"
   when `resumeAddressesAi` is true, with one line under it: "The score ignores it. It can be a
   false alarm." Recruiter and company admin only.
2. Terms and Privacy pages: the match is blind (what is taken out, and that a scan is not); the
   general score and search still read the full text.
3. The fake server answers `resumeAddressesAi`; one client test for the badge.

**Rules every new AI feature must follow** (owner, 2026-10-08)
1. Call the AI only through `askAi` / `askAiTraced`. `null` means the feature is quietly
   unavailable: the button is disabled and the reason is shown (rules.md Rule 15). Nothing else
   ever fails because the AI is busy.
2. Its own daily budget and a per-user limit. **No AI for guests.**
3. Validate the answer with Zod. Anything a person wrote goes in as fenced **data**, never as
   instructions (`scoring.ts → fenced`, `DATA_RULE`).
4. A judgement is stored once and never recomputed on a read.
5. Recruiter-only AI output never reaches a candidate — **a test per candidate route**.
6. A fake-AI test, a case in `ai:eval`, and a per-feature counter on `/super/ai`.
7. Update the Terms and Privacy text.
8. Raise `PROMPT_VERSION` and run `bun run ai:eval` before the change is handed back.

**Docs updated:** architecture.md §9.1, env-setup.md (the command), memory.md,
`Resources/Testing Docs/AI eval/README.md` (how the set works, how to add a case, how to read a report).

---

## Phase B13d — Profile suggestions from the resume · S

**Goal:** the general resume call also reads the headline and the skills, and the profile page
offers them. **Depends on:** B13c. **Server part and client part built 2026-10-08.**

**Owner decisions (2026-10-08):** skills and headline **only** (no experience field, no work
history); **suggest, the candidate accepts** — nothing is written to the profile by itself.

**As built — server**
- **No extra AI call:** the general call's answer carries `headline` (the current or latest job
  title, under 80 characters, no name, no company) and `skills` (up to 15, copied as the resume
  writes them, never invented). A model that leaves them out still gives a score.
- Stored on the resume: `Resume.foundHeadline`, `Resume.foundSkills` — cleaned (no control
  characters, one space between words), bounded to the profile's own limits (80 / 40 characters),
  duplicates removed whatever their case. Nothing is kept from a file that isn't a resume.
- Sent as `found: { headline, skills }` on the candidate's **own** resume (`PUT /api/me/resume`,
  `GET /api/me/profile`); `null` while the resume has no score. Never on an application's resume, so
  a recruiter doesn't receive it. The same file again reuses the stored row, suggestions included.
- **Tests:** two in `server/test/aiQuality.test.ts`.

**Client part — built 2026-10-08** (`features/ai/FoundInResume.tsx`, under the Skills field of the profile form. ★ Owner, 2026-10-08: a headline suggestion is offered even when the profile already has a headline — "Use this headline" replaces the text in the form, and nothing is saved until Save. Skills are compared whatever their case; at 20 skills the chips are disabled and the reason is shown.)
1. `pages/candidate/Profile` (the resume card or the skills field): "Found in your resume" with the
   headline and the skills as chips, an **Add** button per item and "Add all". Adding fills the
   form; the candidate still presses Save (`updateProfile` — no new endpoint). Skills already on the
   profile are not offered; the profile's limit of 20 skills holds.
2. Hidden when `found` is null or holds nothing new. A resume scored before B13d has no suggestions
   until a new file is uploaded.
3. Fake server answers `found`; one client test.
4. Terms / Privacy: one line — the AI also reads the job title and skills from a resume.

---

## Phase B13e — Similar resume badge · S

**Goal:** tell the recruiter and the company admin when two applicants of one job sent the same
file or nearly the same text. **Depends on:** B13b (the stored embeddings).
**Server part and client part built 2026-10-08.**

**Owner decision (2026-10-08): same job only.** Both checks compare applicants of one job — the
reader can already see both people, so nothing about anyone else is revealed.

**As built — server**
- `GET /api/applications/:id/similar-resumes` → `[{ applicationId, candidateName, kind }]`, at most
  10, same-file first. Read by the job's owner recruiter and its company's admin; a candidate → 403;
  another company or an unknown id → the same 404 as a missing board.
- `kind: "same-file"` — the same bytes (`Resume.sha256`) under another account: a fake-account
  signal. `kind: "similar"` — the stored resume embeddings are at least
  `SIMILAR_RESUME_CLOSENESS` = **0.97** close (`services/applications.ts`).
- **No AI call, nothing stored:** it is arithmetic on values already stored, worked out on the
  read, so an earlier applicant's panel shows a later copy too.
- **The threshold** was measured on the dev database's real embeddings (1,072 pairs of different
  people's resumes): the demo resumes, all made from one template, reach 0.9625 and never 0.97; the
  same text is 1. **Look at it again with real resumes** — raise it if templates cause false
  badges, lower it if copies slip through.
- **Limits:** a scan has no text and no embedding, so it is only ever found as the same file. A
  resume whose embedding wasn't made yet (the AI was busy) is found once the nightly fill has run.
  A shared template or two colleagues can look alike — the badge informs and never blocks.
- **Tests:** two in `server/test/aiQuality.test.ts` (same file, similar text, both directions, same
  job only; the RBAC matrix).

**Client part — built 2026-10-08** (`useSimilarResumes` in `hooks/useEvaluations.ts`; the panel takes `onOpenApplicant` + `openableIds` from `KanbanBoard` and `AdminJobDetail`. The name is a button only for an applicant the page lists; with a typed, unsaved note the panel asks "Discard your note?" before it opens the other card. If the request fails the panel simply shows no notice.)
1. New adapter `getSimilarResumes(applicationId)` + hook; asked when `EvaluationPanel` opens.
2. A badge in `EvaluationPanel.tsx`: "Same file as another applicant: <name>" /
   "Very similar to another applicant's resume: <name>", the name opening that applicant's card.
   One line under it: "A shared template can look alike — check before you decide."
3. Fake server handler; one client test.

---

## Phase B14 — Exam results + real PDF text / OCR (+ switch) · L

**Goal:** persisted exam imports and real PDF reading, as architecture.md §9.3.
**Depends on:** B11 (B13 for Gemini). **Read first:** architecture.md §9.3, `exams.ts`,
`exams.test.ts`, `shared/exam/*`, `client/src/lib/exam/{extract,mockOcr}.ts`, `Resources/Testing Docs/OCR test/README`
(`Resources/` is the folder next to `PROJECT/`, outside the git repo).

**Build:** `ExamImport`/`ExamResult` rows (all-or-nothing, attempts kept); server re-validation with
the shared code; `POST /api/exam-text { key }` → text via `pdf-parse`, scanned pages via Gemini vision
(file from B2) with the OCR banner flag; `mockOcr.ts` replaced by that call. **Vision is a fallback
only** (owner decision 2026-10-03, the AI plan under Phase B13, feature #4): a page with its own text
never goes to Gemini; it uses B13's key pool and is held back when the pool is low.
**Switch the client** (§3 row B14).
**Automated tests:** every rule in `exams.test.ts` ported; the confirmed rows re-checked (wrong job,
ineligible stage, duplicates, marks out of range) → whole import refused; results never in candidate
responses.
**Manual scenarios:** run all 40 files in `Resources/Testing Docs/OCR test/` and compare each with the
README's expected preview; refresh after import → results still there.
**Done when:** tests green; the 40 files behave as documented. **Docs to update:** architecture.md
§9.3 ("as built"), memory.md.

**As built (2026-10-04) — what later phases must know** (detail: architecture.md §9.3). Owner decisions
of 2026-10-04 are marked ★. Where they differ from the plan above, these are right.
- **Routes:** `GET /api/jobs/:id/exam-results`, `GET /api/jobs/:id/exam-imports`,
  `POST /api/jobs/:id/stages/:stageId/exam-imports`, `DELETE /api/jobs/:id/exam-imports/:importId`,
  `POST /api/exam-text { key }`, `GET /api/files/exams/…`. `routes/exams.ts` → `services/exams.ts`;
  `lib/files/examFile.ts`; `shared/validation/exams.ts`; `shared/exam/textTable.ts`.
- **Who:** the owner recruiter imports and removes; the owner and the company's admin read and
  download; a colleague and another company get `404` on reads, a colleague and the admin `403` on
  writes; no candidate route carries a result.
- ★ **A PDF with text is read from the word positions; the AI is asked only when no clean table
  comes out** (or there is no text: a scan). `unpdf` (not `pdf-parse`). The AI reads the whole PDF in
  one call (`askAi`, feature `vision`, 40 s, a larger answer allowance — `AiRequest.maxOutputTokens`).
- ★ **A scan may have 3 pages** (`MAX_AI_PDF_PAGES`); a PDF read from its own text 50. ★ **OCR spends
  the shared daily budget and is cut first**; 10 OCR reads an hour per recruiter, given back when
  nothing was read. AI busy → `503` with "upload the Excel or CSV export instead", or — when the PDF
  had text — that text for mapping by hand.
- ★ **Photos are not accepted** (PDF, Excel, CSV only). A workbook holding only a picture is refused
  with "save it as a PDF" — file 32 no longer goes to OCR.
- ★ **Every imported file is kept in the bucket** (`exams/<jobId>/…`, `ExamImport.fileKey`): a
  spreadsheet is uploaded when Import is pressed, a PDF before it is read. ★ The owner and the admin
  download it. ★ It is hard-deleted right after the job's final close and with a removed import; the
  daily sweep catches the rest. Upload kind `exam` (≤ 10 MB, recruiters only, checked by content).
- ★ **Import history under the board** (`features/exam/ExamImportHistory.tsx`, recruiter board and
  the admin's job page) with Download and — owner, open job — **Remove** (confirm first). Removing
  deletes the import's results and file: the one hard delete in the app, refused on a closed job.
- ★ **The same file again** → a warning in the preview (the browser's SHA-256 against
  `ExamImport.fileSha256`), never a refusal.
- ★ **Audit rows, no notification:** `exam.imported`, `exam.import-removed` (counts and the file
  name only, target type `job`).
- **Mine:** at most 2,000 rows an import (the 1 MB body limit); the marks check follows the database's
  CHECK exactly; a removed import leaves a gap in the attempt numbers (the next attempt is max + 1);
  `fileKey` is required at import; an encrypted PDF that doesn't parse is still named
  "password-protected"; the fake server stands in for the reader by file name ("scan", "busy").
- **Client.** `lib/api/exams.ts` is HTTP, no actor argument (`commitExamImport(input)`,
  `removeExamImport`, `readExamPdf`); `lib/api/upload.ts → uploadExamFile`; `lib/exam/mockOcr.ts`
  deleted, `parseTextTable` / `cleanRows` moved to `shared/exam/textTable.ts`; the mock body →
  `test/fake-server/exams.ts` + `examHandlers`; `test/hiring.ts` gives tests the old shapes. **Page
  changes:** `ExamImportModal.tsx` (uploads, "Read by OCR" banner, same-file warning),
  `ExamImportHistory.tsx` (new), `KanbanBoard.tsx`, `AdminJobDetail.tsx`, Terms and Privacy text.
- **Schema:** migration `20261004180000_b14_exam_files` (hand-written, deployed to dev + test):
  `UploadKind.exam`, `ExamImport.fileKey` (unique) + `fileSha256`, one CHECK (70 now).
- **Tests:** server `exams.test.ts` (16) — 645 in all; client 430 (+5). The test kit has 41 files:
  30 and 31 are real PDFs now (a positioned table; a picture of a result sheet), 41 is a 4-page scan;
  `server/scripts/examTestPdfs.ts` writes them. Through the real API, storage and AI on the dev
  server: file 30 read from its text, file 31 read by OCR in about 5 s (every value right), 41 / 33 /
  34 refused with their messages. Then one browser pass through the Playwright MCP in a visible Edge window, on the dev servers with the real storage and AI (9 of 9): file 01 imported into Exam 1 (5 matched) and still there after a reload; the same file again → the "already imported" warning; file 30 read as PDF text (5 matched, no OCR banner); file 31 read by OCR in 5 s (3 matched, 1 unmatched, shown as attempt 2) and imported; files 41, 32, 35 and 40 refused with their messages; the OCR import removed (8 results → 5, the first import untouched); the admin sees the history with Download only and downloads the file; closing "QA Engineer" made its file link answer 404 while its result and file name stayed.
- **Still open, told to the owner:** candidates never see an exam result (not even pass / fail);
  changing a stage's pass mark changes who "passed" with no trace; only the owner imports; a 40-second
  AI wait on Vercel is unproven until B19.

---

## Phase B15 — Event emails · M

**Goal:** one notification service that also emails.
**Depends on:** B11. **Read first:** architecture.md §2 (one event, two side effects), `EmailKind`.

**Build:** stage changes to candidates (no scores), close requested / capacity to the company admin,
job closed + closing stats to the company admin (the `TODO(backend)` in `finalizeJobClose`); request
decisions already done in B7/B8. Respect `EMAIL_MODE`; `EmailLog` evidence.
**Automated tests:** each event → one notification + one `EmailLog` row; email body never contains
scores or evaluations; a failed send leaves the notification in place.
**Manual scenarios:** move your own test candidate through stages → one email per move; request a
close → admin email.
**Done when:** tests green. **Docs to update:** prd.md (notifications), memory.md.

**As built (2026-10-04) — what later phases must know.** Owner decisions of 2026-10-04 are marked ★.

- **Who is emailed** (`services/eventEmails.ts` — the only place that decides it):

  | Email (`EmailKind`) | Trigger | Goes to |
  |---|---|---|
  | `welcome` | a candidate's email code is accepted | that candidate |
  | `application-received` | a candidate applies | that candidate |
  | `application-selected` | the owner moves a card into the final stage | that candidate |
  | `close-requested` | the owner asks to close | the admin of the job's company |
  | `capacity-reached` | confirmed reaches vacancies, once per crossing | the admin of the job's company |
  | `job-closed` | the admin's final close | that admin and the job's owner recruiter |

  ★ **No email** for a middle-stage move, a rejection, an "offer declined" mark, a stage removal or a
  job-closed rejection (in-app only), and none to the recruiter for a new applicant, a withdrawal or a
  declined offer.
- **Rules.** The address is read from the database by user id inside the event's transaction — never
  from a request. A disabled or deleted account and anyone whose switch is off gets the in-app notice
  only. No email carries a score, the AI's words or an evaluation; the closing report holds counts
  only (no candidate name). A failed or skipped send leaves the notice and the change in place.
- ★ **The switch** — `User.eventEmails` (default on), `GET | PATCH /api/me/email-updates` (candidate,
  recruiter, admin; always the caller's own). It covers the five event kinds (`EVENT_EMAIL_KINDS`);
  codes, the welcome and account emails always go. On the candidate's profile, the admin's company
  profile and the recruiter's Notifications page (`components/shared/EmailUpdatesSwitch.tsx`).
- ★ **Every email was redesigned** ("light glass"): `lib/email/layout.ts` replaces
  `lib/emailTemplate.ts` — a look per kind, an accent per reader's role, tables + inline styles, a VML
  button for Outlook, dark-mode overrides, a plain-text part (`renderEmailText`, which is also what
  `EmailLog.text` stores), under 90 KB. The 12 older kinds got the new wording too, and every
  `sendEmail` call names its `audience`.
- **Pictures.** A hero GIF per family × role (13) plus the logo as PNG in `lib/email/heroes/`, drawn
  as SVG and encoded by sharp in `scripts/emailHeroes.ts` (`bun run email:heroes`): frame 1 and the
  last frame are the complete picture, two plays, no words inside. They travel **inside** the email
  (inline `cid:`), and Gmail's inbox list shows them as attached files under the subject — whatever
  their headers say (tried: inline disposition, no file name → "noname"). ★ The owner accepted this
  until B19 (a public Backblaze bucket needs a payment). **B19:** put the 15 files of
  `lib/email/heroes/` on the live site and set `EMAIL_ASSETS_URL` to that folder — the emails then
  load them from there and attach nothing. `bun run email:preview` writes every sample to
  `server/email-preview/`; `bun scripts/emailSendSamples.ts <address> [--only=n]` sends them.
- ★ **Sender pool** — `SMTP_BACKUPS` (`address:app-password`, comma-separated) after `SMTP_USER`: the
  next account is tried when a send fails, and takes over when the first one's share of the day is
  used. ★ **Daily tiers, per account:** events stop at 300, account notices at 400, codes at 480.
  Delivery is one email at a time on one connection per account.
- ★ **Local dev:** an event email is really sent only to the project Gmail and its plus-aliases;
  to any other address it is stored as `logged`. Signup and account emails are not held back.
- ★ **Links** use `config.email.linkBase`: `CLIENT_URL`, else Vercel's production domain
  (`VERCEL_PROJECT_PRODUCTION_URL`), else the deployment address, else localhost. On a developer's
  machine they point at localhost on purpose. A test checks every link against the routes in `App.tsx`.
- ★ **View in browser** — only `capacity-reached` and `job-closed`: `lib/emailView.ts` signs the
  job title and the counts (no person's name) into the link, good for **24 hours**;
  `GET /api/email-view/:token` (public) answers what the link carries or `404`;
  `pages/public/EmailViewPage.tsx` at `/email/:token`. The signature is not a session.
- ★ **Footer address** — `SUPPORT_EMAIL`.
- **Schema:** migration `20261004200000_b15_event_emails` (hand-written, deployed to dev + test):
  `User.eventEmails`. `EmailLog.kind` is text, so the new kinds needed no enum change.
- **Tests:** server `eventEmails.test.ts` (15); client `EmailUpdatesSwitch.test.tsx` (5).
- **Not done here, told to the owner:** a skipped email is not retried; `EmailLog` doesn't record
  which account sent; the pictures must be reachable by the Vercel function at B19 (they are read from
  disk); Gmail forbids using several accounts to pass its sending limit.

---

## Phase B15b — Email reliability, the health check, AI keys from the app · M

**Goal:** no sending account carries the day alone, a failed email is tried again, and the
super-admin sees and manages the mail accounts and the AI keys without touching the server.
**Depends on:** B13, B15. Built 2026-10-04 in its own chat; owner decisions of that day are marked ★.

**As built — what later phases must know.**

- ★ **The sending accounts take turns** (`lib/email.ts → sendOrder`): each email leaves from the
  account that sent the fewest in the last 24 hours (counted from `EmailLog.sender`); a failed send
  tries the next one. The 300 / 400 / 480 tiers are unchanged (per account, so × the accounts that are
  not paused); one account never passes 480. The super-admin can **pause** an account
  (`PlatformSetting` row `mailPaused`).
- ★ **Retry** — a failed, skipped or left-behind (`queued` for 10 minutes) email is tried again: with
  the next delivery run of any server (5 at a time), by the daily sweep (100), or by "Retry now"
  (skips the waits). At most `EMAIL_MAX_TRIES` = 3 tries (the 2nd after 5 minutes, the 3rd after an
  hour), never once the email is 24 hours old. `EmailLog.payload` holds what is needed to send again
  and is cleared when it is sent or too old. **A code is never retried** (no payload — it expires in
  10 minutes). A row is **claimed in the database before every send** (`updateMany` on its status,
  tries and `triedAt`), so two servers can't send one email twice.
- ★ **The super-admin is told per email**: one `platform` notice when an email first fails and one
  when it is given up. The notice and `EmailLog.error` hide any address a mail server's error names.
- **Email usage — `/super/email`** (`services/emailUsage.ts`, `GET /api/super/email`,
  `PATCH /api/super/email/accounts`, `POST /api/super/email/retry`): per-account counts, 7 days,
  counts per kind, the newest 50 failures (kind, time, account, tries, reason). ★ **Never a
  recipient, a subject or a text** — most emails go to candidates.
- ★ **Health check — `/super/health`** (`services/health.ts`, `GET /api/super/health`,
  `POST /api/super/health/run`): every AI key is asked one tiny question, every Gmail account is
  logged in to without sending (`verify()`). States: working · used up (429 — comes back by itself)
  · broken (refused). It runs **once a week** with the daily sweep (`sweepHealth`) and from the
  button (once a minute at most). **Every run leaves a notice; an email (`health-report`) goes out
  only from the weekly run and only on a shortage: half or fewer of the Gemini keys, or of the mail
  accounts, are working** — one broken key among many working ones emails nobody, and the button
  never emails. No Gemini key at all counts as a shortage; Groq alone never does; a key that is
  switched off and a paused account are not counted. The last report is the `PlatformSetting` row
  `healthReport`; the last weekly run is `healthAutoAt`.
- ★ **AI keys from the app** (`lib/aiKeys.ts`, `lib/secretBox.ts`, `services/aiUsage.ts`,
  `POST | PATCH | DELETE /api/super/ai/keys[/:id]`): a key added on `/super/ai` is asked once, then
  stored in the new **`AiKey`** table sealed with AES-256-GCM under **`KEYS_SECRET`**. The pool is
  the environment's keys plus these (Gemini first, then Groq), re-read every 30 s per server. A key
  is **never sent back, logged or audited** — the screen and the audit row get its last 4 characters;
  its id is a fingerprint. Any key can be switched off; only an app key can be removed (an
  environment key is removed in the environment). The app cannot write `.env` or Vercel's
  environment, and **dev and production are different databases** — a key is added on each.
  Without `KEYS_SECRET` the form is replaced by a note. Each key now has its own "asked today /
  not answered" counters.
- **Schema:** migration `20261004210000_b15b_email_health_keys` (hand-written, deployed to dev +
  test): `EmailLog.sender / tries / triedAt / payload` + an index on `(status, createdAt)`; table
  `AiKey` (29 tables); `NotificationKind` gets `platform`. New `EmailKind` `health-report`; new audit
  actions `aikey.added / removed / switched`, `email.account-switched`.
- **Tests:** server `emailHealthKeys.test.ts` (9); client `SuperAiUsage.test.tsx` (+1), two smoke
  cases. `setAiTransport(fake, null)` / `setEmbedTransport(fake, null)` use the live pool; tests blank
  the developer's AI keys (`helpers/env.ts`).
- **Not done here, told to the owner:** nothing calls the sweep on a schedule until B19, so the weekly
  check and the daily retry run only when the sweep is started by hand (the "soon" retry and both
  buttons work now); Gmail accounts can be paused but not added from the app; `KEYS_SECRET` must be
  set on Vercel at B19 and never changed afterwards.

**Added 2026-10-08 — the super-admin switches update emails off for everyone.** Owner decisions of
2026-10-08 are marked ★.

- ★ **Two switches** on `/super/email` ("Update emails"), one per group (`EMAIL_GROUP_KINDS` in
  `shared/types/platform.ts`):

  | Group | Emails | Readers |
  |---|---|---|
  | `candidate` | `application-received`, `application-selected` | candidates |
  | `company` | `close-requested`, `capacity-reached`, `job-closed` | company admins and recruiters |

  Together they are exactly the five `EVENT_EMAIL_KINDS` a person can already switch off for
  themselves. **A code, the welcome and every account email (approvals, rejections, invitations,
  password reset, account / company disabled, the health report) is in no group and can never be
  switched off.**
- **Where it is stored:** the `PlatformSetting` row `mailUpdatesOff` — the names of the groups that
  are off (`lib/email.ts → updatesOff`). No row, or a damaged one, means everything is on. No
  migration. **Dev and production are different databases:** each has its own switch.
- ★ **Off = dropped for good.** `sendEmail` reads the switch inside the event's transaction and
  writes the email as `logged` with the reason `SWITCHED_OFF` and no payload — it is never sent, also
  not after the switch is turned on again. An email that was already queued, or was waiting for
  another try, is dropped too: by the switch itself (one `updateMany` in its transaction) and, as a
  second check, by `deliver` right before sending. The in-app notice of the same event is written as
  always. A dropped email is not a failure: no try is counted and the super-admin gets no notice.
- **Route:** `PATCH /api/super/email/updates` `{ group, on }` (super-admin only) →
  `services/emailUsage.ts → setEmailGroupSwitch`; one audit row `email.updates-switched` per real
  change (a repeated click changes and logs nothing). `GET /api/super/email` answers
  `updates: { candidate, company }` and `day.switchedOff` (dropped in the last 24 hours, taken out of
  `day.logged`); `GET /api/super/overview` answers `emailUpdatesOff`.
- **Screens:** switching **off** asks first (a confirm that says nothing is sent later); switching
  **on** doesn't. ★ **The guard against forgetting it off is a banner only** — on `/super/email`
  (with the count of the last 24 hours) and on `/super`; no reminder and no timer.
- ★ **The person's own switch** (`EmailUpdatesSwitch`): `GET | PATCH /api/me/email-updates` also
  answer `paused` — true when the reader's group is off (candidate → `candidate`; recruiter and
  admin → `company`). The card then says "HireLens has paused update emails for now…". The person's
  own choice (`User.eventEmails`) is never changed by the switch and can still be changed while paused.
- **New:** `components/ui/Switch.tsx` (one switch for both screens; its tappable area is larger than
  the track — rules.md Rule 14).
- **Tests:** server `emailHealthKeys.test.ts` (+3); client `SuperEmail.test.tsx` (1).
- **Not done here, told to the owner:** nobody is told when a switch changes (no notice, no email);
  the weekly health check doesn't mention a switch that is off; the welcome email can't be switched
  off.

---

## Phase B16 — Retire the in-app mock · M

**Goal:** the app bundle contains no mock code; the mock lives only as the test fake server.
**Depends on:** B8–B14 (every row of §3 switched). **Read first:** §3; `lib/api/index.ts`.

**Build**
1. Move `store.ts`, `internal.ts` (`views.ts` already moved in B8) and any remaining mock helpers into
   `client/src/test/fake-server/`; fix imports (tests only). The seed data stays in `shared/demo/`
   (since B3 the server's seeds use it too) — the app code must simply stop importing it.
2. Delete `lib/api/transition.ts`, `IS_MOCK_API`, `setLatencyEnabled`, `__hirelensFailureRate`, demo
   aliases that only the mock used.
3. The adapter-level rule tests (`lib/api/*.test.ts`) move with the fake server and keep guarding it.

**Automated tests:** client 305+ green on MSW; a build check that fails if `dist/` contains a seed
string (e.g. `Threadline Apparel`).
**Manual scenarios:** full walk with both servers: every role's main flow works, nothing resets on reload.
**Done when:** the bundle check passes. **Docs to update:** architecture.md §3 and §10, README,
FRONTEND-GUIDE, HowMuchDone, memory.md.

### As built (2026-10-08)

Owner decisions of 2026-10-08 are marked ★.

- **What the app lost:** one import. The only link from the app into the mock was
  `auth.ts → startSession → bridgeSession` (`transition.ts`) → `store.ts` → `shared/demo` — and that one
  line put the whole demo world (its companies, people's names and emails) into the production bundle.
  `transition.ts` and its test are deleted; the five session adapters answer `.user` directly. No page,
  hook or route changed; **nothing a user sees changed.**
- **Moved to `client/src/test/fake-server/`:** `store.ts` (the in-memory `db`, `resetDb`, and now
  `clone` / `nextId`), `internal.ts`, and the seven rule tests (`analytics`, `applications`, `auth`,
  `exams`, `jobs`, `platform`, `users`). `lib/api/http.test.ts` and `upload.test.ts` stay: they test app code.
- **Deleted:** `latency`, `setLatencyEnabled`, `maybeFail`, `setFailureRate` and the
  `window.__hirelensFailureRate` console switch (no adapter had called them since B14). `lib/api/client.ts`
  is now only `ApiError` + `ApiErrorCode`. `IS_MOCK_API` was already gone (B7). To see error states now:
  DevTools → Network → Offline / Slow 4G, or stop the API server.
- ★ **The bundle check is part of `bun run build`** (`client/scripts/checkBundle.mjs`, plain Node so it
  also runs on Vercel): the build fails when `dist/` contains `Threadline Apparel`, `u-rec-1`,
  `amit@hirelens.com` or `__hirelensFailureRate`. So a leak blocks a deploy. Bundle: 1,749 kB → 1,706 kB.
- ★ **Extra cleanup, all three chosen:**
  (1) **The scoring heuristic** (`scoreResumeGeneral`, `scoreJobMatch`, `MIN_READABLE_BYTES`,
  `UnreadableResumeError`) moved from `shared/scoring.ts` to **`shared/demo/scoring.ts`** — not into the
  fake server, because `shared/demo/mockData.ts` (and so the server's demo seed) computes its seeded
  scores with it. `shared/scoring.ts` keeps the bands, colours and verdicts the screens use.
  (2) **Mock-only types** `EmailMessage` and `VerificationCode` (with a readable code) left
  `shared/types/platform.ts` for `fake-server/store.ts`. `CodePurpose` and `EmailKind` stay (the server uses them).
  (3) **Rule tests next to the rules:** `shared/pipeline.test.ts`, `shared/company/company.test.ts`,
  `shared/exam/exam.test.ts` (from `client/src/lib/`); `vitest.config.ts` now also picks up `shared/demo/`.
- **Not changed:** `shared/demo/` itself (the server's seeds and `server/src/lib/settings.ts` read it);
  the query defaults in `app/QueryProvider.tsx` (only its comment); no server code — so the server's test
  run was not repeated, only its typecheck (shared files moved).
- **Tests:** 435 client tests in 37 files (439 − the 4 of the transition bridge); typecheck, lint
  (0 errors, the 8 old warnings), build with the bundle check — all green. The check was also run once
  against the build from before the change and failed on all four strings.
- **Docs:** only statements that B16 made false were changed (and file paths that moved); prd.md,
  pages-and-dataflow.md, signup-and-approval-flow.md, the A-to-Z document and use_case_diagrams.md still
  speak of "the mock" in places — the full "as built" rewrite is B20.

---

## Phase B17 — Account self-service & S2 · M

**Goal:** password reset/change, admin transfer, S2, and super-admin screens for lookups/settings.
**Depends on:** B16. **Read first:** signup-and-approval-flow.md §12 (S2) and §20;
`pages/ForgotPasswordPage.tsx` (existing), each role's settings page.

**❓ ask first:** the exact S2 override UX (a per-company "allow any email domain" switch set by the
super-admin? who can request it?) and the admin-transfer flow details (old admin becomes recruiter
or disabled; which confirmations).

**Build**
1. Forgot / reset password: hashed single-use token, 30 min, `tv` bump, email; the existing
   `/forgot-password` page wired; never reveals whether the email exists. **Behind Turnstile from
   its first day** (owner, 2026-10-08): the route is born with `requireHuman` and the page shows the
   widget on every request — it sends an email to an address nobody has proved. (Today the page is
   only a form that shows a toast; it calls nothing.)
2. Change password in each role's settings (current password required, `tv` bump except this session).
3. **Admin transfer:** super-admin moves a company's admin role to one of its verified active
   recruiters; email codes to both; audit row.
4. **S2:** a recruiter request's email domain must match the company website's domain (same
   normalisation as matching); the super-admin can exempt a company (e.g. Gmail-only shops); refused
   with a clear message otherwise.
5. Super-admin pages for lookups (shared hosts, stop-words, free email domains) and `PlatformSetting`
   values, with validation and audit.

**Automated tests:** reset token single-use + expiry; old sessions logged out; transfer keeps exactly
one admin per company; S2 match / mismatch / exempt; settings validation (e.g. TTL > 0).
**Manual scenarios:** forgot password with your alias → email → new password works, old doesn't;
recruiter signup with a Gmail address to a company with its own domain → refused; exempt it → allowed.
**Done when:** tests green. **Docs to update:** signup-and-approval-flow.md §12 + decisions log (S2
built), rules.md, prd.md, memory.md.

### As built (2026-10-08)

Owner decisions of 2026-10-08 are marked ★. The plan above is kept as it was written; this is what exists.

- ★ **S2 is not built** (Build 4). A recruiter whose email is on another domain stays a flag on the
  admin's screen (`free-email`, `email-domain-differs`); nobody is refused. Why: test accounts can't get
  company-domain inboxes, and a person already approves every request.
- ★ **Admin transfer is not built** (Build 3). Why: the admin's inbox (`admin@x.com`) belongs to the
  company, not to the person — a new CEO takes over the inbox and uses forgot password. If it is ever
  needed: by hand in the database (swap the two users' `role`, set `Company.adminUserId`, bump both
  `tokenVersion`s).
- ★ **Forgot password is a 6-digit code, not a link with a token** (Build 1) — so the rule "an email
  link never carries a code or a token" (rules.md) stays whole. `POST /api/auth/forgot-password`
  (`requireHuman`, 10 an hour per network) emails a code of the new purpose `password-reset` through the
  same `issueCode` as every other code (10 minutes, 5 tries, 60 s resend, the per-inbox limits).
  `POST /api/auth/reset-password` takes email + code + new password.
  - ★ **Only an account that can log in gets a code:** active, email verified, company not disabled,
    never the super-admin. A waiting, rejected, disabled, invited or unverified account gets nothing.
    The first route answers `{ resendIn }` for every address.
  - **The second route gives one answer too:** an unknown email, no code, an expired code and a wrong
    code are all "That code isn't right, or it has expired."
    **Changed 2026-10-11 (audit GE-002 / GE-003 c, owner decision D2):** as first built, wrong tries were
    counted per typed email (5 in 15 minutes → locked 15 minutes, the right code refused too) — which let
    anyone lock a stranger's reset. Now the only limit is the account's own code (`otpMaxAttempts`, counted
    **before** the compare), the route is behind Turnstile, and nothing is locked by a typed email.
    Every *ask* for a code is counted per email, real or invented (5 an hour, 10 a day), and answers a
    visible 429 the same for everyone (audit GA-002).
  - ★ **Nobody is signed in by a reset:** the page goes to `/login` with a notice. `tokenVersion` is
    bumped (every session ends), and the login lock of that email is lifted — the person who forgot
    their password has usually locked it.
- **Change password** (Build 2): `POST /api/me/password` (candidate, recruiter, admin; the super-admin
  has no password → 403). Current password + new one; the new one must pass the usual rule and differ.
  `tokenVersion` is bumped and **this** browser gets a new cookie, so only the other sessions end. Five
  wrong "current password" tries lock the form for 15 minutes (counted before the compare since the
  2026-10-11 fix; a right password gives its count back). A reset code asked for earlier is retired.
  - ★ **A new Account page** per role — `/app/account`, `/recruiter/account`, `/admin/account`
    (`pages/shared/AccountPage.tsx`): who you are signed in as, and the form. In the side menu as
    "Account & password"; the avatar in the top bar opens it.
  - ★ **No "your password was changed" email.**
  - Audit: `user.password-reset` and `user.password-changed` for recruiters and admins; none for a
    candidate (the log never holds candidate data).
- **Matching lists** (Build 5): `/super/lookups` — `GET /api/super/lookups`, `POST` and `DELETE
  /api/super/lookups/:list`. Three lists: shared website hosts, words ignored in company names, free
  email providers. The two-part endings (`co.in` …) stay seed-only. A pasted address is cleaned to its
  domain; a list holds at most 500 values.
  - ★ **An edit re-keys every company in the same transaction** (`domainKey`, `sharedHost`, `nameKey`)
    **and is refused when two companies would clash:** the same website key, or a name key that two
    companies did not share before the edit. The refusal names both companies and changes nothing. A
    rejected company never blocks an edit. The free-email list feeds only a flag, so it re-keys nothing.
  - Audit: `lookup.added`, `lookup.removed`.
- **Timers** (Build 5): `/super/settings` — `GET | PATCH /api/super/settings`.
  ★ **The eight timers only**; the four AI limits stay on `/super/ai`, so each number is edited in one
  place. Limits in one table for the form and the route (`TIMER_LIMITS` in `shared/validation/platform.ts`);
  nothing may be 0. Audit `settings.updated` with old → new; saving the same values logs nothing.
  *(2026-10-11, audit GE-007: the gate's two timers can no longer lock the only door for a day — tries 3–10,
  lock 1–60 minutes.)*
- **Database:** one migration, `20261008200000_b17_password_reset` (a third value of the `CodePurpose`
  enum), applied to dev and test. One new email kind, `password-reset-code` (a code: never retried,
  counted in the codes tier).
- **Client:** `pages/ForgotPasswordPage.tsx` rewritten (two steps on one page; the "not a robot" box
  keeps its place so it survives the step change), `pages/shared/AccountPage.tsx`,
  `pages/super/{SuperLookups,SuperSettings}.tsx`; adapters in `lib/api/{auth,superadmin}.ts`; hooks in
  `hooks/usePlatform.ts`; fake-server routes.
- **Tests:** server `test/passwords.test.ts` (19 at B17, 22 since the audit fix) and
  `test/platformLists.test.ts` (11); client `pages/account.test.tsx` (6). Totals: see memory.md.
- **Left for B18:** only to check that forgot password still has its Turnstile; the shared widget frame
  of B18 will be used by this page too.

---

## Phase B18 — Demo cleanup & hardening · M

**Goal:** production-safe: no demo shortcuts, every public write protected.
**Depends on:** B17. **Read first:** rules.md, `features/auth/LoginForm.tsx` (demo buttons), the
demo role switcher in `layouts/AppShell.tsx`, env-setup.md §5 (Turnstile).

**Build**
1. ~~Remove the 1-click demo logins and the demo role switcher~~ — **done in B5**.
2. Turnstile widget on login, forgot password and the gate (**the three signups and code send: done in B7** — `lib/turnstile.ts → requireHuman`, `features/auth/Turnstile.tsx → useTurnstile`); server verifies
   the token (skipped only when `NODE_ENV=test`). **Owner decisions (2026-10-08):**
   - **Login: only after 3 failed tries.** A normal sign-in has no extra step. After 3 wrong
     passwords for one email or from one network (the counters `services/login.ts` already keeps),
     the server answers a code the form understands (e.g. `human-check`), the widget appears, and
     every further try must carry a valid token until one succeeds.
   - **The gate (`LensGate`) and forgot password: always.** Forgot password gets it in B17, when its
     route is built; B18 only checks it is there.
   - **Design it properly.** Today the widget is Cloudflare's dark box dropped above the button.
     Give it one shared frame (`features/auth/Turnstile.tsx`) used by all six forms: a fixed-height
     slot so the form doesn't jump when it loads, a "Checking you're not a robot…" line while it
     runs, a clear message and a Retry when it fails or the script is blocked, the theme (planned as
     "following the page"; **as built it is always `dark`** — `Turnstile.tsx` hard-codes it and the auth
     pages are forced dark in `AuthLayout.tsx`, so nothing looks wrong), and the submit button's
     disabled reason shown (rules.md Rule 15). The gate
     is hidden on purpose: its widget must not give it away before the gate is opened.
     **❓ ask first:** show the frame to the owner before building all six.
3. Rate limits on every public write (signups, code send, gate, login, forgot, guest presign).
4. Route-by-route checklist: auth, role, company scope, ownership, Zod, private fields.
5. `helmet`, body limits, no stack traces; dependency audit; run the `/security-review` skill on the
   branch and fix what it finds.
6. Real-latency pass: every page's loading / empty / error state against the real API.
7. **Speed** (decided 2026-10-04; measured in B19's Lighthouse pass):
   - **Pages on demand.** Today the build is one 1,679 KB JS file because `App.tsx` imports every
     page up front. Load each role's pages with `React.lazy` + one `<Suspense>` per layout (public,
     candidate, recruiter, admin, super), so the landing page ships only landing code. The fallback
     is the existing page skeleton, not a spinner. Also fix the stale "tuned for the mock adapter"
     comment in `app/QueryProvider.tsx`.
   - **Fonts.** `index.html` asks Google for 11 weights of two families in a render-blocking
     stylesheet. Check which weights each family really uses, drop the rest; if Lighthouse still
     flags the request, self-host the files that remain.
   - **Logos.** Every logo view is a function call + a 302 to a 60-second link in Amsterdam, never
     cached (`routes/files.ts`, the `no-store` rule in `routes/index.ts`). Logo keys are already
     unique per upload (`logos/<companyId>/<random>.webp` in `services/company.ts`), so a logo's
     address never shows a different image: let the browser keep it for a long time. This is the
     **one exception** to "every `/api` answer is `no-store`" — logos only, never resumes.
     **❓ ask first:** once cached, a logo stays visible in browsers that already loaded it after
     its company is disabled, for as long as the cache lasts — agree the cache length with the
     owner before building.
   - **Not doing:** a CDN cache for the guest job list (new and closed jobs would show late), Redis
     or any server cache store, a service worker.

**Automated tests:** missing/invalid Turnstile token → 400; each rate limit trips; a request without
a cookie to every protected route → 401 (generated from the route table); a logo answer carries the
agreed cache header and a resume answer is still `no-store`.
**Manual scenarios:** login page has no demo buttons or switcher; a bot-like rapid signup loop is
throttled; slow network (DevTools "Slow 4G") shows proper loading states; the landing page's Network
tab shows no Kanban, chart or super-admin code; a logo seen once is not requested again on reload.
**Done when:** checklist complete; security review clean. **Docs to update:** README, FRONTEND-GUIDE,
HowMuchDone (demo logins gone), rules.md, architecture.md (the logo exception to `no-store`), memory.md.

### As built (2026-10-09)

Built and verified; committed on `jaydeep` as `f408fc3` (2026-10-10, after the owner's review). Full record: `docs/security-checklist.md`.
- **Robot check:** one frame for all six forms (theme always dark); login asks after 3 wrong tries (`human-check`); the gate checks it first and silently; counted-before-checked tries (`countTry`, `uncount`) — for logins and one-time codes in B18, for every other limit by the audit fix of 2026-10-11 (below); real Remember Me for `/login` only (the gate, setup and verify-email give the 1-day cookie; unticked = a cookie with no lifetime of its own — the form's "signed out when you close the browser" is stronger than a browser with session restore keeps, audit GE-016, wording kept); limits raised (signups 50 / h, codes 100 / h, wrong logins 60 / 15 min, other public writes 300 / 15 min).
- **Hardening:** outbound timeouts; 30 s `statement_timeout` (migration `20261008230000`); path-only request log; links must start with `http(s)://`; the route table is one exported list; IDOR matrix kept as a permanent test (`idor.test.ts`); 26 tests in `hardening.test.ts` (the earlier "12 + 26" counted the 12 burst and login tests twice — the file has 26 in all).
- **Speed:** pages on demand (1,729 KB → 480 KB first file), one font request, 1-hour logo cache, safe page headers in `client/vercel.json`.
- **Dependencies:** `bun update` in server and client; `proxy-addr` and `react-router` advisories gone. Left: Prisma tooling, `qs` inside Express, build tools (re-run 2026-10-11: server 5, client 9 advisories — `docs/security-checklist.md` #103).
- **Owner decisions:** `b18-hardening-decisions` memory (13). No second factor for the super-admin is an accepted risk.
- **Passes:** server tests green on the Neon test branch; client 449 tests; browser passes in visible Edge (login, gate, IDOR round, Slow 4G on all 59 pages, error states, the frame on a signup form).

### Added by the audit (2026-10-10 → 2026-10-11) — what the fix batches changed

An audit of B5–B18 (2026-10-10: 117 findings — no High, 14 server Mediums, 9 client Mediums, 80 Lows, 14 doc
drifts) was followed by fix batches F1–F6 and F8 and a docs pass (F7). This is what exists in the code now; the
docs above were corrected to match. Finding ids (GA-…, GB-…, GC-…, GD-…, GE-…, CL-…) come from the audit report,
which was deleted once everything was fixed or recorded; each id is explained in the bullet that names it.

- **F1 — limits counted before they are allowed** (GB-001, GC-005, GE-003 a/b). `spend()` counts every key with
  `countTry` (one atomic statement) and gives back the uses already counted when another key refuses; the
  daily resume analysis, the hourly search, upload presigns, the change-password counter and the gate use
  the same count-then-check order and give the try back on success. `test/limits.atomic.test.ts` (12 tests;
  the six burst tests fail on the old code). Documented in architecture.md §9.1d.
- **F2 — a stranger cannot lock or use up someone else's allowance** (GE-002, GE-003 c, GA-002, GA-010, GE-007,
  GA-003, GA-021; owner decision D2). The reset code step is behind Turnstile and limited only by the
  account's own code; every ask for a code is counted per email and refused alike (5 an hour, 10 a day);
  the gate timers are held to 3–10 tries and 1–60 minutes; a company's own unverified signup no longer
  blocks its restart; a signup spends the network's quota only after the form's checks pass.
- **F3 — database CHECKs mirrored in Zod** (GB-002, GB-003, GB-004): a draft with `salaryMax` below
  `salaryMin`, a blank evaluation note and a stage id of `rejected` / `withdrawn` / `declined` are `400`, not `500`.
- **F4 — cleanup and a sturdier sweep** (GE-001, GB-012, GC-010, GE-011, GD-007, GD-008, GD-005, GD-006,
  GC-009, GD-016, GA-005 in part, GA-013). The daily run now also deletes idle `RateLimit` rows, codes and
  tickets a day after they stopped working, expired `Upload` rows (claimed or not), and `EmailLog` rows older
  than 30 days; each step has its own `try/catch`, and an overall budget (`SWEEP_BUDGET_MS`, 4 min) stops
  slow steps from starting late. The sweep still has **no scheduler until B19** (A-008). `test/sweep.cleanup.test.ts` (13).
- **F5 — signup identity** (GA-001, GA-006, GA-014, GA-017, GA-018, GA-024; owner decisions D1, D3).
  `POST /api/auth/verify-email` now takes `{ email, code, password }`: the code proves the inbox, the
  password proves the person who typed it at signup, and every failure is one `400`. A closed or expired
  **unverified** signup deletes its resume or logo file, `Resume` / `CandidateProfile` / `Upload` rows in the
  same pass (`services/signupFiles.ts`); a guest upload can be claimed once; a bare IP is not a company
  website. `test/signup.identity.test.ts` (12). **Not built: D4** (store the six dropped wizard fields, GA-004
  — a feature with a migration; GA-004 stays open).
- **F6 — email budget** (GD-001, GD-002, GD-003, GD-004, GD-012). Paused accounts are left out of both sides of
  the daily budget; an email held back by the budget waits without spending its tries and the super-admin
  is told once per 20 waiting emails; a retried update email is dropped when its reader switched updates off
  or the account is no longer active; the sender pool has one entry per address.
- **F8 — client error states** (CL-001 … CL-009, CL-012 … CL-017, CL-022, CL-023, GD-014, GE-010). Sign out
  waits for the server and offers a retry; the shown-once temporary password asks before it is closed
  unless it was copied; the bell, ManageJobs, the recruiter dashboard, the exam history, the application
  stage list, the command palette and "view in browser" show an error with a retry instead of "all caught
  up", zeros or nothing; an error boundary clears on navigation and sits above the top-level `Suspense`;
  wizard buttons are never greyed out and take the person to the first missing field; the verify page asks
  for the signup password (kept in the tab's memory straight after signup, so it is hidden then).
  `client/src/test/auditF8.test.tsx` (18).
- **Still open after these batches** (checked in the code on 2026-10-11; none has a fix):
  - **GA-004 / D4:** the candidate wizard asks for father's name, experience level, preferred location,
    expected salary, work preference and a photo, then throws them away. Owner decision: store them (schema +
    API + profile screen — needs a migration).
  - **GA-005 / GB-011:** the daily sweep has no scheduler until B19, so its cleanups and the 90-day notice delete only run when it is called.
  - **AI (GC-001 … GC-008):** a Gemini key answering 400 is never rested and skips the other keys (suspected);
    a temporary storage error stores "no-file" for a resume for good; a daily analysis is not given back when
    the AI answered nothing; unscored applications are retried only 7 days; the 429 reset is fixed at 08:00 UTC;
    a page past the end counts a search twice; the fence strip matches only exact tag forms.
  - **Hiring (GB-005 … GB-009, GB-013, GB-016):** an evaluation can land just after a close (no row lock); the
    20-templates cap is raceable; crossed disables can deadlock into a 500; the public job answer carries
    internal fields (`postedByRecruiterId`, `capacityNotifiedAt`, `closeRequestedAt`); "company enabled again"
    is logged as `company-disabled`; claiming one upload twice is check-then-write; the public board's
    `ILIKE` search has no index.
  - **Accounts and files (GA-007, GA-009, GA-015, GA-016, GA-019, GA-020, GA-022):** `NODE_ENV` defaults to
    "development" if unset on Vercel; the super-admin cookie is always persistent; profile phone is cleaned
    differently from signup; the candidate's own application page has no Preview / Download; `EmailLog.sentAt`
    is not indexed; one secret signs sessions, codes and web views; a hostile PDF parse is CPU-bound.
  - **Mail and exams (GD-009, GD-013, GD-015):** an unreadable AI key shows as plain "Off"; an exam import
    trusts the client's `source`; two quick super-admin mail-switch clicks can lose one.
  - **Auth hardening (GE-004, GE-005, GE-006, GE-008, GE-009, GE-013, GE-014):** per-address limits use the raw
    IPv6 address; forgot-password timing differs for real accounts; the IDOR matrix path lists are hand-written
    and a 400 counts as a refusal; the gate, setup and verify-email give the 1-day cookie; lookup re-keying can
    race or time out at scale; Turnstile's `siteverify` is called before any counter on the gate; a 500 logs the
    whole error object.
  - **Client (CL-010, CL-011, CL-018 … CL-021):** inactive wizard cards stay in tab order; missing labels on the
    candidate form; no max lengths on some client fields; the profile phone / URL check differs from the
    server's; a network blip on the first session check signs a user out; a profile save does not refresh
    recommended jobs.
  - **Dead client code (CL-024)**, left in place on the owner's decision (2026-10-11): `features/auth/authStore.ts`,
    `ProtectedRoute` in `routes/RoleRoute.tsx`, `useUnreadCount`, `useAuthTheme`, `ACCEPTED_EXAM_EXT`,
    `MAX_EXAM_FILE_BYTES`, and `uploadResume` (used by tests only) — delete in B20. `["email-view", token]`
    in `hooks/useEmailUpdates.ts` is an inline query key outside `qk`.
- **Counts on 2026-10-11:** server **804 tests in 38 files** (one full run on the Neon test branch: 804 pass, 0 fail, 46 min; the run
  before the fixes was 751 in 35 files on 2026-10-10),
  client **473 tests in 40 files** (`bun run test`, all passing).

### UI polish pass (2026-10-11, after the audit fixes)

An app-wide pass on how the controls look and behave. No new table, no migration, one new server route.

- **No system controls** (rules.md Rule 18): `<Select>` replaces all 26 native dropdowns; `TitleTooltips` draws every `title=`; every form is `noValidate`; one custom scrollbar in `index.css` (no arrow buttons, no second bar).
- **Number fields** (Rule 19): letters, `-`, `e`, `+` can't be typed or pasted (`lib/utils/numeric.ts`, `TextField numeric`, `NumberInput`).
- **KPI tiles** (Rule 20): every `StatTile` with somewhere to go is a link with its filter in the URL (`?status=`, `?progress=`) or scrolls to its section; the super-admin's *Candidates* stays plain.
- **Short Undo** (owner, 2026-10-11): `useUndoable` — shown at once, **saved after a 5 s window**, flushed when the page is left. For industries hide/offer, matching-list removal, template delete, the update-email switches and disable/enable of a company, recruiter or user. The 10 s Kanban and pipeline Undos are unchanged.
- **Bell** rings when the unread count rises (Rule 21); **account menu** for all four roles with a read-only `/super/profile` for the super-admin.
- **Audit log:** filters (who · kind · period · company) on `GET /api/audit`; `GET /api/super/audit/export` (super-admin only, up to 10,000 rows, writes an `audit.exported` row) and an Excel file built in the browser.
- **Not changed, on purpose:** the super-admin gate and its robot check (Cloudflare Turnstile) — it refuses automated browsers, so the super-admin screens cannot be driven by the browser MCP; they are checked by hand.
- **Known limitation:** closing the tab inside the 5 s window drops the change (the Kanban's Undo saves on `pagehide`; this one does not).
- **Counts:** server 813 tests in 39 files (9 new for the audit filters and export); the 147 tests of the 8 audit / super-admin files were run and pass — not the full suite. Client 484 tests in 42 files: 483 pass in a full run, the one that failed passes alone (a load time-out, as one `JobForm` test did earlier).

---

## Phase B19 — Deployment (clean production) · M

**Goal:** the live site on Vercel with a clean production database.
**Depends on:** B18. **Read first:** architecture.md §9 step 7, env-setup.md §6.

**Build**
1. Neon `production`: `prisma migrate deploy`, then **`db:seed:base` only** (super-admin from
   `SUPERADMIN_EMAIL`/`SUPERADMIN_NAME`, industries, templates, settings, lookups — no demo data).
2. Vercel: change Root Directory so `api/` is included; env vars per env-setup.md §6 **plus**
   `SUPERADMIN_PASSPHRASE_HASH`, `SUPERADMIN_EMAIL`, `SUPERADMIN_NAME`, `CRON_SECRET`,
   `VITE_SUPPORT_EMAIL`, `KEYS_SECRET` (B15b — its own value, never changed afterwards);
   `VITE_SUPERADMIN_PASSPHRASE_SHA256` must not exist. Function region `sin1`;
   the cron for the sweep.
3. B2 CORS for the Vercel domains; Turnstile hostnames; Gmail sender name.
4. **Normal URLs** (decided 2026-10-04 — Google ignores everything after `#`, so with the hash router
   the whole site is one page to it): `HashRouter` → `BrowserRouter` in `main.tsx`; the server's email
   links and the browser scripts change from `/#/x` to `/x`; the public job link built in
   `client/src/lib/utils/jobLink.ts` (origin + pathname + `#/jobs/:id`, added in B13a/B13b) changes
   the same way; fix the comment in
   `components/site/navigation.ts`; the catch-all rewrite to `/index.html` in `vercel.json` stays, but
   must not swallow `/api`, `/robots.txt` or `/sitemap.xml`. Email links point at the production URL.
5. **Search engines** — public pages only: `/`, `/about`, `/contact`, `/help`, `/jobs`, `/terms`,
   `/privacy`. Single jobs (`/jobs/:id`) are **not** listed and get no job markup (decided 2026-10-04).
   - `client/public/robots.txt`: allow all; `Disallow` `/app`, `/recruiter`, `/admin`, `/super`,
     `/dashboard`, `/api`; a `Sitemap:` line.
   - `client/public/sitemap.xml`: the seven URLs above, written by hand (they don't change).
   - One small hook (e.g. `usePageMeta`) replacing the scattered `document.title = …` lines: sets the
     title, the meta description and `<link rel="canonical">` for each public page. Write one
     description (≤ 160 characters) per page. `index.html` carries the homepage's as the default,
     plus Open Graph / Twitter tags and one 1200×630 share image.
   - Check that each public page has exactly one `<h1>` and that the landing page or footer links to
     all seven (no orphan pages).
   - Broken links: after the router switch, click every link in the nav, the footer, the landing
     page and the Help page once on the live URL; fix or remove any that 404 or still point at `/#/`.
   - Images: move the logo on the auth and 404 pages from `noBgColor.png` (106 KB) to WebP with
     `width`/`height`; delete the unused files (`public/photoes/logo.png` 3.8 MB, `whiteBgColor.png`,
     `src/assets/hero.png`, `hirelens_logo.jpg`, `react.svg`, `vite.svg`) after confirming nothing uses
     them; meaningful images get `alt` text, decorative ones keep `alt=""`.
   - Speed: run Lighthouse (mobile) on `/` and `/jobs` on the live URL; fix whatever keeps the largest
     paint over 2.5 s or the layout shift over 0.1 (usual suspects: the Google Fonts request, images
     without sizes, the landing page's canvas).
   - Google Search Console: add the live URL, verify, submit `sitemap.xml`, and "Inspect URL" on `/`
     to confirm Google sees the rendered page.
   - **Left out on purpose:** full server-side rendering (needs a rewrite of the Vite app; Google
     renders the JavaScript), breadcrumbs, FAQ schema, author bio, bought or chased backlinks, URL
     slug changes (the seven public URLs are already short and lowercase; single jobs aren't listed). No
     `noindex` tags or redirect chains exist to remove.

**Manual scenarios (live URL, Chrome + Edge + a phone)**
| Scenario | Expected |
|---|---|
| Gate → `/super` | works with the production passphrase; overview shows 0 companies |
| Register a company with your alias | code email → super-admin email → approve → CEO logs in |
| Recruiter signup to it → approve | recruiter logs in, creates a job from a template |
| Candidate signup + resume + apply | score shown; card on the board; stage email arrives |
| Exam import, close request, finalize | as in B10/B11/B14 |
| Open `/about` directly, then reload | the page loads (no 404); an old `/#/about` link still lands somewhere sensible |
| Open `/robots.txt` and `/sitemap.xml` | plain text / XML, not the app |
| Paste the live URL into WhatsApp or Slack | title, description and share image show |
| Search Console → Inspect URL on `/` | "URL is available to Google"; the screenshot shows the landing page |

**After the deploy** (owner, 2026-10-08)
1. **Error monitoring:** add a free-tier error tracker (e.g. Sentry) to the client and the server
   functions. Never send a resume's text, an email address, a cookie or an AI key in an event —
   scrub them before sending. **❓ ask first:** which service, and who gets the alerts.
2. **Neon restore window:** check how far back the `production` database can be restored on the
   current plan, write the number in env-setup.md, and do one restore to a throw-away branch to
   prove it works.
3. **`bun run ai:eval` once against production's keys** — the same prompt must pass there too.

**Done when:** the full scenario passes live. **Docs to update:** env-setup.md §6, README (live URL
section), architecture.md (routing row: BrowserRouter), FRONTEND-GUIDE, memory.md.

### B19 — owner decisions and the execution plan (2026-10-11; read this before the build list above)

Companion files: [b19-readiness-report.md](b19-readiness-report.md) (what the checklist found), [b19-human-checklist.md](b19-human-checklist.md) (what only the owner can do). Where this block and the "Build" list above disagree, this block wins.

**Decisions (owner, 2026-10-11)**

| # | Question | Decision |
|---|---|---|
| 1 | One project or two | One Vercel project `hire-lens`. The real app **replaces** the frozen pre-B5 snapshot at `hire-lens-wheat.vercel.app`. |
| 2 | Address | Free `*.vercel.app`; a bought domain is a later find-and-replace of the live origin. |
| 3 | API packaging | **Bundle at build time** and emit the **Build Output API** (`.vercel/output`), proven on a Preview first. |
| 4 | Email for the beta | Gmail SMTP pool; Resend later with a domain. The 15 email pictures are served from the site (`client/public/email/`, `EMAIL_ASSETS_URL`). |
| 5 | Production detection (GA-007) | `config.ts` treats `VERCEL_ENV=production` as production; `NODE_ENV` stays unset on Vercel (it would skip devDependencies in the build). One test. Preview stays development-like (its logs print codes because `EMAIL_MODE=log`). |
| 6 | Error monitoring | Sentry free tier, alerts to the owner's Gmail; client + server; resume text, emails, cookies, AI keys scrubbed before sending. |
| 7 | Super-admin | Same inbox/name as the dev `.env`; **temporary** passphrase until the owner rotates it as the last step (human checklist §I). |
| 8 | Safety net | A minimal GitHub Actions workflow (frozen installs, typecheck, lint, client tests, build + bundle check, API bundle compile) + branch protection on `main`. Server DB tests stay manual (they wipe the test branch). |

**Verified facts (Vercel docs, 2026-10-11)** — Hobby cron: once a day, fires anywhere inside the hour; Fluid compute on Hobby: 300 s default and maximum, 4.5 MB body, 250 MB function; a function entry in `api/` at the project root is the zero-config rule — `server/api/` is not seen; `.vercel/output` written by the build is a supported way to publish (crons, headers, routes, functions). Neon: `production` branch exists, **0 tables**, not protected, window 6 h, region Singapore; local `.env` points only at dev and test. The API bundles (`bun build`, 854 modules, 8 MB, `@shared` resolved); `sharp` and the Prisma runtime must be copied beside it (trace with `@vercel/nft`).

**Execution order** (A = Claude builds, H = owner does; each step ends in a stop for review — nothing committed without a say-so)

| Step | Who | What |
|---|---|---|
| 0 | H | Human checklist §B: protect `production`, 3 secrets, Turnstile hostname, B2 CORS + `prod/tmp/` rule, Sentry project, log in for Claude |
| 1 | A | Fix the 2 client lint errors (`ErrorBoundary.tsx`, `SignupKit.tsx`); `config.ts` production detection + test; decide GE-014 (the 500 log prints the error object — scrub for Vercel logs) |
| 2 | A | Router switch: `BrowserRouter`, email links (`layout.ts appLink`, `emailView.ts`), `jobLink.ts`, `navigation.ts` comment, tests in `eventEmails.test.ts` / `signup.test.ts`; a small shim so old `/#/x` email links land on `/x` |
| 3 | A | `robots.txt`, `sitemap.xml`, `usePageMeta`, Open Graph tags, one share image (owner approves), orphan-link check, image clean-up |
| 4 | A | Packaging: root `vercel.json` + one build script that installs, builds the client, bundles the API, traces `sharp` / Prisma runtime, writes `.vercel/output` (routes: `/api/*` → function, files, then the SPA fallback; headers from `client/vercel.json`; `crons` entry for `/api/internal/sweep` daily; function `maxDuration` 300, region `sin1`). `client/vercel.json` is removed. Email pictures → `client/public/email/` |
| 5 | A + H | **Preview deploy** (dev database, Deployment Protection on): `/api/health`, a login, an upload, the sweep with the secret, no CSP errors. Iterate here until it passes; fallback if the Build Output route misbehaves: a root `api/index.ts` stub + `functions.includeFiles` |
| 6 | H | Production variables (human checklist §C) and database (§D: snapshot, rehearsal branch, `db:deploy`, `gate:hash`, `db:seed:base`) |
| 7 | A + H | Merge to `main` → production deploy → human checklist §E and §F (live scenarios, `ai:check`, `ai:eval` once on production's keys) |
| 8 | A | Sentry with scrubbing; strict CSP report-only first, then enforced; CI workflow; docs (env-setup §6, README live URL, architecture routing row, FRONTEND-GUIDE, memory.md) |
| 9 | H | Search Console, uptime monitor, restore test, §G beta readiness, then §I (rotate the passphrase) |

**Still open for the owner:** who approves companies in the beta; the exact number of Gmail senders / Gemini keys; whether to fix GE-014 and the `qs` advisory now; whether a real support mailbox exists for `support@hirelens.app`; the 1200×630 share image.

### B19 — as built (2026-10-15 → 10-17)

**Live since 2026-10-17** at https://hire-lens-wheat.vercel.app (PR #24, merge `3e6e91d`). Handoff log: [b19-progress.md](b19-progress.md).

- **Steps 1–4 (built):** `VERCEL_ENV` production detection (`config.ts`); GE-014 scrubbed 500 log (`describeError`); BrowserRouter + `/#/` shim, email / web-view / job links without the hash; `usePageMeta` on the public pages, Open Graph tags and a 1200×630 share image, `robots.txt`, `sitemap.xml` (7 pages); the logo as WebP, unused images deleted; packaging = root `vercel.json` → `scripts/vercel-build.mjs` writing `.vercel/output` (client static + email pictures under `/email`, the API bundled with `bun build` into one `nodejs22.x` function in `sin1`, `maxDuration` 300, `sharp` copied beside it, safe headers + report-only strict CSP, cron `0 20 * * *`). `client/vercel.json` removed.
- **Audit fixes (built):** GB-016, GB-008, CL-020, GE-004, GC-001/002/003, GB-005, GB-007, GB-009, GD-015, GA-020/GB-013 indexes.
- **D4 (built):** the wizard's six fields (father's name, experience level, preferred location, expected salary ₹/year, work preference, photo) stored on `CandidateProfile`, editable on the profile, shown to recruiters in the candidate panel, never sent to the AI; photo in B2 like a logo (`photos/<user>/…webp`). Migration `20261015120000_b19_profile_fields_and_indexes` (also `pg_trgm` + 4 GIN indexes, `EmailLog.sentAt`).
- **Step 5 (Preview):** Root Directory switched to the repo root, framework Other (2026-10-16). Health, pages, 404s, headers, login, `/#/about` → `/about`, email pictures checked on a Preview; B2 CORS allows only the live origin + localhost, so uploads are checked live.
- **Step 6:** production variables added (super-admin trio with the **temporary** passphrase, support email ×2, `EMAIL_ASSETS_URL`, Sentry DSN ×2); Turnstile hostname added (the real key pair was already set). Neon: manual snapshot `before-b19-first-deploy-2026-10-16`, rehearsal branch (13 migrations + base seed + guard check, then deleted), then the owner ran `db:deploy` + `NODE_ENV=production db:seed:base` on `production` (13 migrations, 1 super-admin, 8 templates / 1 default, marker `production`).
- **Step 7:** merged; live checks passed (pages + reload, API + database, 404s, headers incl. HSTS, robots / sitemap / share image / email pictures, `/#/about`, sweep refuses a wrong secret, cron registered, Sentry test error received tagged `production`). `ai:check`: 14/14 keys working; `ai:eval` **PASS** — 30/32 in band (94%), 11/11 injections held (run with the keys in `server/.env`: Vercel keeps production's keys hidden, so they can't be pulled to a laptop).
- **Step 8:** Sentry client (`@sentry/browser`, lazy chunk) + server (`@sentry/node` v11), scrubbed; CI `.github/workflows/ci.yml` (green); CSP still **report-only** — Zod's eval probe removed (`client/src/zodSetup.ts` in its own `zod` chunk); enforce after the owner's signed-in pass shows no violations.
- **Not done / differs from the plan:** Neon branch protection refused (free plan) → manual snapshot + the seed guard instead. GitHub branch protection refused (private repo on the free plan). `vercel/eve` skill not installed (not relevant).
- **Owner only, still open:** §E checks by hand (gate → `/super`, cookie flags, a real upload, emails to Gmail/Outlook/Yahoo, phones, Turnstile on a phone, WhatsApp preview, Lighthouse), Search Console, uptime monitor, Neon restore test, §G beta readiness, then **§I rotate the passphrase** (before inviting anyone); decide about `support@hirelens.app` (no mailbox exists).

### Before B19 starts — risks and decisions (found 2026-10-10; "verify" = check Vercel / Neon's current docs)

**Starting facts.** The Neon `production` branch is empty (no tables) and **not protected**; its restore window is
6 hours (`history_retention_seconds` 21600). There is no root or server `vercel.json`, no cron entry for
`/api/internal/sweep`, and no `/api` routing rule; `client/vercel.json` rewrites everything to `/index.html`, which
would swallow `/api`, `/robots.txt` and `/sitemap.xml`. Functions are found in an `api/` folder at the project
root, and ours is `server/api/` — one root `vercel.json` (client build, function entry, `/api/*` → function, then
the SPA fallback, in that order) is expected; budget a Preview deploy or two for this (verify).
`client/public/photoes/logo.png` is 3.8 MB. No `.github` folder: no CI or branch-protection rules in the repo.

**Decisions the owner still has to make:** (1) one Vercel project for site + API (recommended — the same-origin
security work and the `SameSite=Lax` cookie assume it) or two; (2) `*.vercel.app` or a bought domain (email
deliverability, trust, Search Console); (3) production email: Gmail SMTP pool or Resend with a verified domain;
(4) error monitoring — which service, who gets alerts; (5) who is the production super-admin (email, name, new
passphrase); (6) merge path and who deploys (deploy from `main` only); (7) replace the old demo URL or keep it
for the viva.

**Hard problems:** function limits (duration, memory, 250 MB bundle — `sharp`, `pdf-lib`, `unpdf`, `@aws-sdk`
are the heavy ones; the 30 s database limit must be below the function's) and the sweep's 4-minute budget
(verify); cron frequency on the free tier may be once a day (verify); **`KEYS_SECRET` is forever** — back it up
before the first AI key is saved on production; make a manual snapshot before seeding because the restore window
is 6 hours; turn on Neon branch protection for `production`.

**Things that quietly break:** emails already sent contain `/#/…` links (plan the redirect after the router
switch); production needs the real Turnstile keys and the live hostname (the always-pass test keys stay off
production); Preview deployments are public and use the `dev` database with demo accounts — turn on Deployment
Protection and never give Preview production secrets; set `VITE_SUPPORT_EMAIL` to a mailbox that exists; seed
production with `db:seed:base` only, never `db:seed`; `NODE_ENV` defaults to "development" if unset (GA-007) — set
it; Backblaze file links may redirect through another region (slow, not wrong).

**Cheap extras:** an uptime monitor on `/api/health`; a written rollback plan (Vercel "promote previous
deployment"; migrations are one-way); GitHub branch protection and a minimal CI workflow (frozen install,
typecheck, tests); a 10-minute go-live smoke list that doubles as the viva demo script.

---

## Phase B20 — Docs, UML deviations, viva prep · S

**Goal:** documents describe what was built.
**Build:** README / HowMuchDone / FRONTEND-GUIDE / A-to-Z "as built"; architecture §9 → "as built";
deviations table final; `.drawio` untouched (list differences); memory.md; one-page viva notes
(adapter pattern, domain-by-domain switch, UX-only frontend guard, httpOnly cookie, presigned
uploads, tenancy in queries, no auto-close, AI never decides, exam import never moves a card, email
codes, approvals + flags, hidden gate and why the passphrase is only a server-side hash).
**Done when:** the owner signs off the docs.

---

## After launch — Google extras (B21–B23), planned 2026-10-16

**Where they came from:** the owner's Google API study (`Resources/Gemini APIs Idea.pdf`, 2026-10-08). The
owner picked FCM (#241), Model Armor (#395), Places (#428), Geocoding (#266), Picker (#318), Drive (#301) and
Sign in with Google, then decided (2026-10-16, multiple choice):

| Topic | Decision |
|---|---|
| Money | **100% free only — no billing account, no card, no budget.** |
| When | After B19 is live (and B20). Nothing of this inside B19. Setup (project, keys, tests) may be done earlier. |
| Dropped | **Sign in with Google**, **Model Armor** (owner removed them) · **Places, Geocoding** (Google: without billing, Maps APIs allow 1 request a day) |
| Instead of Places / Geocoding | Our own free Indian city list (B22) |
| Google project | One new project `HireLens` under `cppraja5722@gmail.com` for Drive and Firebase — setup in [env-setup.md](env-setup.md) §9, §10 |
| Order | B21 Drive → B22 city list → B23 push |

Both features need the strict CSP (B19 step 8) widened and the Privacy page to name the Google service used.

### Phase B21 — Google Drive: pick a file, save to Drive · S

**Decisions:** candidates can pick their **resume** from Drive (signup, profile, apply); recruiters can pick
the **exam results file** from Drive (exam import); the super-admin gets **"Save to Google Drive"** beside the
audit log's Excel download. No new exports for recruiters/admins.

**Facts (checked 2026-10-16):**
- Scope `drive.file` only — non-sensitive; the app sees just the picked file and the files it creates
  ([scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)). Verification optional
  with non-sensitive scopes ([support 13463073](https://support.google.com/cloud/answer/13463073)); the
  unverified-app screen and the 100-user cap apply only to sensitive/restricted scopes
  ([7454865](https://support.google.com/cloud/answer/7454865), [15549945](https://support.google.com/cloud/answer/15549945)).
  Without brand verification the consent screen shows the address, not "HireLens".
- Standard Drive API use is free ([limits](https://developers.google.com/workspace/drive/api/guides/limits)).
  Projects made after 2026-05-01 have the new quotas; charges for going *over* quota are planned "later in
  2026" — our volume is tiny.
- Flow ([web picker](https://developers.google.com/workspace/drive/picker/guides/web-picker)): load
  `https://apis.google.com/js/api.js` + `https://accounts.google.com/gsi/client` on the first click →
  `google.accounts.oauth2.initTokenClient` → `requestAccessToken()` from the click → `PickerBuilder` with
  `setOAuthToken`, `setDeveloperKey`, `setAppId(<project NUMBER>)` (required for `drive.file`) → download with
  `GET https://www.googleapis.com/drive/v3/files/{id}?alt=media` + Bearer token
  ([downloads](https://developers.google.com/workspace/drive/api/guides/manage-downloads)); save with
  `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart` (≤ 5 MB; larger = resumable)
  ([uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads)). CORS for our origin
  was tested OK on both endpoints.
- Google Docs-native files (`application/vnd.google-apps.*`) can't be downloaded as they are.

**Build:**
- `client/src/lib/google/drive.ts` — load the two scripts on demand, get a token, open the picker (filtered by
  type), refuse a file over the limit **before** downloading (the picker returns the size), download → `File`.
  `saveToDrive(blob, name, mime)`.
- `features/upload/DrivePickButton.tsx` — "Pick from Google Drive" next to the existing picker; the `File` goes
  into the **same** `useFileUpload` (same server checks: PDF, 5 MB, 5 pages, "not a resume"…). **No server
  change, no table.** Used in `CandidateSignupForm`, `CandidateProfile`, `ApplyModal` (PDF only) and
  `ExamImportModal` (.xlsx / .xls / .csv / .pdf).
- `pages/shared/AuditLogPage.tsx` + `lib/export/auditXlsx.ts` — build the same workbook as bytes →
  "Save to Google Drive" (super-admin only, as the export is).
- Hidden when the three `VITE_GOOGLE_*` values are empty; a closed popup / blocked third-party cookies just
  leave the normal upload — never a dead end.
- CSP (`scripts/vercel-build.mjs`): `script-src https://apis.google.com https://accounts.google.com/gsi/client`;
  `frame-src https://docs.google.com https://accounts.google.com/gsi/`; `connect-src https://www.googleapis.com
  https://accounts.google.com/gsi/`; `style-src https://accounts.google.com/gsi/style`. Add what the report-only
  log shows (`gstatic`, `content.googleapis.com`). Never send COOP `same-origin` (it breaks the token popup).
- Privacy page: "If you choose Google Drive, Google shows you a picker; we receive only the file you pick."

**Ask at build:** a Google Sheet picked for an exam — export it as .xlsx, or refuse with "download it as Excel
first"?
**Tests:** `drive.ts` with mocked `google`/`gapi`; one manual pass (Chrome, Chrome with third-party cookies
blocked, Edge) on localhost and live.
**Done when:** a resume and an exam file picked from Drive pass the same checks as a normal upload; the audit
file appears in the super-admin's Drive; with empty variables nothing changes.

### Phase B22 — Our own city list + "jobs near me" · M

**Data (checked 2026-10-16):** GeoNames `cities1000` filtered to India — **7,131 places**, states from
`admin1CodesASCII.txt` (36, current names: Telangana, Ladakh…), old names in the alternate names (Bangalore →
Bengaluru, Gurgaon → Gurugram, Bombay → Mumbai). Licence **CC BY 4.0, commercial use allowed, credit
required** ([readme](https://download.geonames.org/export/dump/readme.txt), [terms](https://www.geonames.org/export/)).
Rejected: simplemaps free (354 cities), data.gov.in pincodes (post offices, licence unclear).

**Build:**
- `server/scripts/buildCities.ts` — downloads the two files, keeps `geonameId, name, state, lat, lng,
  population, Latin alternate names`, writes a checked-in data file; a few tech-park localities added by hand
  (Whitefield, Electronics City, Hinjawadi — from `IN.zip`).
- Table `City` + base seed (every environment). `GET /api/lookups/cities?q=` — type-ahead, ranked by
  population, old names match, same name in two states shows the state. Rate-limited like other lookups.
- One `CityInput` type-ahead for: `JobForm` (job location), candidate signup + profile (location, preferred
  location), company signup / recruiter signup / `CompanyProfile` (HQ city); the board's location filter.
- "Jobs near me" on the board: from the candidate's city (or the browser's location — needs
  `Permissions-Policy` `geolocation=(self)` in `scripts/vercel-build.mjs`, today `geolocation=()`) → distance in
  SQL (no PostGIS), radius choices.
- Credit line on About + Privacy: "Place data © GeoNames (geonames.org), CC BY 4.0".

**Ask at build:** may a person still type a place that isn't in the list (villages)? Store a city id next to
the text? What happens to existing free-text locations (match them once, or leave them)? Browser location or
city only? Radius choices.
**Done when:** every location box suggests places, typos no longer split the board filter, "near me" lists
jobs by distance — all with no outside service.

### Phase B23 — Push notifications (Firebase Cloud Messaging) · L

**Decisions:** **all four roles**; **every notice that already goes to the bell** can also pop up on a device;
off until the person presses "Turn on notifications" on that device. A **push-only service worker** (no
caching, no fetch handler) is allowed — the one exception to B18's "no service worker".

**Facts (checked 2026-10-16):**
- FCM is no-cost on every plan; Spark needs no payment details
  ([pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans),
  [pricing](https://firebase.google.com/pricing)). Only Cloud Functions need the paid plan — we send from our
  own server with HTTP v1 + a service account ([auth-server](https://firebase.google.com/docs/cloud-messaging/auth-server)).
- **New API:** Firebase JS SDK ≥ 12.14 (13.0.0 on 2026-10-07): `register(messaging, { vapidKey,
  serviceWorkerRegistration })` + `onRegistered(fid => …)`; `getToken()` / `deleteToken()` are obsolete, the
  send API's `token` field is deprecated for `fid` ([client](https://firebase.google.com/docs/cloud-messaging/js/client),
  [messages](https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages)).
- Our own service worker at any path is allowed when its registration is passed in.
- iPhone/iPad (16.4+): only when the site is **added to the Home Screen** with a manifest `display: standalone`;
  permission only from a tap ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)).
- **Tested 2026-10-16** (env-setup §10): Spark project, our own server, `fid` target → delivered. Replacing the
  Web Push key pair made the old device answer 404 until it unregistered and registered again — re-register when
  the key changes.
- Dead device: `404 UNREGISTERED` (delete), `400 INVALID_ARGUMENT` (delete if our payload is valid); never
  retry 400/401/403/404; 429 → wait `retry-after` (default 60 s); timeout ≥ 10 s; payload ≤ 4 KB; 600k
  messages/minute per project ([manage](https://firebase.google.com/docs/cloud-messaging/manage-tokens),
  [errors](https://firebase.google.com/docs/reference/fcm/rest/v1/ErrorCode),
  [quotas](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas)).

**Build:**
- Table `PushDevice { id, userId, fid (unique), label, createdAt, lastSeenAt }` + migration.
  `PUT /api/me/push-devices` (save / refresh the FID), `DELETE …/:id`. Removed on sign-out (this device) and
  for every device of an account that is disabled, deleted or has its `tokenVersion` bumped.
- `server/src/lib/push.ts` — token from the service account (`google-auth-library`, scope
  `https://www.googleapis.com/auth/firebase.messaging`) → `POST https://fcm.googleapis.com/v1/projects/{id}/messages:send`
  `{ message: { fid, webpush: { notification: { title, body }, fcm_options: { link } } } }`. Sent **after** the
  transaction commits, in the background like emails (`waitUntil`); a push failure never fails the action.
  Hooked where `notify()` / `notifyMany()` are called. Empty `FCM_*` = no push.
- Client: `public/push-sw.js` (bundled; shows the notification, opens the link on click — nothing else),
  `lib/push.ts` (`isSupported()`, permission from a click, `register`, `onRegistered` → server), a web app
  manifest (`display: standalone`, icons) for iPhone, a "Notifications on this device" switch on each role's
  Account page.
- CSP: `connect-src https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com` (+
  `fcm.googleapis.com` if reported); `worker-src 'self'` already there.
- Privacy page: push through Google Firebase; what the notification shows.

**Ask at build:** what a lock-screen notification may show (a bell message names jobs and candidates — full
text, or "You have a new HireLens update"?); one switch, or per kind; a limit for the super-admin's platform
notices.
**Done when:** with the switch on, a stage change pops up on a closed tab in Chrome/Edge/Firefox and on an
iPhone Home Screen app; switching off or signing out stops it; a dead device is removed by itself.

---

## Master checklist

**Baseline**
- [x] B0 multi-company frontend reviewed, committed, merged (+ tool files git-ignored)

**Foundation (B1–B4)**
- [x] B1 server skeleton + error shape + tests
- [x] B2 `shared/` used by both sides
- [x] B3 Prisma schema + partial unique indexes + base/demo seeds (same ids)
- [x] B4 client `http.ts` + MSW fake server + transition bridge

**Domain by domain (B5–B15)** — each also switches its client adapters
- [x] B5 login, sessions, `tokenVersion`, RBAC + company scope (+ invited setup and the server-side gate, pulled forward; demo logins removed)
- [x] B6 B2 uploads (logos, resumes) + candidate profile (+ content checks, warnings, compression, preview/download)
- [x] B7 real emails (HTML templates) + 3 signups + verify-email + expiry sweep; Dev inbox deleted; Turnstile + email limits on signups and "send code" (pulled forward from B18)
- [x] B8 approvals, company profile/changes, super-admin, templates (≤ 20 per company), audit, notifications (15 s bell since 2026-10-18 — owner decision, replaces 60 s; newest 100, read ones deleted after 90 days) (server-side gate: done in B5)
- [x] B9 team management (temporary password shown once, valid 7 days; reassignment on disable / delete; emails on disable and reset)
- [x] B10 jobs & pipelines (paged public board, owner-only edits, closing locks the job's details, job audit rows)
- [x] B11 applications, moves, evaluations (profile resume or another file, 10 applications a day, "moved meanwhile" → 409, no evaluation after a close)
- [x] B12 analytics (counted in SQL; India days, drafts left out, top 10 jobs, "Former recruiters" row, 60 s refresh)
- [x] B13 Gemini scoring (+ Groq backup, the super-admin AI usage page) — 2026-10-04
- [x] B13a Ctrl+K command palette (pages, actions incl. the page's own, jobs, Recent wiped at sign-out) — 2026-10-04
- [x] B13b search by meaning (Kanban box, Find candidates, public board, Recommended for you, Similar roles; its own embedding budget) — 2026-10-04
- [x] B13c AI quality and safety — **server built 2026-10-08** (temperature 0, model + prompt version stored, score bands, blind match, the "addressed to an AI" flag, `bun run ai:eval`: 30 of 32 in band, 11 of 11 injection cases); **client part built 2026-10-08** (the badge, Terms / Privacy)
- [x] B13d profile suggestions from the resume — **server built 2026-10-08** (headline + skills from the same call); **client part built 2026-10-08** ("Found in your resume" on the profile)
- [x] B13e similar resume badge — **server built 2026-10-08** (`/api/applications/:id/similar-resumes`, same job only); **client part built 2026-10-08** (the badge in the candidate panel)
- [x] B14 exams + OCR (results on the server, PDFs really read, files kept until the job closes, import history with Remove) — 2026-10-04
- [x] B15 event emails
- [x] B15b email reliability (accounts take turns, retry, `/super/email`), the weekly health check (`/super/health`), AI keys added from the app — 2026-10-04

**Finish (B16–B20)**
- [x] B16 in-app mock retired (test-only fake server; `bun run build` checks the bundle) — 2026-10-08
- [x] B17 password reset (6-digit code) and change (Account page), lookups/settings UI — **S2 and admin transfer dropped** (owner, 2026-10-08)
- [x] B18 (built 2026-10-09, committed `f408fc3` 2026-10-10; audit fixes F1–F6 and F8 uncommitted, see "Added by the audit") Turnstile on login (after 3 failed tries) / the gate / forgot password (built with its route in B17) in one designed frame, rate limits on every public write, security review, speed (pages on demand, fonts, cached logos) (demo logins removed: done in B5; Turnstile + limits on signups and "send code": done in B7)
- [x] B19 deployed on Vercel, clean production, smoke-tested live (2026-10-17; owner's hand checks + Search Console still open — see "B19 — as built") (+ normal URLs, robots.txt, sitemap.xml, page titles / descriptions / canonical tags, Search Console; after the deploy: error monitoring, the Neon restore window, `ai:eval` on production's keys)
- [ ] B20 docs + viva notes

**After launch — Google extras (100% free, no card)**
- [x] Setup: Google Cloud project `HireLens` + Firebase (Spark), keys tested and in `.env` (env-setup §9, §10) — 2026-10-16 (Drive pick + save and a real push tested; no billing)
- [ ] B21 Google Drive — pick a resume / exam file, save the audit log to Drive
- [ ] B22 own city list (GeoNames, CC BY) — type-ahead + jobs near me
- [ ] B23 push notifications (FCM) — all roles, opt-in per device

---

## Deviations from UML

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
6. **From B18** (`docs/security-checklist.md`): turn on **Vercel Deployment Protection** for Previews (they are public and use the dev database with the demo accounts); add the **strict content security policy** and test it on a Preview; run the live checks (default credentials, cookie `Secure`, `X-Forwarded-For` behind Vercel, source maps, `/.env` and `/.git/config` on the live domain, database network access, branch protection).

