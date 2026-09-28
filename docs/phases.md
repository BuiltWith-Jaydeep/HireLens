# HireLens — Build Phases

> The sequential plan from scratch to a fully functional, mock-data-ready
> frontend, then the backend slot-in. Each phase has: what you're building, the
> order of work, a "done when" checkpoint. Frontend phases come first (current
> priority). Companion to [architecture.md](architecture.md) and [rules.md](rules.md).
> **Last updated:** 2026-09-27 (bun only; Phase 7b added)

> **The one rule that matters most:** finish **Phase 3 (types + mock data + mock
> API + routing)** properly before building a single real page. It feels like
> boring setup with nothing to show — but every phase after it goes faster and
> cleaner. Skipping ahead is how projects end up needing a rewrite halfway.

> **Effort sizes** are relative (S / M / L), not day counts — pace to your own
> availability. After each phase, update [memory.md](memory.md).

---

## Phase 0 — Prerequisites (one-time, likely already done) · S
**Building:** a ready laptop.
- Node 24 LTS via **nvm-windows**; package manager **bun** (no npm). Git. VS Code.
- Accounts created (no projects inside them yet): GitHub, Neon, Cloudflare, Vercel, Render, Resend.
- **Done when:** `node -v` shows v24.x, `bun --version` works, `git --version` works.

---

## Phase 1 — Scaffold the frontend · S
**Building:** the empty React app that runs.
1. `mkdir hirelens && cd hirelens && git init`
2. `bun create vite client --template react-ts` → `cd client && bun install`
3. Fix React version: `bun add react@19 react-dom@19` + `bun add -d @types/react@19 @types/react-dom@19`
- **Done when:** `bun run dev` shows the Vite starter at `http://localhost:5173`.

---

## Phase 2 — Tailwind, shadcn, and all dependencies · S/M
**Building:** the styling system + every library installed.
1. `bun add tailwindcss @tailwindcss/vite`; wire `vite.config.ts` (react + tailwindcss plugins); set `src/index.css` to `@import "tailwindcss";`
2. `bunx shadcn@latest init` (accept defaults).
3. Install the rest:
   ```bash
   bun add react-router-dom zustand @tanstack/react-query
   bun add react-hook-form zod @hookform/resolvers
   bun add @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities
   bun add recharts
   bun add -d vitest @testing-library/react @testing-library/user-event @testing-library/jest-dom jsdom
   ```
4. Apply the **glassmorphism base tokens** from [design.md](design.md) to `index.css` (single theme, no dark/light toggle).
- **Done when:** a `text-3xl font-bold` test element is styled; a shadcn `<Button>` renders (then remove the test); no red install errors.

---

## Phase 3 — Foundation: types, mock data, mock API, routing · L 🔴 (do NOT skip)
**Building:** the invisible skeleton everything sits on.
1. **Types** (`src/types/*`): `user.ts` (User + Role), `job.ts`, `application.ts` (Application + Stage), `evaluation.ts`, `notification.ts`. (See [architecture.md](architecture.md) §6.)
2. **Mock data** (`src/lib/api/mockData.ts`): realistic arrays — several jobs, candidates, applications spread across all pipeline stages, notifications. (This is also the demo seed data — make it look real.)
3. **Mock API adapter** (`src/lib/api/*.ts`): one async function per future endpoint, returning mock data with a simulated `setTimeout` latency, and able to simulate errors. (See [architecture.md](architecture.md) §3.)
4. **Zustand stores** (`src/stores/`): `authStore` (current mock user + role, login/logout, role-switch for testing), `uiStore` (modals/filters).
5. **TanStack Query** provider in `main.tsx`; first hooks in `src/hooks/` (e.g. `useJobs()`).
6. **Routing** (`src/routes/`): route tree, `ProtectedRoute` / `RoleRoute`, the 4 layout shells (Public / Candidate / Recruiter / Admin) — empty placeholders for now.
7. **Shared state components:** `<StateWrapper>` (loading/empty/error/success), `<EmptyState>`, toast provider, Error Boundary.
- **Done when:** you can navigate to each role's route and see the correct (empty) layout shell; switching the mock role in `authStore` redirects correctly; `useJobs()` returns mock jobs through `<StateWrapper>`.

