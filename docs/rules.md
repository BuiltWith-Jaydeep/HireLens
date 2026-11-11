# HireLens — Rules (Do / Avoid + UI/UX Rulebook)

> The standing rulebook for building HireLens. Read before building any screen.
> Part A = engineering do/avoid. Part B = the UI/UX rules (loading, empty, error,
> forms, etc.) — follow these on **every** page. Companion to [prd.md](prd.md),
> [architecture.md](architecture.md), [design.md](design.md).
> **Last updated:** 2026-11-11 (UI rules 26-27: one list for public page previews, example stories labelled; Ctrl+Enter in dialogs) · 2026-11-09 (UI rule 22: half-step spacing now fails the check; `mt-nudge`; 12 px chip icons) · 2026-11-09 (UI rule 23: motion presets only) · 2026-11-08 (UI rule 22: tokens only — radius, type, layers, shadows, colours and icons; `bun run lint` checks it) · 2026-10-11 (UI rules 18–21: no system controls, number fields, KPI tiles, the bell; the 5 s Undo) · 2026-10-08 (B17: password rules, list edits re-key companies) · 2026-10-04 (UI rules 14–16: Fitts's law, disabled buttons, the six button states; Rule 7.1 rewritten) · 2026-10-04 (B14: exam results on the server) · 2026-10-04 (B13a + B13b: search rules) · 2026-10-03 (B8: one guard per router, one event one transaction, notification and template rules) · 2026-10-03 (B7: email rules) · 2026-10-03 (B6: upload rules) · 2026-10-03 (B5: server auth rules — guards, company scope, sessions, the gate's hash) · 2026-10-02 (B3: database rules for the server; every file path now names the real location) · 2026-09-30 (multi-company rules — see [signup-and-approval-flow.md](signup-and-approval-flow.md))

---

# PART A — Engineering Do / Avoid

