# HireLens — Rules (Do / Avoid + UI/UX Rulebook)

> The standing rulebook for building HireLens. Read before building any screen.
> Part A = engineering do/avoid. Part B = the UI/UX rules (loading, empty, error,
> forms, etc.) — follow these on **every** page. Companion to [prd.md](prd.md),
> [architecture.md](architecture.md), [design.md](design.md).
> **Last updated:** 2026-09-27

---

# PART A — Engineering Do / Avoid

### DO
- **Types first.** Define `types/*.ts` before building a page that uses that data.
- **Go through the mock API adapter** (`lib/api/*`) for all data — never import mock arrays into a page/component directly.
- **Finish one role fully before starting the next** (Candidate → Recruiter → Admin). No three half-finished dashboards.
- **Every page handles 4 states** — loading, success, empty, error (Part B, Rule 13).
- **Validate with Zod**, share the schema so the backend can reuse it later.
- **Keep `main` demo-safe.** Feature work on branches; merge only when stable.
- **Candidates self-register only.** Recruiters are created by Admin; Admin is seeded in DB.
- **Seed realistic demo data** so no screen looks empty in a viva.
- **Optimistic UI for the Kanban drag** (update instantly, roll back on failure).
- **Pipeline rules live in one place** — `lib/pipeline.ts` (pure, unit-tested). The adapters enforce them like the backend will; the UI uses the same functions to explain a move *before* it is attempted. Never hard-code a stage list: every job has its own pipeline.
- **Exam import keeps its concerns separate** — extraction (`lib/exam/extract.ts`, `mockOcr.ts`), column mapping (`columns.ts`), normalization, matching, scoring/categorisation and the Kanban state (adapter) each live in their own module. Never hard-code one exam software's column names; add variants to `EXAM_FIELDS`. Never map a column silently when unsure — leave it unmapped and let the recruiter choose. Key results by stage **id**, never by name. Never assign an ambiguous row, and never move a card because of an import.
- **Closing a job is always a human decision.** Reaching vacancies only notifies (once per crossing). Recruiter requests → admin finalizes.
- **Destructive or irreversible hiring actions confirm first:** moving into the final stage, Rejected or Offer declined, going over capacity, removing an occupied stage, switching template on an existing or customised pipeline, requesting or withdrawing a close, finalizing a close, disabling or deleting a recruiter, replacing a resume, importing exam results (preview first, then an explicit Import).
- **Then give a safety net where it's cheap:** a 10-second **Undo** toast (`toast.undo`, `UNDO_MS`) after final Kanban moves (delayed commit: nothing is saved or sent until the window ends), removing a pipeline stage, list item or exam category, turning an exam stage back to normal, switching template, and "Mark all read". Undo restores into the *current* state (`useLatest`), never a stale snapshot.
- **Never lose typed work silently:** closing a dialog with unsaved input (evaluation note, apply form, exam import at review) or leaving the job form with changes asks "Discard?" first.
- **Ownership checks live in the adapter too:** a candidate reads/withdraws/declines only their own applications; draft jobs are readable only by their owner or an admin.
- **Use bun** for every install and script (`bun install`, `bun run dev|build|lint|test|typecheck`, `bunx …`). No npm, no `package-lock.json`.
- **Test module by module, then the whole system** (Vitest + RTL; `bun run test`). Keep `bun run build`, `bun run typecheck` and `bun run test` green before handing work over.

### AVOID
- ❌ **No "choose your role" dropdown at signup** — that's a privilege-escalation bug. (See [prd.md](prd.md) §3.)
- ❌ **Never trust the frontend for security.** Hiding a button ≠ protection; RBAC is enforced on the backend later. Anyone can call the API with Postman.
- ❌ **Never store the JWT in `localStorage`** (XSS can steal it). Use an httpOnly cookie (backend phase).
- ❌ **Never dump raw backend/DB errors on screen** (bad UX + security leak). See Rule 9.
- ❌ **No silent failures** — a button that does nothing / a screen that doesn't change is the worst error (Rule 9).
- ❌ **No blocking full-page spinner** while everything loads — sections load independently (Rules 1, 2).
- ❌ **No committing `.env`**; Vite frontend env vars must be prefixed `VITE_` (never name a secret `VITE_*`).
- ❌ **Don't put server data in Zustand** — it belongs in TanStack Query.
- ❌ **No dark/light toggle** — single glassmorphism theme only (see [design.md](design.md)).
- ❌ **Don't hand-roll HTML5 drag events** for Kanban — use `@dnd-kit/core`.
- ❌ **Never show AI match scores, recruiter scores or notes to a candidate.** Candidate-facing adapters strip them (`toCandidateApplication`). The candidate sees only their own *general* resume score.
- ❌ **Never let the AI decide.** Scores inform the recruiter; they never move, reject or hide a candidate automatically.
- ❌ **Never put `GEMINI_API_KEY` (or any secret) in the client** — AI calls go through the backend only.
- ❌ **No auto-close of jobs**, and no "reopen" — see [prd.md](prd.md) §5 and §12.