---

## Phase 4 — Shared auth & public pages · M
**Building:** the front door.
- **Landing** page (hero + CTAs).
- **Public Job Listings** + **Job Detail** (browsable, no login) — first real use of `useJobs()` with all 4 states.
- **Login** (RHF + Zod, inline live validation, error state) wired to the mock `authStore`.
- **Candidate Signup** (candidate-only; role auto-assigned — no role dropdown).
- **404** page.
- **Done when:** you can browse jobs logged-out, log in as a mock user, and get routed to the right dashboard; login shows inline validation and a human error on bad credentials.

---

## Phase 5 — Candidate flow (finish it FULLY before moving on) · L
**Building:** the entire candidate experience.
- Candidate Dashboard (their applications + stages).
- Apply flow (resume upload with a **progress bar** — mock the upload; Rule 12).
- My Applications + Application Detail (stage timeline; **no scores/notes shown**).
- Profile / Resume management.
- Notifications (in-app list + unread badge; **"all caught up" achievement empty state** — Rule 5).
- Apply all 4 states + empty-state guidance (Rules 3/4/5) on every page.
- **Done when:** a candidate can browse → apply → see their application move → read a notification, all on mock data, with every state handled.

---

## Phase 6 — Recruiter flow · L (the visually impressive one)
**Building:** the recruiter experience incl. the Kanban board.
- Recruiter Dashboard (their postings + active applications).
- Manage Jobs + Job Form (create/edit/close; RHF + Zod; char count on description; forgiving formatting — Rule 7).
- **Kanban Board** (`@dnd-kit/core`): columns = stages, cards = applicants, **drag = optimistic UI** stage change (Rule 12) with rollback on mock failure.
- Candidate Evaluation panel (modal/sheet from a card: resume view + score + note).
- Recruiter Analytics (Recharts: applications per stage, time-in-stage).
- **Done when:** a recruiter can post a job, see applicants as cards, drag one across stages (UI updates instantly), score a candidate, and view their analytics — all on mock data.

---

## Phase 7 — Admin flow · M
**Building:** the oversight experience.
- Admin Dashboard (org-wide analytics).
- User Management — **create mock Recruiter accounts** (the one place recruiter creation happens).
- Org Analytics (Recharts across the org).
- **Done when:** an admin can create a recruiter (mock) and view org-wide charts.

---

## Phase 7b — Per-job pipelines, manual closing, recruiter management, AI scoring · L ✅ (2026-09-27)
**Building:** the UML-driven hiring rules, adapted (see [prd.md](prd.md) §12 Deviations from UML).
- Per-job pipelines: templates (Standard / Quick exam / Technical / Full corporate; "Two exams" added in 7c) + custom stages; pipeline builder in the one-page Job Form; safe stage removal (move candidates first).
- Dynamic Kanban: columns = the job's stages + Rejected/Withdrawn; move rules; confirms; score filter + sort.
- Vacancies + capacity notice (owner + admins, once per crossing) — **no auto-close**.
- Two-step manual close: recruiter request (`closing`) → admin finalize (auto-reject + notify; keep-all or pick exactly N when over capacity).
- Admin: Jobs, Job detail (read-only pipeline + finalize), Recruiters (create with temp password / edit / reset / disable / enable / delete with reassignment), Recruiter detail, Notifications.
- AI resume scoring (mock): general score on profile + signup preview; per-application match score for recruiter/admin.
- Tests: Vitest + RTL module tests + whole-system test.
- **Not done here (deferred until the backend):** demo-login removal and the public recruiter signup cleanup.

---

## Phase 7c — Exam stages + exam result import · M ✅ (2026-09-28)
**Building:** exams as a configurable stage type inside each job's pipeline (frontend + mock only).
- Stage type Normal / Exam on any middle stage; per-stage exam name, max marks, pass %, eligibility, editable categories. "Quick exam" uses an exam stage; new "Two exams" template.
- Import Results per exam column: SheetJS (lazy) for .xlsx/.xls/.csv; header-row detection; column-mapping layer with manual remap; matching ID → email → exact name inside the job; Needs review / Unmatched / Invalid / Excluded with per-row fixes; preview + confirm; attempts kept; no auto-move.
- PDFs: **simulated** text-layer extraction and OCR through the same text → table flow (real engines in the backend phase).
- Board: exam tag, column summary, result on cards; candidate panel "Exam results"; admin read-only.
- Seed: job-5's Exam is an exam stage; demo job-8 with two exam stages and a same-name pair.
- Tests: 68 new (189 total). Generated test files with expected outcomes in `Resources/Testing Docs/OCR test/`.
- **Done when:** every scenario in that folder's README behaves as listed. ✅

