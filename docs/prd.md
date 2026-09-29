# HireLens — Product Requirements Document (PRD)

> **Project:** HireLens — a Recruitment Pipeline Tracker
> **Author / Owner:** Jayadip (MCA Sem 3, GTU) — solo developer
> **Document status:** Living document — update as scope changes (see [memory.md](memory.md))
> **Current build phase:** Frontend-first with mock data (backend planned, not built yet)
> **Last updated:** 2026-09-27 (per-job pipelines, vacancies & manual closing, admin recruiter management, AI resume scoring — see §12 Deviations from UML)

---

## 1. One-line summary

**HireLens is a web app that lets small companies run their entire hiring process — post jobs (each with its own hiring pipeline and number of vacancies), receive applications with resumes, and move candidates through a visual pipeline (Kanban) with scoring and an AI resume match score — replacing the messy spreadsheets they use today.**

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

There is **one login gate, three completely different experiences** behind it. A user sees almost nothing in common with the other roles after logging in.

| Role | Who they are | What they primarily do | What they must NEVER see |
|---|---|---|---|
| **Candidate** | A job seeker | Browse open jobs, apply with a resume, track their own application's stage, read notifications | Their own scores or a recruiter's private notes about them |
| **Recruiter** | A hiring employee at the company | Post/edit jobs (choosing each job's pipeline and vacancies), **request** a job's close, view applicants on that job's Kanban board, move them through its stages, score & note candidates, see each applicant's AI match score, view their own analytics | Other recruiters' jobs; admin/user-management |
| **Admin** | The company's hiring lead / owner | Org-wide analytics; **manage Recruiter accounts** (create with a temporary password, edit, reset password, disable/enable, delete with job reassignment); oversee every job (read-only pipeline) and **finalize every job close** | Not a day-to-day pipeline worker: cannot move applications or edit jobs |

### Critical access-control rule (design decision — do NOT get this wrong)

- **Candidates self-register** through a public signup form (role auto-assigned = candidate).
- **Recruiters are created by an Admin** from inside the Admin panel — a recruiter **never** self-registers.
- **Admin accounts are not self-service** — one Admin is seeded directly in the database at setup.

> ⚠️ **Never build a single signup form with a "choose your role" dropdown.** If anyone can pick "Recruiter" or "Admin" at signup, you have built a privilege-escalation bug into your own project. See [rules.md](rules.md) and [architecture.md](architecture.md).

---

## 4. The three user journeys (in plain words)

**Candidate:** browses open jobs (no login needed to look) → signs up / logs in (the signup wizard previews an AI score of the resume) → applies to a job (uploads resume) → sees *their own* application sitting in one of **that job's** stages (every job can have different stages) → gets notified when a recruiter moves them → can withdraw (the record stays as "Withdrawn"), or decline an offer once in the final stage ("Offer declined", frees the seat) → never sees recruiter scores, notes or the AI match score. They *do* see their own general resume score on the Profile page.

**Recruiter:** logs in → posts a job, picking a pipeline template (Standard / Quick exam / Technical / Full corporate) or building a custom one, and the number of vacancies → candidates apply (each gets a one-time AI match score) → opens that job's Kanban board → moves cards one step forward/back or rejects them, filtering by match score → opens a card to leave a score/note → when the final stage reaches the vacancies they get a **"capacity reached"** notice (the job stays open) → when done, clicks **Close** (the job goes to *closing*: hidden from the board, awaiting an admin) → checks their analytics.

**Admin:** logs in → sees org-wide numbers and a "needs your attention" list of jobs awaiting their close → manages Recruiter accounts (create / edit / reset password / disable / enable / delete with reassignment) → views any job and its pipeline read-only → **finalizes a close**: open applicants are auto-rejected and notified; if the job is over capacity the admin must keep everyone or pick exactly `vacancies` candidates to keep.

---

## 5. The 7 modules (scope)

The project is 7 modules with clean boundaries. Do **not** shrink the module count — instead scope each into **Core (must build)** and **Stretch (if time allows)**.

| # | Module | Owns | Core (must build) | Stretch |
|---|---|---|---|---|
| 1 | **Auth & Role Management** | User accounts, login/signup, JWT issuing, role-based access (Admin/Recruiter/Candidate) | Register/login, JWT, 3 roles, protected routes (frontend + backend) | Password reset via email |
| 2 | **Job Postings** | Recruiters create/edit listings with **their own pipeline + vacancies**; two-step manual close (recruiter requests, admin finalizes); Candidates browse/search open jobs | CRUD by Recruiter, pipeline builder with templates, vacancies + capacity notice, draft/published/closing/closed, public list with filters | — (all built) |
| 3 | **Application Management** | The core application record: candidate applies to a job, resume attached, current stage **of that job's pipeline** (`stageId`). **Kanban is a *view* on this data, not a separate module.** | Candidate applies with resume upload; one record per (job, candidate) pair; move rules enforced; withdraw keeps the record as Withdrawn | — (withdraw built) |
| 4 | **Candidate Evaluation** | Scoring + notes, tied to an application, written by recruiters; **AI resume scoring** (general score for the candidate, job-match score for recruiter/admin); **exam results** imported per exam stage | Recruiter adds numeric score + text note per candidate per stage; AI match score + score filter on the board; exam stages with Excel/CSV result import, preview + confirm, per-stage categories and pass mark | Weighted scoring across multiple recruiters; real Gemini call (backend) |
| 5 | **Notifications** | Hiring events trigger in-app (later also email) alerts: stage change, new applicant, withdrawal, capacity reached, close requested/withdrawn, job closed, candidate selected, jobs reassigned | In-app notification rows for every event above | Email for the same events (via Resend); emailing closing stats to admins |
| 6 | **Analytics Dashboard** | Role-scoped aggregated stats and charts | Progress buckets (Applied / In progress / Selected / Rejected / Withdrawn) across jobs + a per-job view of that job's real stages | Charts filterable by date range |
| 7 | **File Handling** | Resume upload/download via presigned URLs | Upload PDF resume, download later, type + size validation | Multiple attachments / preview |

### On the Kanban board specifically

A **pipeline** is the sequence of stages a candidate moves through. **Every job owns its own pipeline** — there is no global stage list:

- The recruiter picks a template (Standard: Applied → Screening → Interview → Offer → Hired; Quick exam: Applied → **Exam** → Selected; Technical: Applied → Technical Interview → Coding Round → HR Interview → Selected; Full corporate: Applied → Resume Screening → Technical Interview → Manager Interview → Offer → Hired; Two exams: Applied → **Exam 1** → Interview 1 → **Exam 2** → Interview 2 → Selected) or builds a custom one (2–10 stages), and can add / remove / rename / reorder stages later, even after candidates applied.
- **Exam stages.** Any middle stage can be an **exam stage** — a job may have none, one or several. Each has its own settings (exam name, maximum marks, pass mark %, who can receive results, editable categories such as Excellent / Good / Average / Low). Its column gets **Import results**: the recruiter uploads the exam software's export (Excel/CSV; PDFs via simulated text/OCR in the frontend phase), checks a preview (detected columns, matched / needs review / unmatched / invalid rows) and confirms. Results attach to that stage of that job only (by stage id), earlier attempts are kept, and **nothing moves a candidate automatically**. Candidates never see exam results.
- **Applied** is always first (locked). The **final (hiring) stage** is always last (locked position, renamable — e.g. "Hired" or "Selected"). Middle stages are free.
- **Rejected** and **Withdrawn** are system outcome columns shown at the end of every board. Withdrawn is set only by the candidate.
- Removing a stage that still holds candidates asks the recruiter where to move them (an open stage); those candidates are notified.

A **Kanban board** is the visual version — each stage is a column, each candidate is a card, and moving a card is changing one `stageId` field on that application row (one `PATCH` endpoint). **Move rules:** one step forward or back, or Reject from any open stage; a final-stage card can only be marked **Offer declined** (by the candidate or the recruiter, while the job isn't closed); Rejected, Withdrawn and Offer declined cards cannot move. Moving into the final stage, Rejected or Offer declined asks for confirmation, then shows a 10-second **Undo** — the change is saved (and the candidate notified) only when the window ends or the recruiter leaves the board.

**Vacancies & capacity.** Each job has `vacancies`. *Confirmed* = applications in the final stage. When confirmed reaches vacancies, the owner and all admins get **one** "capacity reached" notification (again only if the count drops below and then crosses again). **The job never closes automatically** and moves are never blocked — going over capacity only shows a warning confirm.

**Closing is always manual and two-step.** The recruiter's Close sets the job to **closing** (hidden from the public board, no new applications, board still workable, the recruiter can withdraw the request). An admin **finalizes** it: every applicant in an open stage is rejected ("This position has been closed.") and notified; if the job is over capacity the admin must choose *keep all* or pick exactly `vacancies` to keep (the rest get "The position has been filled."). Admins can also close a published job directly. There is no reopen.

---

## 6. Feature list by priority (Must / Should / Might)

### MUST have (project fails without these)
- Public landing page + job listings (browsable without login).
- Auth: candidate signup, login for all roles, JWT session, protected + role-based routes.
- Candidate: apply to a job with resume upload; view own applications and their stage.
- Recruiter: create/edit a job with its own pipeline and vacancies; request a close; Kanban board per job; move cards between that job's stages; score + note a candidate; import exam results into an exam stage (preview + confirm).
- Admin: manage recruiter accounts; oversee all jobs; finalize job closes; org-wide analytics.
- Notifications: in-app notification on stage change (candidate sees it).
- Every page implements the **4 states** — loading, success, empty, error (see [rules.md](rules.md)).

### SHOULD have (strongly improves the product / demo)
- Job search & filters (location, type, keyword).
- Recruiter analytics (applications per stage, time-in-stage).
- Candidate profile page (resume management).
- Email notification (Resend) mirroring the in-app one.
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
| Login | Must | Email + password, inline validation, error state |
| Signup (Candidate only) | Must | Candidate self-registration; role auto-assigned |
| 404 / Not Found | Should | Friendly not-found with a way back |

### Candidate
| Page | Priority | What's on it |
|---|---|---|
| Candidate Dashboard | Must | Summary of their applications and current stages |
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
| Notifications | Should | Recruiter-relevant events |

### Admin
| Page | Priority | What's on it |
|---|---|---|
| Admin Dashboard | Must | Org-wide analytics + "needs your attention" (jobs awaiting their close, capacity reached) |
| Jobs (`/admin/jobs`) | Must | Every job in the org, any status, with owner, applicants, capacity; search + filters |
| Job detail (`/admin/jobs/:id`) | Must | Read-only pipeline board + evaluations; **Finalize close** (keep-all / pick-exactly-N choice when over capacity) |
| Recruiters (`/admin/recruiters`) | Must | Recruiter list; create (temporary password shown once), edit, reset password, disable/enable, delete with reassignment |
| Recruiter detail (`/admin/recruiters/:id`) | Should | One recruiter's profile, status, jobs and actions |
| User Management | Must | All users; search/filter; disable/enable |
| Org Analytics | Should | Aggregated charts (Recharts) across the org |
| Notifications | Must | Close requests, capacity reached, hires, reassignment |

---

## 8. Non-functional requirements

- **Security:** RBAC enforced on the backend (never trust the frontend); JWT in httpOnly cookie (not localStorage); file type/size validated on frontend **and** backend; no secrets in the client bundle. See [rules.md](rules.md).
- **UX quality:** Every screen handles 4 states; loading/empty/error handled per the UX rules in [rules.md](rules.md). This is a graded, viva-facing project — polish on states matters as much as features.
- **Performance:** Sections load independently (graceful degradation); optimistic UI for Kanban drag; no blocking full-page spinners.
- **Consistency:** One glassmorphism design system, single theme (no dark/light toggle) — see [design.md](design.md).
- **Maintainability:** Types-first; mock API adapter so backend slots in without touching components.

---

## 9. Success criteria (definition of done for the frontend phase)

- Every page in the inventory (Must + Should) exists and renders.
- The mock API layer is fully wired; all TypeScript types are defined.
- All three role flows work end-to-end on mock data.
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
- Multi-tenant org separation beyond the single demo org.
- Automated AI decisions: the AI score only *informs* a recruiter; it never moves or rejects a candidate by itself. The same goes for exam results — importing them never moves a candidate.
- Real OCR / PDF text extraction in the frontend phase (simulated until the backend).
- Automatic job closing (closing is always manual — see §5).

---

## 11. Tech stack (summary — full detail in architecture.md)

Frontend: React + Vite + TypeScript · Tailwind + shadcn/ui (restyled to glassmorphism) · Zustand (client state) · TanStack Query (server state) · React Hook Form + Zod · @dnd-kit/core (Kanban) · Recharts · React Router.

Backend (planned): Node + Express + TypeScript · Prisma · PostgreSQL (Neon) · Custom JWT (httpOnly cookie) + bcryptjs · Cloudflare R2 (resumes) · Resend (email).

AI (planned): Google Gemini `gemini-2.0-flash-lite` for resume scoring, called only from the backend.

Tooling: **bun** for installs and scripts (no npm) · Vitest + React Testing Library for tests.

Hosting: Vercel (frontend) · Render (backend) · Neon (DB) · Cloudflare R2 (files) · GitHub (source).

> **Now vs later:** The frontend + mock-data layer is being built now. Backend, DB, file storage, email, and deployment are planned and slot in behind the mock API adapter without changing page components. See [phases.md](phases.md).

---

## 12. Deviations from UML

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