---

# PART B — UI/UX Rulebook (follow on every page)

## Rule 1 — Graceful degradation (keep the app usable when a part fails)

Every section of a page is **responsible for its own data, its own loading state, and its own error state.** If the "Recommended Jobs" widget fails to load, the rest of the dashboard still works — only that widget shows its own error, everything else renders normally.

- Wrap each independent section in its own data hook + error boundary.
- One failing API call must never blank the whole page.
- Practically: build a shared `<Section>` / `<StateWrapper>` that takes `{ isLoading, isError, isEmpty, children }` and renders the right state per section.

## Rule 2 — Progressive loading (show what's available, don't wait for everything)

Don't hold the whole page hostage until every component is ready. **Each section loads on its own** and appears as soon as its data arrives. The header and nav render instantly; the jobs grid streams in when ready; the analytics widget fills in independently. Never a single "loading the entire page" gate.

## Rule 3 — Empty state: make a good first impression

Every section that can be blank must **never render nothing.** When there's no content yet, tell the user **what this section is for and how to start using it.**

- Bad: an empty white area.
- Good: an icon + "You haven't posted any jobs yet" + a "Post your first job" button.
- Applies to: job lists, applications, notifications, Kanban columns, analytics with no data.

## Rule 4 — Empty state: no *search* results

"No results" is fine — but help the user recover. For a search that returns nothing, don't just say "no results for *prple shoes*." Offer a next step: **"Did you mean *purple shoes*?"** as a clickable link, or "No jobs match 'X' — clear filters / try a broader term." Always give a path forward, not a dead end.

## Rule 5 — Empty state as a *goal* (the achievement empty state)

Some empty states are a **win**, not an absence. Zero unread notifications, an inbox cleared to zero, all candidates processed — treat it as an achievement:

- Show *why* it's empty ("You're all caught up 🎉").
- Show *what to do next* (a gentle CTA or just a calm confirmation).
- A tasteful background/illustration or subtle animation so it feels intentional and celebratory — **never like something is broken.**

## Rule 6 — Error message *placement* (choose the surface smartly)

Pick the right surface for the error's severity and context:

| Surface | Use for |
|---|---|
| **Toast (corner, auto-dismiss)** | Non-blocking, transient: "Saved", "Failed to load avatar — retry", background sync errors |
| **Inline (next to the field/section)** | Field-level validation, section-scoped failures ("Couldn't load this widget — Retry") |
| **Modal (center screen)** | Blocking / destructive / must-acknowledge: "Delete this job? This can't be undone", session expired |

- **If an error blocks the user, you must give them a way forward** (a retry button, a fix action, a link). Never a dead end.

## Rule 7 — Forms logic

**7.1 — Don't let the user submit until everything is filled out correctly.** Keep the submit button disabled until required fields are valid — **but make it obvious what's missing.** A greyed-out button with no explanation is the worst version. Show which fields still need attention (inline hints, a "2 fields remaining" note, or highlighting the incomplete fields).

**7.2 — Validate inline, live.** Nothing is more frustrating than filling out a whole form and only learning at submit that something's wrong. Validate each field as the user interacts (on blur / on change), showing errors and successes dynamically. (RHF + Zod + `@hookform/resolvers/zod` gives this for free.)

**7.3 — Show a character count when a field has a limit.** If a field caps at, say, 200 chars, show "142/200" so the user doesn't write a paragraph then get told to cut half. **Only on fields where a limit is real/obvious** — not on every field.

**7.4 — Prefill what you can.** If the user is logged in, don't make them type their email again. Prefill known values (name, email, role-appropriate defaults). Reduce typing wherever the data already exists.

**7.5 — Show password requirements as they type, and check them off.** Display the rules (min length, number, symbol, etc.) live, ticking each off as it's satisfied — never a single "password invalid" after submit.

**7.6 — Be forgiving with formatting.** Accept a phone number typed with dashes, parentheses, spaces, or nothing at all — normalize it yourself (visually and/or before send). Same idea for other loosely-typed inputs. Don't reject valid data over formatting; handle formatting in code.

## Rule 8 — Plan for the moments you can't control (perceived performance)

Think about what the user is thinking when things are slow — and when something is out of your control. **If you show nothing, they don't wonder "why is this slow" — they conclude "this is broken, what's happening."**

- You don't build loaders *instead of* making things fast — you **make things fast AND plan for every moment you can't control** (network hiccups, slow uploads, cold starts).
- Always communicate state; never leave a blank, silent screen during a wait.

## Rule 9 — Good error messages & error states

**9.1 — Never dump DB/backend/logic errors on screen.** A regular person can't read a stack trace, and it's a **security leak.** Translate every error into human language.

**9.2 — "Something went wrong" is not enough.** Example: you enter a card number, hit Pay, it says "Something went wrong" — you have no idea what to do. That's bad UX.

