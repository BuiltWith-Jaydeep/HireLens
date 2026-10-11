# HireLens — Product Requirements Document (PRD)

> **Project:** HireLens — a Recruitment Pipeline Tracker
> **Author / Owner:** Jayadip (MCA Sem 3, GTU) — solo developer
> **Document status:** Living document — update as scope changes (see [memory.md](memory.md))
> **Current build phase:** Frontend done on a mock API that behaves like the backend — now a **multi-company platform** (companies, 4 roles, signups with email codes, approvals, super-admin). Outside services set up and tested ([env-setup.md](env-setup.md)). **Backend built through B18:** the server skeleton (B1), the shared rules (B2), the database — 27 tables on Neon with base + demo seeds (B3; 29 since B13b and B15b) — and **auth (B5: login, sessions in an httpOnly cookie, RBAC + company scope, an invited recruiter's setup, the hidden gate)**, **files (B6)** and **signups with real email (B7: the three signups, email verification, Turnstile, per-inbox limits)** and **the platform screens (B8: recruiter approvals, the company profile and its change requests, every super-admin page, pipeline templates, the audit log and notifications)** and **team management (B9)** and **hiring (B10 + B11: jobs and their pipelines, the paged job board, applications, Kanban moves, evaluations)** and **analytics (B12)**, **AI resume scoring (B13)**, **the Ctrl+K palette and search by meaning (B13a + B13b)**, **exam results with real PDF text and OCR (B14)**, **event emails (B15)** and **email reliability, the weekly health check and AI keys from the app (B15b)** are built — no domain runs on the in-app mock any more. **The mock left the app (B16) and password reset / change plus the super-admin's matching lists and timers are built (B17, 2026-10-08).** **Hardening is built (B18, 2026-10-09) and the audit of B5–B18 was followed by fix batches on 2026-10-11 (phases.md, "Added by the audit").** Still to come: B19–B20 (deployment, final docs). The plan is [phases.md](phases.md).
> **Last updated:** 2026-10-08 (status after B15b; the super-admin can switch candidate or company update emails off for everyone) · 2026-10-04 (B13a + B13b: the command palette, Find candidates and search by meaning in §7) · 2026-10-03 (status after B11: the team, jobs, applications and evaluations on the server) · 2026-10-03 (status after B8: approvals, company changes, templates, audit log and notifications on the server) · 2026-10-03 (status after B7: real signups and email) · 2026-10-03 (status after B6: real file uploads) · 2026-10-03 (status after B5: real login and sessions) · 2026-10-02 (status after B3; notices go to the company's admin, not "all admins") · 2026-09-30 (multi-company platform: company admin signup, recruiter signup matched to a company + admin approval, email verification, super-admin, audit log — full spec in [signup-and-approval-flow.md](signup-and-approval-flow.md))

---

## 1. One-line summary

**HireLens is a multi-company hiring platform: any company — a clothing startup, a cafe chain, a clinic, an IT firm — registers itself, brings in its recruiters, posts jobs (each with its own hiring pipeline and number of vacancies), receives applications with resumes, and moves candidates through a visual pipeline (Kanban) with scoring and an AI resume match score — replacing the messy spreadsheets they use today. Each company sees only its own hiring; candidates apply across companies.**

---

## 2. The problem we are solving

Small companies and startups track hiring in **spreadsheets**. That breaks down fast:

- No single source of truth — the spreadsheet gets copied, emailed, and forgotten.
- No visual sense of "where is each candidate in the process."
- Resumes live scattered across email inboxes, not attached to a candidate record.
- No scoring/notes history — decisions are made from memory.
- Candidates have zero visibility into their own application status.

**HireLens replaces the spreadsheet** with a role-based app: a clean pipeline board, resumes attached to each application, structured scoring, and status visibility for the candidate.

---

## 3. Who is this for? (Target users)

There is **one login gate, four completely different experiences** behind it (the super-admin enters through a hidden gate). A user sees almost nothing in common with the other roles after logging in. **Companies are tenants:** every recruiter, admin and job belongs to exactly one company, and a company never sees another company's data.

| Role | Who they are | What they primarily do | What they must NEVER see |
|---|---|---|---|
| **Candidate** | A job seeker | Browse open jobs, apply with a resume, track their own application's stage, read notifications | Their own scores or a recruiter's private notes about them |
| **Recruiter** | A hiring employee at the company | Post/edit jobs (choosing each job's pipeline and vacancies), **request** a job's close, view applicants on that job's Kanban board, move them through its stages, score & note candidates, see each applicant's AI match score, view their own analytics | Other recruiters' jobs; admin/user-management |
| **Company admin** | The company's CEO / owner / founder — exactly **one per company** | Registers the company; company analytics; **approves recruiters who ask to join** and manages Recruiter accounts (create with a temporary password, edit, reset password, disable/enable, delete with job reassignment); owns the company profile; oversees every job of the company (read-only pipeline) and **finalizes every job close**; company audit log | Other companies' anything; not a day-to-day pipeline worker: cannot move applications or edit jobs |
| **Super-admin** | The HireLens platform owner (seeded) | Reviews **company registrations** and name/website/LinkedIn changes; disables/enables companies; manages industries and global pipeline templates; platform counts; full audit log | Any company's candidates, resumes, scores, notes or boards |

### Critical access-control rule (design decision — do NOT get this wrong)

Full spec: [signup-and-approval-flow.md](signup-and-approval-flow.md).

- **Candidates self-register** (`/signup/candidate`) → email code → signed in. Role set by the API.
- **Company admins self-register the company** (`/signup/company`) → email code → **a HireLens super-admin approves the company** before anyone at it can log in. **One admin per company, one company per website.**
- **Recruiters** either sign up (`/signup/recruiter`) — the API matches them to an **existing** company by **website → name → LinkedIn page**; no match = refused, nothing created — then email code → **that company's admin approves**; or they are **created by their company admin** (temporary password; first login = email code + own password).
- **The super-admin is seeded** and logs in only through a hidden gate on the login page.
- **Every account proves its email with a 6-digit code before it can log in.** One email = one account, whatever the role.
- **Tenancy is enforced by the API**: an admin's reads and writes are limited to their company.

> ⚠️ **Never build a single signup form with a "choose your role" dropdown.** The role comes from *which* signup page was used and is set by the API; a recruiter's company comes from matching, never from a free choice. See [rules.md](rules.md) and [architecture.md](architecture.md).

---

## 4. The four user journeys (in plain words)

**Candidate:** browses open jobs (no login needed to look) → signs up / logs in (the signup wizard previews an AI score of the resume) → applies to a job (uploads resume) → sees *their own* application sitting in one of **that job's** stages (every job can have different stages) → gets notified when a recruiter moves them → can withdraw (the record stays as "Withdrawn"), or decline an offer once in the final stage ("Offer declined", frees the seat) → never sees recruiter scores, notes or the AI match score. They *do* see their own general resume score on the Profile page.

**Recruiter:** signs up at `/signup/recruiter` (matched to their company, email code, company admin approves) — or gets an account from their admin → logs in → posts a job (the company is always their own), picking a pipeline template (Standard / Quick exam / Technical / Full corporate) or building a custom one, and the number of vacancies → candidates apply (each gets a one-time AI match score) → opens that job's Kanban board → moves cards one step forward/back or rejects them, filtering by match score → opens a card to leave a score/note → when the final stage reaches the vacancies they get a **"capacity reached"** notice (the job stays open) → when done, clicks **Close** (the job goes to *closing*: hidden from the board, awaiting an admin) → checks their analytics.

**Company admin (CEO):** registers the company at `/signup/company` (3 cards: you · company · web presence) → enters the email code → waits for HireLens → logs in → approves or rejects recruiters who asked to join (with impersonation warnings), or creates recruiter accounts directly → sees company-wide numbers and a "needs your attention" list of jobs awaiting their close → views any company job read-only → **finalizes a close**: open applicants are auto-rejected and notified; if the job is over capacity the admin must keep everyone or pick exactly `vacancies` candidates to keep → edits the company profile (name/website/LinkedIn only through a HireLens-approved change request) → reads the company audit log.

**Super-admin (HireLens):** draws a circle around the logo on the login page → passphrase → reviews new companies and company-detail changes (approve / reject with a reason) → disables or re-enables companies → maintains the industry list and global pipeline templates → reads the platform audit log. Never opens a company's candidates.

---

## 5. The 7 modules (scope)

The project is 7 modules with clean boundaries. Do **not** shrink the module count — instead scope each into **Core (must build)** and **Stretch (if time allows)**.

| # | Module | Owns | Core (must build) | Stretch |
|---|---|---|---|---|
| 1 | **Auth, Companies & Role Management** | Companies (tenants), user accounts, 3 signups (candidate / company admin / recruiter) with **email codes**, company matching, **approvals** (super-admin → companies, company admin → recruiters), login, JWT, RBAC + company scope, audit log, super-admin | Everything in [signup-and-approval-flow.md](signup-and-approval-flow.md) (built on mock) | Built in B17: forgot password (email code) and change password. Not planned: admin transfer, S2 domain rule, colleague vouching |
| 2 | **Job Postings** | Recruiters create/edit listings with **their own pipeline + vacancies**; two-step manual close (recruiter requests, admin finalizes); Candidates browse/search open jobs | CRUD by Recruiter, pipeline builder with templates, vacancies + capacity notice, draft/published/closing/closed, public list with filters | — (all built) |
| 3 | **Application Management** | The core application record: candidate applies to a job, resume attached, current stage **of that job's pipeline** (`stageId`). **Kanban is a *view* on this data, not a separate module.** | Candidate applies with resume upload; one record per (job, candidate) pair; move rules enforced; withdraw keeps the record as Withdrawn | — (withdraw built) |
| 4 | **Candidate Evaluation** | Scoring + notes, tied to an application, written by recruiters; **AI resume scoring** (general score for the candidate, job-match score for recruiter/admin); **exam results** imported per exam stage | Recruiter adds numeric score + text note per candidate per stage; AI match score + score filter on the board; exam stages with Excel/CSV result import, preview + confirm, per-stage categories and pass mark | Weighted scoring across multiple recruiters; real Gemini call (backend) |
| 5 | **Notifications** | Hiring events trigger in-app (later also email) alerts: stage change, new applicant, withdrawal, capacity reached, close requested/withdrawn, job closed, candidate selected, jobs reassigned, **access requested** (to the reviewer) — company events go **only to that company's admin** | In-app notification rows for every event above — **on the server since B8** for the approval and company events (each person reads only their own; newest 100; the bell refreshes every 60 s; read state saved; read ones removed after 90 days), and since B9–B11 for the hiring events; signup emails (B7) and approval / rejection / company-disabled emails (B8) are real | Since B15 six of these also email: a candidate's welcome, application received and selected; close requested and capacity reached to the company's admin; the closing report (counts only) to the admin and the job's owner. One "email me about updates" switch per account. No email for a rejection or a middle-stage move — those stay in-app |
| 6 | **Analytics Dashboard** | Role-scoped aggregated stats and charts | Progress buckets (Applied / In progress / Selected / Rejected / Withdrawn) across jobs + a per-job view of that job's real stages | Charts filterable by date range |
| 7 | **File Handling** | Resume upload/download via presigned URLs | Upload PDF resume, download later, type + size validation — **built in B6** (Backblaze B2, server-side content checks, compression, preview + download, warning badges) | Multiple attachments |

### On the Kanban board specifically

A **pipeline** is the sequence of stages a candidate moves through. **Every job owns its own pipeline** — there is no global stage list:

- The recruiter picks a template (Standard: Applied → Screening → Interview → Offer → Hired; Quick exam: Applied → **Exam** → Selected; Technical: Applied → Technical Interview → Coding Round → HR Interview → Selected; Full corporate: Applied → Resume Screening → Technical Interview → Manager Interview → Offer → Hired; Two exams: Applied → **Exam 1** → Interview 1 → **Exam 2** → Interview 2 → Selected) or builds a custom one (2–10 stages), and can add / remove / rename / reorder stages later, even after candidates applied.
- **Exam stages.** Any middle stage can be an **exam stage** — a job may have none, one or several. Each has its own settings (exam name, maximum marks, pass mark %, who can receive results, editable categories such as Excellent / Good / Average / Low). Its column gets **Import results**: the recruiter uploads the exam software's export (Excel/CSV; PDFs via simulated text/OCR in the frontend phase), checks a preview (detected columns, matched / needs review / unmatched / invalid rows) and confirms. Results attach to that stage of that job only (by stage id), earlier attempts are kept, and **nothing moves a candidate automatically**. Candidates never see exam results.
- **Applied** is always first (locked). The **final (hiring) stage** is always last (locked position, renamable — e.g. "Hired" or "Selected"). Middle stages are free.
- **Rejected** and **Withdrawn** are system outcome columns shown at the end of every board. Withdrawn is set only by the candidate.
- Removing a stage that still holds candidates asks the recruiter where to move them (an open stage); those candidates are notified.

A **Kanban board** is the visual version — each stage is a column, each candidate is a card, and moving a card is changing one `stageId` field on that application row (one `PATCH` endpoint). **Move rules:** one step forward or back, or Reject from any open stage; a final-stage card can only be marked **Offer declined** (by the candidate or the recruiter, while the job isn't closed); Rejected, Withdrawn and Offer declined cards cannot move. Moving into the final stage, Rejected or Offer declined asks for confirmation, then shows a 10-second **Undo** — the change is saved (and the candidate notified) only when the window ends or the recruiter leaves the board.

**Vacancies & capacity.** Each job has `vacancies`. *Confirmed* = applications in the final stage. When confirmed reaches vacancies, the owner and **the company's admin** get **one** "capacity reached" notification (again only if the count drops below and then crosses again). **The job never closes automatically** and moves are never blocked — going over capacity only shows a warning confirm.

**Closing is always manual and two-step.** The recruiter's Close sets the job to **closing** (hidden from the public board, no new applications, board still workable, the recruiter can withdraw the request). The company's admin **finalizes** it: every applicant in an open stage is rejected ("This position has been closed.") and notified; if the job is over capacity the admin must choose *keep all* or pick exactly `vacancies` to keep (the rest get "The position has been filled."). Admins can also close a published job directly. There is no reopen.

---

## 6. Feature list by priority (Must / Should / Might)

### MUST have (project fails without these)
- Public landing page + job listings (browsable without login).
- Auth: candidate, company-admin and recruiter signups with email codes; super-admin approval of companies; company-admin approval of recruiters; login for all four roles; JWT session; protected, role-based and **company-scoped** routes.
- Candidate: apply to a job with resume upload; view own applications and their stage.
- Recruiter: create/edit a job with its own pipeline and vacancies; request a close; Kanban board per job; move cards between that job's stages; score + note a candidate; import exam results into an exam stage (preview + confirm).
- Company admin: approve/reject recruiter requests; manage recruiter accounts; company profile; oversee the company's jobs; finalize job closes; company analytics; audit log.
- Super-admin: review companies and company changes; disable/enable companies; industries; global templates; audit log.
- Terms of Use and Privacy Policy pages (India, DPDP Act 2023).
- Notifications: in-app notification on stage change (candidate sees it).
- Every page implements the **4 states** — loading, success, empty, error (see [rules.md](rules.md)).

### SHOULD have (strongly improves the product / demo)
- Job search & filters (location, type, keyword).
- Recruiter analytics (applications per stage, time-in-stage).
- Candidate profile page (resume management).
- Email notification (Gmail SMTP now; Resend once a domain exists) mirroring the in-app one.
- Seed/demo data so the app never looks empty in a demo.

### MIGHT have (stretch / polish, only if time allows)
- Password reset via email.
- Interview scheduling.
- ~~Resume keyword match~~ — replaced by AI resume scoring (mock heuristic now, Gemini in the backend phase).
- Export (CSV) of applicants or analytics.
- Public SEO job board page.
- ~~Withdraw application / draft jobs~~ — built.

---

## 7. Page inventory (what screens exist, by role)

> All page components are **thin** — they delegate data to hooks and logic to the mock API layer (see [architecture.md](architecture.md)). Every page must handle **loading / success / empty / error**.

### Shared / public
| Page | Priority | What's on it |
|---|---|---|
| Landing | Must | Hero, value prop, "Browse jobs" + "Login/Signup" CTAs |
| Public Job Listings | Must | Card grid of open jobs, search + filters (no login needed) |
| Job Detail (public) | Must | Full job description; "Apply" (prompts login if not authed) |
| Similar roles (on Job Detail) | Might | Up to 4 open jobs close in meaning to the one shown (B13b) |
| Login | Must | Email + password, inline validation, error state |
| Signup — choose a path (`/signup`) | Must | Three cards: looking for a job · I recruit for a company · I run a company |
| Candidate signup (`/signup/candidate`) | Must | 3-card wizard; role auto-assigned; ends at the email code |
| Company signup (`/signup/company`) | Must | CEO/owner registers the company (you · company · web presence); ends at the email code; HireLens reviews |
| Recruiter signup (`/signup/recruiter`) | Must | Asks to join an existing company (matched by website → name → LinkedIn); ends at the email code; the company admin approves |
| Verify email (`/verify-email`) | Must | 6-digit code, resend countdown; signs candidates in, shows "waiting for approval" otherwise |
| Set up account (`/setup-account`) | Must | Invited recruiter's first login: code + own password |
| Terms / Privacy (`/terms`, `/privacy`) | Must | Plain-language legal pages (Indian law, DPDP Act 2023) |
| 404 / Not Found | Should | Friendly not-found with a way back |

### Candidate
| Page | Priority | What's on it |
|---|---|---|
| Candidate Dashboard | Must | Summary of their applications and current stages |
| Recommended for you (on the dashboard) | Might | Up to 5 open jobs close to the resume on the profile, not applied to yet — jobs only, never a score (B13b) |
| Apply flow (modal/page) | Must | Resume upload with progress bar; confirm application |
| My Applications | Must | List of applications + stage badges + detail |
| Application Detail | Should | That job's real stages as a stepper + timeline; withdraw; rejection reason (no scores/notes shown) |
| Profile / Resume | Should | Manage profile + uploaded resume + **AI general resume score** (0–100 + 2–3 tips) |
| Notifications | Must | In-app notification list, unread badge |

### Recruiter
| Page | Priority | What's on it |
|---|---|---|
| Recruiter Dashboard | Must | Summary of their postings + active applications |
| Manage Jobs | Must | List of their jobs with capacity meter; create / edit / request close / withdraw a close request |
| Job Form (create/edit) | Must | One page with sections + sticky summary rail: basics, company (prefilled), vacancies, optional salary, responsibilities/requirements lists, **pipeline builder with templates**; Save as draft / Publish |
| Pipeline / Kanban Board | Must | Columns = **this job's** stages + Rejected / Withdrawn / Offer declined; cards = applicants; drag or buttons to move (optimistic UI); capacity meter; AI match-score filter + sort; exam columns with result summary + **Import results** |
| Import Exam Results (dialog) | Should | File → progress → parsing → column mapping → preview with per-row fixes → confirm → summary |
| Candidate Evaluation panel | Must | Opens as a modal from a card: resume, AI match score + feedback, exam results per exam stage (with attempts), stage actions, score + note |
| Recruiter Analytics | Should | Their metrics: applications per stage, time-in-stage (Recharts) |
| Find candidates (`/recruiter/candidates`) | Should | Search everyone who applied to their jobs by name, by the exact words in a resume, or by what the resume means; one row per person; opens the board (B13b) |
| Board search (on the Kanban board) | Should | A name lights a card up at once; Enter finds resumes by their exact words and by meaning; matches ring, the rest dim, nothing moves (B13b) |
| Command palette (Ctrl+K, every signed-in role) | Should | Jump to a page, run an action, open a job (B13a) |
| Notifications | Should | Recruiter-relevant events |

### Admin
| Page | Priority | What's on it |
|---|---|---|
| Admin Dashboard | Must | Company analytics + "needs your attention" (recruiters waiting for approval, jobs awaiting their close, capacity reached) |
| Jobs (`/admin/jobs`) | Must | Every job in the org, any status, with owner, applicants, capacity; search + filters |
| Job detail (`/admin/jobs/:id`) | Must | Read-only pipeline board + evaluations; **Finalize close** (keep-all / pick-exactly-N choice when over capacity) |
| Recruiters (`/admin/recruiters`) | Must | **Team** tab: recruiter list; create (temporary password shown once, valid 7 days), edit, reset password, disable/enable, delete with reassignment. **Access requests** tab: verified signups asking to join, with warnings; approve / reject with a reason |
| Company profile (`/admin/company`) | Must | Logo, industry, size, city, founded, about (saved at once); name/website/LinkedIn via a change request HireLens approves |
| Audit log (`/admin/audit`) | Should | The company's approvals, account and profile changes |
| Find candidates (`/admin/candidates`) | Should | The same search over every applicant of the company (B13b); the read-only board has the same search box |
| Recruiter detail (`/admin/recruiters/:id`) | Should | One recruiter's profile, status, jobs and actions |
| User Management | Must | The company's team + the newest 200 candidates who applied to its jobs (read-only: name, email, status); search/filter; disable/enable recruiters |
| Org Analytics | Should | Aggregated charts (Recharts) across the org |
| Notifications | Must | Access requests, close requests, capacity reached, hires, reassignment |

### Super-admin (HireLens — reached only through the hidden gate on `/login`)
| Page | Priority | What's on it |
|---|---|---|
| Overview (`/super`) | Must | Platform counts (companies by status, people by role, jobs) — no candidate data |
| Requests (`/super/requests`) | Must | New company registrations and name/website/LinkedIn changes with warnings; approve / reject with a reason |
| Companies (`/super/companies`) | Must | Every company with counts; disable (reason) / enable |
| Industries (`/super/industries`) | Should | The industry list used by every signup; add, rename, hide |
| Pipeline templates (`/super/templates`) | Should | Global templates for companies of any field; create, edit, delete (not the default) |
| AI usage (`/super/ai`) | Should | Scoring: today's calls, keys by position, the two limits (B13). Smart search: its own calls, keys and two limits (B13b). Counts only |
| Audit log (`/super/audit`) · Notifications | Should | Every audit row; review notices |

---

## 8. Non-functional requirements

- **Security:** RBAC **and company scope** enforced on the backend (never trust the frontend; the actor and their company come from the session cookie, never the request body); JWT in httpOnly cookie (not localStorage); email verified before any login; file type/size validated on frontend **and** backend; no secrets in the client bundle (the super-admin passphrase is only ever a hash). See [rules.md](rules.md).
- **Tenancy & privacy:** a company sees only its own recruiters, jobs, applicants and audit rows; the super-admin governs companies without reading candidate data; every approval and account change is audited. India DPDP Act 2023 (see `/privacy`).
- **UX quality:** Every screen handles 4 states; loading/empty/error handled per the UX rules in [rules.md](rules.md). This is a graded, viva-facing project — polish on states matters as much as features.
- **Performance:** Sections load independently (graceful degradation); optimistic UI for Kanban drag; no blocking full-page spinners.
- **Consistency:** One glassmorphism design system, single theme (no dark/light toggle) — see [design.md](design.md).
- **Maintainability:** Types-first; mock API adapter so backend slots in without touching components.

---

## 9. Success criteria (definition of done for the frontend phase)

- Every page in the inventory (Must + Should) exists and renders.
- The API adapter layer is fully wired to the server (the mock bodies live on only as the client tests' fake server); all TypeScript types are defined.
- All four role flows work end-to-end against the server (and in the client tests, on the fake server).
- The 4-states rule is applied on every page.
- Routing + role protection work (a candidate can't reach recruiter/admin routes).
- Glassmorphism design system applied consistently.
- Seed/demo data present so no screen looks empty during a demo.
- `main` branch is always demo-safe.

---

## 10. Out of scope (explicitly not doing)

- Real-time collaboration / websockets.
- Mobile native apps (responsive web only).
- Payments / billing.
- Automated AI decisions: the AI score only *informs* a recruiter; it never moves or rejects a candidate by itself. The same goes for exam results — importing them never moves a candidate.
- Real OCR / PDF text extraction in the frontend phase (simulated until the backend).
- Automatic job closing (closing is always manual — see §5).

---

## 11. Tech stack (summary — full detail in architecture.md)

Frontend: React + Vite + TypeScript · Tailwind + shadcn/ui (restyled to glassmorphism) · Zustand (client state) · TanStack Query (server state) · React Hook Form + Zod · @dnd-kit/core (Kanban) · Recharts · React Router.

Backend (built through B18; deployment is B19): Node + Express 5 + TypeScript · Prisma 7 (`@prisma/adapter-pg`) · PostgreSQL 18 (Neon, Singapore) · Custom JWT (httpOnly cookie, 1 day) + bcryptjs · Cloudflare Turnstile (CAPTCHA) · Backblaze B2 (resumes, S3-compatible) · Gmail SMTP (email; Resend once a domain exists).

AI (built, B13): Google Gemini `gemini-3.5-flash-lite` for resume scoring, search by meaning and exam OCR, with Groq as a text-only backup, called only from the backend.

Tooling: **bun** for installs, scripts and local runs (no npm) · Vitest + React Testing Library for the client (473 tests in 40 files; MSW since B4) · `bun test` + Supertest on the server (804 tests in 38 files on 2026-10-11, incl. normal + edge scenarios for every table, the auth routes, the uploads, the signups, the platform screens, hiring, AI, search, exams, emails, passwords and the audit fixes — details in architecture.md §10).

Hosting: Vercel for frontend **and** backend (Express as Vercel Functions, region Singapore) · Neon (DB) · Backblaze B2 (files) · GitHub (source). Setup: [env-setup.md](env-setup.md).

> **Now vs later:** The frontend and the backend are built through B18 — every domain runs on the server and the app holds no mock code (B16). What is left is the deployment (B19) and the final docs (B20). See [phases.md](phases.md).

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
| 10 | Save Job, Schedule Interview, Email Candidate, Export, Change Password, Delete Account | **Change Password built in B17** (with forgot password by email code); the others are not built | Out of this phase's scope |
| 11 | Notifications in-app only | In-app everywhere; signup emails are real since B7 (Gmail SMTP, branded HTML); approval, rejection and company-disabled emails since B8; hiring-event emails since B15 (a candidate's receipt and selection, close requested, capacity reached, the closing report) | Approvals need email: the applicant can't log in yet |
| 12 | No exams and no result import | **Exam stage type** with per-stage config; Excel/CSV import with mapping, matching (ID → email → name), preview and confirm; attempts kept; nothing auto-moves. Since B14 results are stored on the server and a PDF is really read (its own text, OCR for a scan) | Campus/exam hiring |
| 13 | Delete recruiter reassigns active jobs; disable not modelled | Disabling **or** deleting a recruiter is blocked until every non-closed job (published, closing **and draft**) is reassigned to another **active recruiter of the same company** | Nothing is left with someone who can't log in |
| 14 | One organisation; one seeded admin | **Multi-company platform** for companies of any field: each company has exactly one admin (CEO/owner) who registers it publicly (`/signup/company`, one company per website); every admin read/write is scoped to their company; candidates are global | HireLens serves many companies |
| 15 | No platform-owner role | **Super-admin** (seeded 4th role): reviews company registrations and name/website/LinkedIn changes, disables/enables companies, manages industries and global templates, reads the full audit log — never a company's candidates. Logs in only through a hidden gesture gate on `/login` | Governance without data access |
| 16 | No audit trail | **Audit log** of approvals, rejections, account and company changes (company admin: own company; super-admin: all) | S16 accountability |