---

## Phase 8 — Polish pass (states + design consistency) · M
**Building:** production-feel quality.
- Sweep every page: confirm loading/success/empty/error are all present and follow [rules.md](rules.md).
- Confirm glassmorphism is consistent (blur, transparency, borders) and role accents applied ([design.md](design.md)).
- Add the labor-illusion touches where they genuinely help (Rule 11) — e.g. "Scoring candidate…", "Generating analytics…".
- Skeleton screens on the big sections; graceful degradation on multi-section pages (Rule 1).
- Responsive check.
- **Done when:** no page has a raw/blank/silent state; the app feels cohesive.

---

## Phase 9 — Frontend completeness check (handoff-ready) · S
**Building:** confidence that the frontend phase is done.
- [ ] Every Must + Should page from the [prd.md](prd.md) inventory exists.
- [ ] Mock API layer fully wired; all types defined; no `any`.
- [ ] All three role flows work end-to-end on mock data.
- [ ] 4-states rule applied everywhere.
- [ ] Routing + role protection correct.
- [ ] Glassmorphism applied consistently.
- [ ] Seed/demo data makes every screen look real.
- [ ] `main` is demo-safe.
- **Done when:** all boxes checked — ready to add the backend behind the adapter.

---

## Phase 10 — Backend slot-in (LATER, with professor) · L
**Building:** the real backend behind the unchanged frontend.
1. Fill `server/`: Express + TypeScript + Prisma; write the Prisma schema from the `types/*` drafts.
2. Reuse the **same Zod schemas** on the server for request validation.
3. Auth: bcryptjs + JWT in an **httpOnly cookie**; RBAC middleware on every protected route; `helmet`, `cors` (exact Vercel domain), `express-rate-limit` on login.
4. Swap each `lib/api/*` function body from mock → real `fetch(VITE_API_URL...)`. **No page changes.**
5. R2 presigned uploads for resumes; Resend for stage-change emails.
6. AI resume scoring via Gemini (`gemini-2.0-flash-lite`, `GEMINI_API_KEY`, retry once on 429) — spec in [architecture.md](architecture.md) §9.1. Add the `Resume` / `Application` score fields and the `PipelineStage` table to Prisma.
7. Replace the mock login with real auth; **then** remove the 1-click demo logins and decide the fate of the public recruiter signup.
- **Done when:** the same frontend runs against real data with no component rewrites.

---

## Phase 11 — Deployment · M
**Building:** the live app.
Order matters: **GitHub → Neon (run first Prisma migration) → Cloudflare R2 (bucket + tokens) → Render (backend + env vars) → Vercel (frontend, `VITE_API_URL`) → fix CORS to the exact Vercel domain.**
- Cold-start note: Render free tier sleeps after 15 min idle (30–60s wake). Before a demo, hit the API URL 2–3 min early to warm it. Don't build keep-alive pingers; just plan around it and mention it in viva if asked.
- **Done when:** the deployed app works end-to-end from the Vercel URL.

---

### Sequencing principle
Build **one role's full vertical slice before the next** (Candidate → Recruiter → Admin). Don't build three half-finished dashboards in parallel — you'll lose track of what's genuinely reusable vs. what merely looks similar.

---

## Deviations from UML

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
| 12 | No exams and no result import | **Exam stage type**: any middle stage can be an exam (per-stage max marks, pass %, editable categories, eligibility). "Import results" reads Excel/CSV (SheetJS) with a column-mapping layer, matches rows to THIS job's applicants (ID → email → exact name), previews and needs a confirm; attempts are kept; nothing auto-moves. PDF text extraction / OCR is **simulated** in the frontend phase | New requirement (campus/exam hiring) |