### DO
- **Types first.** Define the type in `shared/types/*.ts` before building a page (or a route) that uses that data.
- **Go through the API adapter** (`client/src/lib/api/*`) for all data — never import mock arrays (`shared/demo/*`) into a page/component directly.
- **Finish one role fully before starting the next** (Candidate → Recruiter → Admin). No three half-finished dashboards.
- **Every page handles 4 states** — loading, success, empty, error (Part B, Rule 13).
- **Validate with Zod**; the schemas live in `shared/validation/` so the server validates with the very same ones. Whole numbers need `.int()` — Prisma silently cuts a fraction instead of refusing it.
- **Rules used by both sides live in `shared/`** (types, Zod schemas, `pipeline.ts`, `scoring.ts`, `company/`, `exam/`) and are imported as `@shared/…` — never copied. Inside `shared/`: no React, no DOM, no Node-only APIs, relative imports end in `.js`, and the code must pass the server's strict type checks.
- **Seed data has one home: `shared/demo/`.** `baseData.ts` (settings, lookups, industries, global templates — every environment) and `mockData.ts` / `mockPlatform.ts` (the demo world — dev and tests only) feed both the client mock and the server seeds. Never copy a seed row into `server/` or `client/`.
- **The database is the last line of defence, not the first.** It refuses what can never be right (71 CHECK constraints, unique indexes, composite foreign keys — architecture.md §6.1), but a refusal there surfaces as a generic 500. Every route validates first (Zod) and answers a human message; a `P2003` / `P2039` in the log means a route let something through.
- **Every table has normal + edge-case tests** (`server/test/db.tables.*.test.ts`). A new table or constraint gets its tests in the same change — the suite fails if a table exists that the list doesn't name.
- **Server database rules (from B3):** every enum value crosses `server/src/lib/enums.ts` (the database stores `full-time`, Prisma's TypeScript says `full_time`); every new row's id comes from `newId()` in `server/src/lib/ids.ts`; nothing derived is stored; rows are never hard-deleted. A schema change = edit `schema.prisma` → `bun run db:migrate` (the owner runs it — it is interactive) → hand-write any CHECK constraint into that migration's SQL → `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` must print an empty migration. Don't use `IN (…)` in a partial index condition (Postgres rewrites it and Prisma reports drift).
- **Server tests run on the Neon `test` branch and wipe it** — never on `dev` (your localhost data) or `production`; `bun test` refuses to start without `TEST_DATABASE_URL` / `TEST_DIRECT_URL`. Seeds, reset and tests refuse a production database.
- **Keep `main` demo-safe.** Feature work on branches; merge only when stable.
- **Follow the access model exactly** ([signup-and-approval-flow.md](signup-and-approval-flow.md)): candidates self-register; a **company admin** registers the company and a **super-admin approves it**; a **recruiter** signs up matched to an existing company and **that company's admin approves**, or is created by the admin; the super-admin is seeded and enters only through the hidden gate.
- **Every account proves its email with a code before it can log in** — candidates, recruiters, admins, invited recruiters (at first login), and anyone whose email was changed.
- **One email = one account**, whatever the role — refuse with a clear, role-aware message.
- **Tenancy in every company-scoped adapter/route:** resolve the actor first (`requireAdmin`, `requireSuperAdmin`, `requireCompanyMember`), then filter by the actor's company. Another company's id = the same 404 as a missing one. Company notices go to `companyAdmins(companyId)`, never to "all admins".
- **Every server route is guarded in this order (B5):** `requireAuth` (or `requireRole` / `requireCompanyMember` / `requireCompanyAdmin` / `requireSuperAdmin`) → load the row → `assertSameCompany(actor, row.companyId)` → Zod. The actor is `actorOf(res)`. Every new route gets a "no session → 401, wrong role → 403, another company → 404" test. A guard that errors must refuse — never let the request through.
- **The session token is trusted for two things only:** who (`sub`) and which `tokenVersion`. Role, company and status are read from the database on each request. Anything that should end a user's sessions bumps `tokenVersion`.
- **Uploads (B6):** a file never passes through the API — presign, PUT to B2, confirm. The browser's checks are UX; the server re-checks at presign and decides on the **content** (first bytes, opens, not encrypted, no scripts or attachments, page count). A refused file is deleted at once. A *doubt* (scan, not a resume, several people) is a warning the person may override, never a silent refusal — since B13 a file is refused and deleted when the rule check **and** the AI both say it isn't a resume (one doubt alone keeps it, with the badge). Nothing under `tmp/` is ever served; every file is reached through `/api/files` (access check, 60-second link). One limit table: `shared/validation/upload.ts`.
- **Email (B7):** every email goes through `sendEmail(tx, …)` inside the caller's transaction and is delivered after the response — never `await` a mail server in a request. Anything that can make HireLens email an address nobody has proved needs Turnstile, a per-IP limit **and** the per-inbox limit (`issueCode` has it built in; a signup also asks `assertCanEmailCode` before it creates anything). "Send code" style routes answer the same whether or not the email exists. Every value a person typed is escaped in the HTML (`lib/emailTemplate.ts`); links go only to this site and never carry a code or a token; a code is never stored in plain text once emails are really sent.
- **Email delivery (B15b):** an email is **claimed in the database before it is sent** (never send from a row you didn't claim) and marked sent even if nothing else can be written — an email must never go out twice. Codes carry no payload and are never retried. Nothing shown to the super-admin about an email may name its reader: no recipient, subject or text, and error reasons go through `reasonOf`.
- **Secrets the app stores (B15b):** an AI key added from the app is sealed with `lib/secretBox.ts` and is never returned by a route, logged, put in an error or written to the audit log — only its fingerprint and last 4 characters. New stored secrets use the same box.
- **Event emails (B15):** who is written to is decided only in `services/eventEmails.ts`: the address comes from the database by user id inside the event's transaction; a disabled or deleted account and anyone with the switch off gets the notice only; no score, AI text, evaluation or candidate name in an email to staff. Every `sendEmail` names its `audience`; every link is a fixed app path (a test checks them against `App.tsx`); a "view in browser" copy never holds a person's name.
- **A router has one guard for everything under it (B8):** `router.use(guard)` at the top of `routes/{admin,super,templates,audit,notifications}.ts` — never a guard per route, so a route added later can't be left open. A prefix shared by a company role and the super-admin uses `requireCompanyMemberOrSuperAdmin` / `requireCompanyAdminOrSuperAdmin`; the service then scopes by `actor.role`.
- **A switched client adapter takes no actor (B8):** the server reads who is asking from the cookie. Hooks don't pass a user id to an adapter; a test names the actor with `withActor(fn)`.
- **One event, one transaction (B8):** a decision and everything it causes — the status change, `notify(tx, …)`, `sendEmail(tx, …)`, `audit(tx, …)` — are written in one `prisma.$transaction`. Anything two people can decide at the same moment is claimed with a conditional `updateMany` (count ≠ 1 → `409`), never "read, then write".
- **Notifications are the reader's own (B8):** every query is filtered by the actor's id; somebody else's id is the same 404 as a missing one, for every role including the super-admin. No route creates or deletes a notification — the server writes one with `notify` next to the event. A notice is for someone who can log in: a rejection or an expiry is an email, not a notice. Read / unread lives in the database, never only in the browser. The list is the newest 100 and "Mark all read" changes exactly those; the daily sweep deletes read ones older than 90 days.
- **Pipeline templates (B8):** a company's templates never leave the company — not even to the super-admin, who manages only the global ones. A company keeps at most 20 (`COMPANY_TEMPLATE_LIMIT`). Limits and lengths shared by both sides live in `shared/validation/platform.ts`, not in an adapter.
- **AI (B13):** every AI call goes through `askAi` in `server/src/lib/ai.ts` — never a provider's URL anywhere else. It answers `null` when nothing can be asked, and a caller treats that as "not scored yet": an upload or an application never fails because the AI is busy. No AI route is open without a login (a signup's resume is scored only after its email is verified). Every new AI use counts against the day's budget and, when a person triggers it, a per-user limit. Text a person wrote (resume, job, cover note) is fenced as data, never mixed into the rules. An AI answer is stored once and never recomputed on a read. A key is never logged, stored or returned — logs and the super-admin page name a key by its position. The AI may not delete or refuse on its own: only together with the rule check.
- **Search (B13a + B13b):** what a search may return comes from the session, never from the request — a recruiter's own jobs and their applicants, an admin's company, a candidate's public board; another company's job is the same 404. **Words first:** a name, a title, a company or a city that matches the typed words — and a resume that contains every typed word (its text is kept beside its numbers, deleted with the resume, never sent to a client; no AI call) — is listed before anything found by meaning, and when the AI can't be asked the answer is the word matches — a search never fails. Meaning is asked for with Enter, never on every key. Every embedding goes through `embedText` in `server/src/lib/ai.ts`: it has its own budget and its own resting state per key, so searching can never use up what scoring needs. Numbers are stored once (`Embedding`) and compared in Postgres; a vector, a closeness value or a floor never leaves the server, and a candidate-facing list of jobs never carries a score. No meaning search for a guest. The palette offers nothing destructive, and a page's own action is run by the page (`usePageActions`), so its confirm and Undo stay.
- **Passwords (B17):** forgot password is a 6-digit code through `issueCode` — never a link with a token. Its two routes answer the same for every email: only an account that can log in is ever emailed, and a wrong code, an expired code, a spent code and an unknown email are one message. Wrong tries are limited by the account's own active code (`otpMaxAttempts`, counted before it is compared) — never by a lock keyed to the typed email, so a stranger can't lock the owner out; the code step is behind Turnstile, and every ask for a code is counted per email (real or invented) so a used-up quota is told to everyone alike. Anything that sets a password bumps `tokenVersion`; a change made while signed in gives that one browser a new cookie. A password, old or new, is never logged, emailed or put in an audit row.
- **Matching lists (B17):** `Company.domainKey`, `sharedHost` and `nameKey` are worked out from the lookup tables — so a lookup row is never changed without recomputing every company's keys in the same transaction (`services/platformLists.ts`), and an edit that would make two companies look the same is refused, not applied.
- **A setting has one page (B17):** the eight timers on `/super/settings`, the AI limits on `/super/ai`. Limits shared by a form and its route live in one table in `shared/validation/` (`TIMER_LIMITS`).
- **Server answers never carry secrets:** build users and companies with `lib/accounts.ts` (no password hash, no `tokenVersion`); store codes and tickets only as hashes; never log a password, code, token, cookie or request body.
- **The actor and their company come from the session** (the JWT cookie in the backend), never from a form field. A job's company is the recruiter's company; the form's Company field is read-only and ignored (S12).
- **Name, website and LinkedIn of a company change only through a super-admin-approved request.** Everything else on the profile the company admin saves directly.
- **Flags inform, humans decide.** Matching/impersonation flags (`shared/company/matching.ts`) are shown to the reviewer; they never approve, reject or block by themselves.
- **Audit every approval, rejection, account change and company change** (`audit(tx, actor.user, …)` from `server/src/lib/audit.ts`, in the transaction of the change). Audit rows never hold candidate data — so **a candidate's own actions (e.g. verifying their email) are not audited** (B8, owner decision): the super-admin reads every row.
- **Data is data:** industries, pipeline templates, platform settings (TTLs, cooldowns, limits) and the matching word-lists live in tables — never as constants in a component.
- **Disabling or deleting a recruiter** requires reassigning every non-closed job (drafts too) to another **active recruiter of the same company**.
- **A temporary password** is made on the server, stored only as a bcrypt hash, shown **once** to the admin, never emailed or logged, and stops working after 7 days. Anything that changes who may log in (reset, disable, delete, email change) also deletes the user's setup tickets and retires their codes.
- **Seed realistic demo data** so no screen looks empty in a viva.
- **Optimistic UI for the Kanban drag** (update instantly, roll back on failure).
- **Pipeline rules live in one place** — `shared/pipeline.ts` (pure, unit-tested in `shared/pipeline.test.ts`). The server enforces them by importing that file; the UI uses the same functions to explain a move *before* it is attempted. Never hard-code a stage list: every job has its own pipeline.
- **Exam import keeps its concerns separate** — extraction (`client/src/lib/exam/extract.ts` for spreadsheets; a PDF is read on the server, `server/src/services/exams.ts → readExamPdf`), column mapping (`shared/exam/columns.ts`), normalization, matching, scoring/categorisation (`shared/exam/*`) and storage (`server/src/services/exams.ts`) each live in their own module. Never hard-code one exam software's column names; add variants to `EXAM_FIELDS`. Never map a column silently when unsure — leave it unmapped and let the recruiter choose. Key results by stage **id**, never by name. Never assign an ambiguous row, and never move a card because of an import.
- **Exam results on the server (B14):** the server re-checks every confirmed row and one bad row refuses the whole import. A PDF's own text is read first (free); the AI reads it only when there is no usable text — at most 3 pages, through `askAi`, counted in the day's budget, 10 reads an hour per recruiter — and what it reads is never trusted (banner, `?` for an unreadable value). Photos aren't accepted: a picture must be saved as a PDF. Every imported file is kept under `exams/<job>/` for the owner and the company's admin, and is deleted with its import and when the job closes. Removing an import is the one place rows are hard-deleted (owner decision 2026-10-04); it is refused on a closed job and leaves an audit row. No candidate route returns an exam result.
- **Closing a job is always a human decision.** Reaching vacancies only notifies (once per crossing). Recruiter requests → admin finalizes.
- **Destructive or irreversible hiring actions confirm first:** moving into the final stage, Rejected or Offer declined, going over capacity, removing an occupied stage, switching template on an existing or customised pipeline, requesting or withdrawing a close, finalizing a close, disabling or deleting a recruiter, replacing a resume, importing exam results (preview first, then an explicit Import).
- **A second, shorter safety net (2026-10-11):** switches, list edits and disable / enable use `useUndoable` — shown at once, **saved only after a 5 s Undo window** (`UNDO_SHORT_MS`), so an Undo is a plain cancel and nothing is audited or emailed before the window ends; leaving the page saves what is waiting (closing the tab inside the window drops it). Industries hide / offer, matching-list removals, template deletes, the update-email switches (the super-admin's two and a person's own), and disable / enable of a company, recruiter or user. The Kanban and pipeline Undos below keep their 10 s.
- **Then give a safety net where it's cheap:** a 10-second **Undo** toast (`toast.undo`, `UNDO_MS`) after final Kanban moves (delayed commit: nothing is saved or sent until the window ends), removing a pipeline stage, list item or exam category, turning an exam stage back to normal, switching template, and "Mark all read". Undo restores into the *current* state (`useLatest`), never a stale snapshot.
- **Never lose typed work silently:** closing a dialog with unsaved input (evaluation note, apply form, exam import at review) or leaving the job form with changes asks "Discard?" first.
- **Ownership checks live in the adapter too:** a candidate reads/withdraws/declines only their own applications; draft jobs are readable only by their owner or their company's admin; a job's board (applicants) only by its owner recruiter or its company's admin — pages decide "not yours" from the job and never request someone else's applicants.
- **Use bun** for every install and script (`bun install`, `bun run dev|build|lint|test|typecheck`, `bunx …`). No npm, no `package-lock.json`.
- **Test module by module, then the whole system** (Vitest + RTL; `bun run test`). Keep `bun run build`, `bun run typecheck` and `bun run test` green before handing work over.

### AVOID
- ❌ **No "choose your role" dropdown at signup** — that's a privilege-escalation bug. The role comes from *which* signup page was used; a recruiter's company comes from matching. (See [prd.md](prd.md) §3.)
- ❌ **Never let a recruiter create or change a company.** No match = refuse ("ask your company's admin to register it first"). What a recruiter typed about the company is shown to the admin, never saved onto the company.
- ❌ **Never show another company's data to an admin**, and never give the super-admin candidate data (resumes, scores, notes, boards) — counts only.
- ❌ **Never put the super-admin passphrase in code, docs or git.** Only its bcrypt hash exists, in the git-ignored `server/.env` (`SUPERADMIN_PASSPHRASE_HASH`, made with `bun run gate:hash`) — nothing about it is in the client. The super-admin has no login shortcut anywhere, and the normal login refuses it with "Invalid credentials".
- ❌ **Never reveal whether an email exists** from "send code" / forgot-password / reset-password answers, and never reveal an account's status before its password matched.
- ❌ **Don't build S2 (email domain must match the website) or admin transfer** — both were dropped by the owner on 2026-10-08 (signup-and-approval-flow.md §20).
- ❌ **Never trust the frontend for security.** Hiding a button ≠ protection; RBAC **and company scope** are enforced on the backend. Anyone can call the API with Postman.
- ❌ **Never store the JWT in `localStorage`** (XSS can steal it). It lives in an httpOnly cookie the browser code can't read (B5); the client keeps nothing about the session in browser storage.
- ❌ **Never put a password in the client** — no demo-login button, no `VITE_` variable holding one. Demo accounts log in by typing `DEMO_PASSWORD`.
- ❌ **Never dump raw backend/DB errors on screen** (bad UX + security leak). See Rule 9.
- ❌ **No silent failures** — a button that does nothing / a screen that doesn't change is the worst error (Rule 9).
- ❌ **No blocking full-page spinner** while everything loads — sections load independently (Rules 1, 2).
- ❌ **No committing `.env`**; Vite frontend env vars must be prefixed `VITE_` (never name a secret `VITE_*`).
- ❌ **Don't put server data in Zustand** — it belongs in TanStack Query.
- ❌ **No dark/light toggle** — single glassmorphism theme only (see [design.md](design.md)).
- ❌ **Don't hand-roll HTML5 drag events** for Kanban — use `@dnd-kit/core`.
- ❌ **Never show AI match scores, recruiter scores or notes to a candidate.** Candidate-facing adapters strip them (`toCandidateApplication`). The candidate sees only their own *general* resume score.
- ❌ **Never let the AI decide.** Scores inform the recruiter; they never move, reject or hide a candidate automatically.
- ❌ **Never serve an uploaded file as-is from our own origin or trust its name or type.** Resumes are always served as `application/pdf` from B2 with our own Content-Disposition; logos are always our re-encoded WebP; SVG, GIF and anything over 4000 px are refused.
- ❌ **Never put `GEMINI_API_KEY`, `GROQ_API_KEYS` (or any secret) in the client** — AI calls go through the backend only.
- ❌ **Never send the AI's match score, feedback, summary, strengths or gaps to a candidate** — a test per candidate route.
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

**7.1 — Keep the submit button clickable, and make it obvious what's missing.** Don't disable submit just because a required field is empty or wrong — after a long form, a greyed-out button with no explanation leaves the user thinking they already filled everything. When they submit with missing or invalid info: show a clear message, highlight the fields that need attention, and **take them straight to the first one** (scroll + focus) so they never hunt for it. Nothing is sent until the form is valid. (See Rule 15 for when a disabled button is right.)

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

**Phase 3 additions (2026-11-09).** Skeleton timing: none under ~200 ms (an invisible skeleton keeps the space), at least ~400 ms once shown (`useDelayedLoading`, built into `StateWrapper`). `StateWrapper` also isolates render crashes per section. Reads retry twice (1 s, 2 s) and never on a 4xx; writes never retry and never queue offline. A long form or note keeps a local draft (`useFormDraft`, never passwords/codes/tokens, cleared on success and on sign-out) shown with "Restored your unsaved changes · Discard".

## Rule 14 — Fitts's law (make targets easy to hit)

**Larger targets, and targets closer to where the finger or cursor already is, are faster and easier to select.** That is why navigation sits at the bottom on a phone — it's where the thumb already rests.

- **The tappable area can be bigger than what you see.** A button or icon doesn't have to *look* bigger — give it invisible padding around it that is also clickable, so the area that responds to a tap is a little larger than the icon.
- **Make the label clickable too.** For a checkbox (or radio, or switch), a tap on the label does the same as a tap on the box.
- **A scroll is not a tap.** A larger tappable area must never fire while the user is scrolling or dragging across it — the action runs only on a real tap or click.

## Rule 15 — Disabled buttons (use them sparingly)

A disabled button says "this can't be pressed right now, for some reason." It is not always the best UX:

- **It hides the reason.** The user can't tell *what* is missing — after a long form they may think everything is already filled.
- **It is an accessibility problem.** A disabled button is skipped when someone navigates with the keyboard or a screen reader, so they may never learn it exists.

So for a form with missing info, don't disable submit — let the click happen and follow Rule 7.1 (clear message, highlight the fields, jump to the first one).

**That doesn't make a disabled button always wrong.** Use it when the action truly isn't available, and then make the reason visible next to it.

## Rule 16 — The six states of a button

Every button is designed for all six:

| # | State | What it tells the user |
|---|---|---|
| 1 | **Default** | It looks like it can be pressed. |
| 2 | **Hover** | The cursor is over it — a slight visual change, usually the colour or the outline. Desktop only: a phone has no cursor, so never put meaning in hover alone. |
| 3 | **Focus** | A clear outline shows which button you are on. Essential for anyone navigating with the keyboard or a screen reader — never remove it. |
| 4 | **Pressed** | Feedback that the tap did something: on desktop the button darkens or animates; on a phone a ripple or a small haptic buzz. |
| 5 | **Loading** | Starts right after pressed: "you clicked, I'm working on it in the background." Put the loader **inside the button** — the user is already looking there, and it doesn't disrupt the page like a full-page loader. |
| 6 | **Disabled** | The button isn't available and looks like something that can't be pressed (Rule 15). |

- **A button with zero feedback gets pressed again and again** — pressed and loading states are what stop that.

---

## Rule 17 — Counting tries, and the robot check (B18)

- **Count a try before looking at it.** A login (or any guess) is counted first and given back if it turns out right; otherwise tries sent at the same instant are all checked before the lock engages.
- **The robot check comes before the password.** After three wrong tries every try needs a token; a try without one is turned away and not counted as a wrong try (if it would have been the last allowed one, the count is refunded so it cannot lock the email).
- **One exception to `no-store`:** a live company's logo may be kept for an hour. Never a resume or an exam file.

## Rule 18 — No system controls (2026-10-11)

The browser's own widgets can't wear the glass, so none of them reaches the screen:

- **Dropdowns** are `<Select>` (`components/ui/Select.tsx`) — a drop-in for `<select>` with `<option>` children; a react-hook-form field uses `pick(form, name)` from `lib/utils/pick.ts`. Never a native `<select>`.
- **Tooltips:** a `title="…"` is drawn by the one `TitleTooltips` (mounted beside the Toaster) as a glass tip on hover and focus. Don't build another.
- **Validation messages:** every `<form>` is `noValidate`; messages are the inline `FieldShell` line (Rule 7), never the browser's bubble.
- **Scrollbars:** one custom bar for the whole site, defined once in `index.css`. Never set `scrollbar-width` / `scrollbar-color` on an element in Chrome — it switches the custom bar off and brings the system one (with arrows) back.
- **Dates:** no native date picker; offer presets (last 24 hours · 7 days · 30 days) until a custom one is built.

## Rule 19 — A number field takes numbers (2026-10-11)

Letters, a minus, `e` and `+` can't be typed or pasted into a number field — the character never appears. Use `TextField numeric="int" | "decimal" | "money" | "phone"` or, for a number-valued state, `<NumberInput>`; both go through `lib/utils/numeric.ts`. The Zod schema still decides what is *valid* (range, whole number) and the message stays inline — this only keeps junk out. Never `type="number"` (it accepts `e`, `-` and a wheel).

## Rule 20 — A KPI tile is a way in (2026-10-11)

Every `StatTile` that has somewhere to go is one link or button: `to="/path?filter=…"` lands on the list with its filter applied (the filter lives in the URL — `?status=`, `?progress=` — so Back and a shared link keep it); `onClick={() => scrollToSection(id)}` scrolls to and flashes the section behind the number on the same page. A tile whose number is private stays plain, with a comment saying why (the super-admin's *Candidates* — counts only).

## Rule 21 — The bell rings (2026-10-11)

`NotificationBell` rings once and pops its badge when the unread count goes **up** while the page is open — not for the count the page loaded with, not when something is read. No motion under `prefers-reduced-motion`.

## Rule 22 — Tokens only (2026-11-08)

A component never writes a raw value the design system already names. `client/scripts/checkTokens.mjs` (part of `bun run lint`, so CI) lists every offender and fails on one:

- **Colour:** no `#hex`, `rgb()/rgba()/hsl()`, Tailwind palette (`bg-slate-900`) or `bg-white/60`. Use the tokens (`var(--ink)`, `--role`, `--wash-1…4`, `--shade-*`, `--dark-*`, `bg-wash-3`, `text-ink-invert` …). A new colour is a new token in `styles/tokens.css` or `glass.css`, named for what it is for.
- **Radius:** `r-xs / r-sm / r-md / r-lg / r-xl / r-2xl` (4 / 8 / 12 / 16 / 24 / 32 px), `rounded-full` for pills. Never `rounded-lg`, `rounded-xl` or `rounded-[22px]`. A rounded child inside a padded rounded parent uses `r-inner` (outer − padding) and is never rounder than its parent.
- **Shadow:** `elev-1…5`, `--glass-shadow(-lg)`, `--ring-*`. Never `shadow-lg` or a literal `box-shadow`.
- **Layer:** `z-sticky / sidebar / menu / palette / modal / toast / popover / tooltip`. Never `z-[150]`. (`z-0/10/20` inside one component is fine.)
- **Type:** `text-micro / xs / sm / base / lg / xl / 3xl / 5xl`. Never `text-[13px]`.
- **Icons:** only from `components/ui/icons.tsx` (Lucide, stroke 1.75, size 16, 20 or 24). No direct `lucide-react` import (ESLint stops it), no hand-drawn `<svg>` icon.
- **Spacing:** the 4-pt scale (4, 8, 12, 16, 20, 24, 32, 40, 48, 64). Half steps (`p-1.5`, `gap-2.5`) fail the check (warnings only in the landing, site and intro files until Phase 9); a 2 px icon-to-text nudge is `mt-nudge`. Icons inside a badge or chip may be 12 px; everything else 16 / 20 / 24. White text sits on a `--*-fill` shade, never on the plain role colour. Raw durations and easing curves fail the check (Rule 23), except in the landing, site and intro CSS (Phase 9).
- **A value that must stay literal** (a canvas colour ramp, an SVG mask, a logo) carries a `token-ok: <reason>` comment on its line or the line above; the reason is the review. The script's `TEMPORARY` list (the auth screens until Phase 4, the old 404 until Phase 8) must be emptied by those phases.
- **Radix sits behind our component names** (`Modal`, `Select`, `AccountMenu`, the bell, `TitleTooltips`): don't import `@radix-ui/*` in a page. A popup drawn outside a dialog's DOM carries `data-hl-popup`.

## Rule 23 — Motion presets only (2026-11-09)

An animation or transition in the app world uses a preset from `client/src/styles/motion.css` (`lib/motion.ts` mirrors them for JavaScript) — never its own number. `bun run lint` (`scripts/checkTokens.mjs`) fails on a raw duration (`duration-200`, `transition: … 160ms`) or easing (`cubic-bezier(…)`, `ease-out` utility) outside the files a later phase rewrites. Full table in [design.md](design.md) §7.

- **Entrances ease out, exits ease in and are 20% shorter** (150 / 200 / 300 ms in; 120 / 160 / 240 ms out). Dropdowns, popovers and tooltips sit in 150–250 ms.
- **A popover opens from its trigger** at scale 0.95 and closes back to it — never from the centre. Use the class `hl-popover` on the Radix content; Radix keeps it mounted until the exit has played.
- **Press = scale 0.97** (`hl-press`); a switch knob or slider thumb stretches 12% while pressed.
- **Rows arrive 30 ms apart** (`hl-stagger` / `hl-stagger-item`), the first ten only, on first appearance only. Never on drag-and-drop items.
- **Say success with a pulse:** `pulseElement` / `firePulse` (`lib/pulse.ts`); a `Button` that was loading pulses by itself after a `toast.success`. Never pulse on failure.
- **Swap an icon with `IconSwap`** (crossfade + blur, overlapping), not by replacing the node.
- **A travelling object follows an arc**, not a straight line (`lib/dragArc.ts`).
- **Reduced motion is fades and colour only:** no transform, scale, stagger, shimmer or arc. Anything new that moves needs a reduced-motion rule in `motion.css`; a loading indicator must still look like it is busy (opacity), not freeze.
- **Behaviour never depends on an animation.** A test, a hidden tab or a browser that skips animation must still finish the exit (timers or `Presence` do it); nothing waits for an `animationend` that may not come.

## Rule 24 — Keyboard shortcuts come from one registry (2026-11-10)

Every shortcut is defined in `client/src/lib/shortcuts.ts` — the key handler (`components/shared/Shortcuts.tsx`), the `?` sheet, the sidebar tooltips and the palette hints all read it, so they can't disagree. A new shortcut is added there, with a test in `shortcuts.test.ts`.

- **Go to a page:** press **G**, then a letter (within 1.5 s). The letters are per role, taken from the sidebar (`GO_KEYS`); a new sidebar page gets a letter in the same change (the test fails otherwise, and no role may use a letter twice).
- **Other keys:** `?` opens the sheet, `/` focuses the page's first search box (`input[type=search]` inside `main`), **Ctrl/⌘+Enter** sends the form of the field you are typing in, or in a dialog that is not a form presses the dialog's main (last, enabled, never red) footer button (`dialogMainButton`), **Esc** closes the open dialog or menu (each one does that itself), **Ctrl/⌘+K** is the palette.
- **Never while typing** (input, textarea, select, a combobox/listbox/menu), **never with a dialog open**, never with Ctrl/Alt/⌘ held (except Ctrl/⌘+Enter, which is meant for typing), never on key repeat. A key must not clash with a browser key: plain letters only after G, `?` and `/`.
- **With unsaved work** (`useUnsavedWork`) G + letter shows a toast instead of leaving; Ctrl+K still offers "Discard?".
- **Where they run:** the handler is mounted in the signed-in shell (`AppShell`) only. Public pages, including a job page and its Apply dialog, have no shortcuts.
- **Show the hint where the action lives:** a sidebar link's tooltip reads "Dashboard · G D", a palette page row shows "G D".

## Rule 25 — Warming a page before it opens (2026-11-10)

Hovering or focusing a link for 100 ms fetches the page's code and its first queries (`usePrefetcher`, `lib/prefetch.ts`). Use it on links to heavy pages and on list rows that open a board or detail page.

- **A warmed query uses the page's own query key and function** (`qk.*`), so the page reuses the answer; change a page's query and change `warmData` with it (its test lists the keys).
- **Never on touch screens, with Data Saver or on 2g**, and a failed warm-up is silent. Warm only reads — never a write, never a search.

## Rule 26 — A public page's title and description come from one list (2026-11-11)

The eight public pages (`/`, `/jobs`, `/about`, `/help`, `/contact`, `/stories`, `/privacy`, `/terms`) take their title and description from `shared/publicPages.json`. The page calls `usePublicPageMeta("/path")`; the build (`client/scripts/writePreviewPages.mjs`) writes one HTML copy of `index.html` per page with those words in the title, description, `og:*`, `twitter:*` and canonical tags, because link-preview bots run no JavaScript.

- **Change a sentence in the list only**, never inside a page. A new public page = a route in `App.tsx`, an entry in the list, a line in `public/sitemap.xml`. The build and `previewPages.test.ts` fail if the list, `index.html`, `sitemap.xml` and `robots.txt` disagree.
- **A new address** (a custom domain) is changed in `index.html` (`og:url`, `og:image`), `robots.txt` and `sitemap.xml` together; the build reads the address from `index.html` and fails if the other two differ.
- Job pages and the signed-in app have no preview of their own (they use the shared card) and stay out of search. `index.html` (the file for `/` and the fallback for every other address) carries no canonical link; the app adds it for `/` in the browser.

## Rule 27 — Example stories are labelled as examples (2026-11-11)

Any quote or "customer story" that is not from a real, consenting customer (today: the eight examples on `/stories`) must say so on the page: an "Example story" tag on each card and a line such as "Illustrative. These are examples written from how HireLens works, not quotes from real customers."

- Invented first names only. No real people, no real company names or logos, no star ratings and no numbers presented as measured results.
- If a real testimonial is ever added, it needs the person's written consent and must not be styled to look like an example (or the reverse).

## Quick per-page checklist (paste this into every new page)

- [ ] Types defined and imported (no `any`).
- [ ] Data via `lib/api/*` hook (TanStack Query), not direct mock import.
- [ ] Loading state (right pattern per Rule 12).
- [ ] Success state.
- [ ] Empty state (Rule 3/4/5 — helpful, not blank).
- [ ] Error state with what/why/action + retry (Rule 6/9).
- [ ] Section-level graceful degradation (Rule 1) if the page has multiple data sections.
- [ ] Forms: submit stays clickable and a submit with missing info shows a message, highlights the fields and jumps to the first one; inline live validation, prefill, char count where relevant, forgiving formatting (Rule 7).
- [ ] Tap targets: tappable area larger than the icon, labels clickable, a scroll never triggers a tap (Rule 14).
- [ ] Buttons: all six states — default, hover, focus, pressed, loading (loader inside the button), disabled only when truly unavailable (Rules 15/16).
- [ ] No system controls: `<Select>`, glass tooltips, `noValidate` forms, `numeric` number fields (Rules 18–19); KPI tiles link to their filtered list (Rule 20).
- [ ] Tokens only (Rule 22): no raw colour / radius / shadow / layer / text size; icons from `components/ui/icons.tsx`.
- [ ] Motion presets only (Rule 23): no raw duration or easing; popovers use `hl-popover`, lists `hl-stagger`, icons `IconSwap`; reduced motion is a fade.
- [ ] Shortcuts from the one registry (Rule 24); heavy links and list rows warm their page (Rule 25).
- [ ] A new public page: title and description in `shared/publicPages.json` (Rule 26), a sitemap line.
- [ ] Glassmorphism styling per [design.md](design.md); role accent applied.
- [ ] Role protection correct (right layout/route).
- [ ] Scores/notes hidden from candidates; stage names come from the job's own pipeline.
- [ ] Tests added/updated; `bun run test`, `bun run typecheck`, `bun run build` pass.

---

# PART C — Deviations from UML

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