**A good error message does 3 things:**
1. **What happened.**
2. **Why it happened.**
3. **A clear action to take.**

> Bad: "Something went wrong."
> Good: "Your payment didn't go through — your card was declined. Check your card details or try a different payment method."

**9.3 — The worst error is the silent failure.** A button that does nothing, a screen that doesn't change — never ship that. Every action must produce a visible result (success, error, or progress).

## Rule 10 — Psychology of spinners (timing)

| Wait length | What to show |
|---|---|
| **< 1 sec** | **No spinner** — 1 sec isn't enough time to justify a loading animation; it just flickers |
| **1–5 sec** | Plain spinner (no text) is fine |
| **~5+ sec** | Bare spinner starts to feel broken — add static text ("Loading…", "Saving…") — buys ~1 more sec |
| **~5–10 sec** | Rotating/changing messages ("Connecting your account…", "Working on it…", "Almost there…") — this holds attention meaningfully longer |
| **> 10 sec** | Different approach entirely — progress bar / step-by-step indicator |

- **If something fails, show the error as soon as you can** — don't make the user wait 20 seconds only to then say "sorry, that didn't work."

## Rule 11 — The labor illusion (make waiting feel trustworthy)

Some waits should feel *earned*, not instant. Two travel sites returning the same results — the one that showed each step ("searching 200 airlines…") is trusted more than the instant one. TurboTax runs a "checking for tax breaks…" animation over a near-instant backend because an instant tax return *feels less trustworthy*. Slot machines lock the result in half a second but keep spinning — it's about **anticipation**, not deception.

- **But not every loading screen should be fake** — think about whether the action genuinely benefits from perceived effort (e.g. "analyzing your application", "scoring candidate", "generating analytics") before applying this. Apply deliberately, only where trust/anticipation matters. Don't fake-delay routine actions.

## Rule 12 — Choosing the loading pattern

| Pattern | Use when |
|---|---|
| **Skeleton screen** | An entire page or a large section is loading — the layout is known, the data is coming. (Job grid, dashboard, Kanban board) |
| **Progress bar** | You know how long / how far along — file upload/download, install. User needs a sense of "how much is left." (Resume upload) |
| **Inline spinner** | A small, contained action — a button just clicked, one part of the page refreshing. |
| **Optimistic UI (no loader)** | The action is very likely to succeed and instant feedback matters — e.g. Kanban drag updates the column instantly; a like turns red immediately; roll back if the server later fails. |

## Rule 13 — Manage all four screen states, always

Every screen/section must handle **all four**:
1. **Loading state** — per Rules 8/10/12.
2. **Success state** — the happy path with real content.
3. **Error state** — per Rules 6/9 (what happened, why, action).
4. **Empty state** — per Rules 3/4/5.

Build a shared `<StateWrapper>` that takes the query's `isLoading / isError / data` and an `isEmpty` check, and renders the correct one — so no page forgets a state.

### How to handle errors technically (boundaries & libraries)

- **React Error Boundaries** around each role layout and each heavy section (Kanban, analytics) — a render crash shows a friendly, recoverable message, never a white screen. (Boundaries catch render errors; they do NOT catch async/data-fetch errors — those come from TanStack Query's `isError`.)
- **TanStack Query** is the source of truth for async loading/error state (`isLoading`, `isError`, `error`, `refetch`) — wire its states into `<StateWrapper>` and offer a **Retry** (`refetch`) on error.
- **Zod** validation errors → mapped to inline field messages via React Hook Form (never raw Zod output on screen).
- **A global toast system** (shadcn `sonner`/toast) for transient, non-blocking errors and confirmations.
- **Mock API must simulate latency and failures** during the frontend phase so all four states are actually built and testable before a real backend exists.
- Later (backend): the API returns **safe, human-readable error messages** with proper HTTP status codes — never raw DB errors — and the frontend maps status → message + action.

---

## Quick per-page checklist (paste this into every new page)

- [ ] Types defined and imported (no `any`).
- [ ] Data via `lib/api/*` hook (TanStack Query), not direct mock import.
- [ ] Loading state (right pattern per Rule 12).
- [ ] Success state.
- [ ] Empty state (Rule 3/4/5 — helpful, not blank).
- [ ] Error state with what/why/action + retry (Rule 6/9).
- [ ] Section-level graceful degradation (Rule 1) if the page has multiple data sections.
- [ ] Forms: disabled-until-valid + obvious missing fields, inline live validation, prefill, char count where relevant, forgiving formatting (Rule 7).
- [ ] Glassmorphism styling per [design.md](design.md); role accent applied.
- [ ] Role protection correct (right layout/route).
- [ ] Scores/notes hidden from candidates; stage names come from the job's own pipeline.
- [ ] Tests added/updated; `bun run test`, `bun run typecheck`, `bun run build` pass.

---

# PART C — Deviations from UML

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
