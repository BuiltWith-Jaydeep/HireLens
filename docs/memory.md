# HireLens — Project Memory

> A tiny running log so the project's state is never lost between work sessions
> (or between you and any AI assistant). **Write one short entry every time a
> phase finishes or a meaningful change/decision is made.** Read the latest few
> entries before starting a new session.

---

## How to use this file

1. **Before you start working:** read the last 2–3 entries below to remember where you left off.
2. **After finishing a phase, a page, or making a decision:** add a new entry at the **top** of the log (newest first), using the template.
3. Keep entries short — this is a memory jog, not documentation. Detailed docs live in [prd.md](prd.md), [architecture.md](architecture.md), [rules.md](rules.md), [phases.md](phases.md), [design.md](design.md), and the pages/data-flow file.
4. If a decision **changes** something in another doc, update that doc too and note it here.

### Entry template (copy this)

```
## <YYYY-MM-DD> — <short title>
- **Phase:** <which phase from phases.md>
- **Done:** <what was completed / changed>
- **Decisions made:** <any choice + the reason, if non-obvious>
- **Next:** <the very next thing to do>
- **Gotchas / notes:** <anything future-me needs to know>
```

---

## Standing facts (don't lose these)

- **Project:** HireLens — recruitment pipeline tracker. Owner: Jayadip (MCA Sem 3).
- **Current phase:** frontend complete on a backend-shaped mock (multi-company). Backend in progress — B0–B2 done, next B3 — follow [phases.md](phases.md) (B0…B20). Package manager: **bun** only.
- **Golden rule:** finish Phase 3 (types + mock data + mock API + routing) before building real pages.
- **Multi-company platform, any field.** 4 roles: candidate · recruiter · company admin (CEO, one per company, one company per website) · super-admin (seeded, hidden gate only). Full spec: [signup-and-approval-flow.md](signup-and-approval-flow.md).
- **Access model:** candidates self-register; a company admin registers the company → super-admin approves; a recruiter signs up matched to an existing company (website → name → LinkedIn; no match = refused) → that company's admin approves, or the admin creates them. Every account enters a 6-digit email code before login. One email = one account. NO role dropdown at signup.
- **Tenancy:** every admin read/write is scoped to the actor's company (actor from the session, never the body); company notices go only to that company's admin; the super-admin never reads candidate data.
- **Data is data:** industries, templates, settings (TTLs 10 min / 24 h / 5 days / 24 h cooldown), matching word-lists are tables (mock `db`), never constants.
- **Super-admin passphrase:** never in code/docs/git — only its SHA-256 in `client/.env` (frontend phase); bcrypt in `server/.env` from B8.
- **Design:** glassmorphism only, single theme, no dark/light toggle (see design.md).
- **Build order (backend):** one domain end to end at a time, in the phases.md order.
- **Every page:** 4 states (loading / success / empty / error).
- **Pipelines are per job.** Applied first, final stage last, Rejected / Withdrawn / Offer declined are system columns. A final-stage card can only go to Offer declined (frees the seat). Rules in `lib/pipeline.ts`.
- **Final Kanban moves get a 10s Undo (delayed commit)**; destructive actions confirm first; typed work is never discarded silently (rules.md Part A).
- **Jobs never auto-close.** Capacity only notifies; recruiter requests close → admin finalizes.
- **Scores:** candidates see only their own general resume score; match scores and evaluations are recruiter/admin only.
- **Exams are a stage TYPE, not a global stage.** Any middle stage can be an exam with its own config; results are keyed by (job, stage id, application); importing never moves a card; attempts are kept. PDF text/OCR is simulated in the frontend. Results reset on reload with the rest of the mock data — the real build must persist them.
- **UML deviations** (16 rows) are listed in prd.md §12 — the `.drawio` files are not edited.

---

## Deviations from UML (standing reference)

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

## Log (newest first)

## 2026-10-01 — B2 shared code (`shared/`)
- **Phase:** B2 (built, waiting for owner review — not committed). B1 committed locally as 72f51be.
- **Done:** 26 files moved with `git mv` from `client/src` to `shared/` (types, validation, `pipeline.ts`, `scoring.ts` + its test, `company/{normalize,matching}`, `exam/{columns,eligibility,matching,normalize,preview,scoring}`); imports rewritten in 116 client files to `@shared/…` (no re-export stubs left). `@shared` alias in Vite, client tsconfig, Vitest and both server tsconfigs. `ExtractedSheet` type moved from `extract.ts` into `shared/exam/preview.ts`. New server test imports `matchCompany`, `checkMove`, `jobSchema`. Client 305 tests, typecheck, lint (0 errors), build green; server 13 tests + typecheck green; `shared` typecheck green.
- **Decisions made (owner):** `shared/` has its own `package.json` + zod install (`client/vercel.json` `installCommand` installs it on Vercel); only `scoring.test.ts` moved — pipeline, company and exam tests stay in client until B16 (they need client fixtures).
- **Next:** B3 — Prisma schema, migrations, seeds.
- **Gotchas / notes:** code in `shared/` can't see client's or server's `node_modules` — hence its own install; Vite `resolve.dedupe: ['zod','vitest']` keeps one copy in the app. The server compiles shared files with `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`: 15 type-only fixes (`!` on index reads, one `| undefined`), no behaviour change. `shared/globals.d.ts` declares `URL` (no DOM lib, no Node types). Vitest must list shared's folders explicitly or it runs zod's own tests from `shared/node_modules`. `JobForm.test.tsx` timed out once (5 s) on a cold, loaded run and passed on re-run. zod aligned to ^4.6.5 everywhere. Not proven yet: the Vercel preview build with the new `installCommand` (needs a push) and `@shared` on Vercel's Node runtime (B19). `sha256.ts`, `gesture/`, `extract.ts`, `mockOcr.ts` stay in client. FRONTEND-GUIDE / HowMuchDone / README still show the old paths (B20).

## 2026-10-01 — B1 server skeleton (B0 closed)
- **Phase:** B1 (built, waiting for owner review — not committed). B0 was merged as PR #5 (commit 0733e25).
- **Done:** `server/` reinstalled with bun (the npm-installed `node_modules` removed). `src/config.ts` (Zod env check), `src/app.ts` (factory), `src/local.ts`, `api/index.ts` (Vercel entry), `lib/errors.ts` (`HttpError`, 404, error handler), `middleware/{validate,requestLog}.ts`, `routes/{index,health}.ts`. Client: Vite dev proxy `/api → localhost:5000` (unused until B4). 12 server tests green; server typecheck green; client 305 tests, typecheck, lint (0 errors), build green.
- **Decisions made (owner):** Vercel entry lives at `server/api/index.ts`; removed `dotenv`, `tsx`, `cors`, `express-rate-limit` (added `zod`, `supertest`); `config.ts` validates only what is used so far (`PORT`, `NODE_ENV`, `CLIENT_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`) — each phase adds its own.
- **Next:** B2 — `shared/` code used by client and server.
- **Gotchas / notes:** ESM + NodeNext → relative imports end in `.js`. `src/` gets Node types only; `test/tsconfig.json` adds Bun types. Express 5: `req.query` is a getter, so `validate` redefines it. Tests add routes through `createApp({ extendApi })`. `CLIENT_URL` falls back to `https://$VERCEL_URL`, then `http://localhost:5173`. The app has only been run under bun; the Node/Vercel run is first proven in B19.

## 2026-09-30 — Master plan re-planned (phases.md B0–B20) + gate how-to
- **Phase:** planning only (no code). Next: **B0**.
- **Done:** phases.md rewritten: phase workflow (§2), domain switch map (§3), 21 phases each with Goal / Read first / Build / Automated tests / Manual scenarios / Done when / Docs to update. Fixed the old plan's bug (B7 deleted the mock before jobs/applications existed). signup-and-approval-flow.md §11.1 = step-by-step "reach /super" + troubleshooting. Removed the passphrase that had been written in phases.md.
- **Decisions made (owner):** domain-by-domain switch (mock leaves the app in B16); mock becomes the test-only fake server behind MSW; real emails locally, Dev inbox deleted in B7; uploads early (B6, `tmp/` + claim); production = clean platform (base seed only, super-admin from `SUPERADMIN_EMAIL`/`SUPERADMIN_NAME`); demo logins removed everywhere (B18); S2 planned in B17 (S4/S6/S9/S11/S13 not planned); `.claude/`, `.mcp.json`, `skills-lock.json` → .gitignore in B0; Claude builds one phase per chat.
- **Phase renumbering:** server gate B6→B8, emails/signups B5→B7, uploads B11→B6, demo cleanup B17→B18, deploy B18→B19, docs B19→B20 (all docs synced).

## 2026-09-30 — Multi-company platform: companies, approvals, email codes, super-admin (frontend + mock)
- **Phase:** F8 (frontend + mock). Next: phases.md **B0** (owner reviews and commits), then B1.
- **Done:** Company as a tenant (`companyId` on users and jobs); 4 roles; company-admin signup (`/signup/company`, 3 cards); recruiter signup matched to an active **or pending** company (website → name → LinkedIn; no match = refused) with impersonation flags (S14); admin-created recruiters kept (first login = code + own password); 6-digit email codes for every account (S1) + Dev inbox; approvals (super-admin → companies & key-field changes, company admin → recruiters) with reasons, 24 h cooldown, 24 h / 5-day expiry; company profile with key fields locked (S12); audit log (S16); super-admin area (`/super/*`) + hidden gesture gate on `/login`; company-scoped admin reads/writes/notices; disable/delete reassigns every non-closed job to an **active** same-company recruiter; templates + industries + settings + lookups as tables (8 global templates incl. non-IT); Terms + Privacy pages (India, DPDP); bug fixes: company-size bands (non-overlapping 6 bands), `/terms` `/privacy` 404, names like D'Souza. Kanban no longer requests another recruiter's applicants. 305 tests (was 217); typecheck, lint (0 errors), build green.
- **Decisions made:** all Q&A with the owner in signup-and-approval-flow.md §20 (e.g. super-admin approves CEOs; no-match recruiter refused; mock + DB-shaped now, backend later; OTP + dev inbox; admin-created recruiters verify too; only active recruiters receive reassigned jobs; S2 not now; admin transfer planned later; legal = India + DPDP with a placeholder contact email).
- **Next:** B0 review/commit; B1 server skeleton.
- **Gotchas / notes:** `client/.env` now holds `VITE_SUPERADMIN_PASSPHRASE_SHA256` + `VITE_SUPPORT_EMAIL` — Vercel needs them too (until B8 moves the gate to the server). Tests stub the hash with `vi.stubEnv` and never depend on the real passphrase. `docs/phases.md` was rewritten as the master plan (the old one had been deleted). `docs/structure.txt` is a generic template from another project, left untouched. Landing footer "Cookie Settings" and "Sitemap" links still point nowhere (not in scope).

## 2026-09-29 — Backend phase: outside services researched, env files set up
- **Phase:** backend setup (roadmap.md Phase 1). No server code yet.
- **Done:** read `HireLens_Roadmap.pdf` (as roadmap.md) and checked it against the code: roadmap Phase 0 ("Offer declined") and the auth adapter (`lib/api/auth.ts`) are already done (commit ec09e9f). Wrote `server/.env`, `client/.env` (git-ignored) and both `.env.example` files, plus [env-setup.md](env-setup.md) (step-by-step account guide).
- **Decisions made:** see env-setup.md §0. Neon Singapore, branches `main` + `dev` (dev also hosts server tests). Prisma 7 + adapter-pg. **Hosting: Vercel for frontend + backend** (Hobby, `sin1`, Express on the Node runtime; bun locally) — replaces Render. **Backblaze B2 (EU Central) replaces Cloudflare R2**, one bucket with dev/prod prefixes, AWS SDK v3. Because of Vercel: no files through the API (4.5 MB limit), rate-limit/lockout counters in Postgres, emails via `waitUntil`, no Bun-only APIs. Resend without a domain (`EMAIL_MODE=log`). Gemini `gemini-3.5-flash-lite` (2.0-flash-lite was shut down 2026-06-01). JWT cookie 1 day + full login hardening + Cloudflare Turnstile. `VITE_API_BASE_URL=/api` via the Vite proxy (docs' `VITE_API_URL` is outdated). **Mocks are deleted once the backend is up** (roadmap proposed keeping them); client tests move to MSW.
- **Accounts done + tested (2026-09-29):** Neon project `HireLens` (Singapore, PG 18.6), branches `production` + `dev`; Neon Auth (Better Auth) removed with its `neon_auth` schema on both branches; `neondb_owner` can create databases (Prisma shadow DB OK). B2 bucket `hirelens-resume` (private, SSE-B2 encryption, lifecycle "keep only the last version"), key `hirelens-server` (all-buckets scope — user's choice); write/read/presign/delete tested. Gemini `gemini-3.5-flash-lite` JSON-mode call tested. Resend key tested (sent to `delivered@resend.dev`). Turnstile widget `HireLens` (localhost, Managed); secret verified via siteverify. Neon agent skills (`neon`, `neon-postgres`, `neon-postgres-branches`) + Neon MCP (`.mcp.json`, OAuth, pinned to the project) installed for Claude Code — uncommitted, for review.
- **Email switched to Gmail SMTP (2026-09-29):** `EMAIL_PROVIDER=gmail` sending from the project Gmail (`SMTP_USER` in `server/.env`) with an App Password (real mail to anyone, 500/day; Resend can't send as @gmail.com — gmail.com DMARC is quarantine). Resend key kept; `EMAIL_PROVIDER=resend` once a domain exists.
- **Vercel (project `hire-lens`, live at hire-lens-wheat.vercel.app, deploys `main`, Root Directory `client`):** 22 env vars in Production / 21 in Preview (Neon `production` branch, `STORAGE_PREFIX=prod`, `EMAIL_MODE=send`, real Turnstile keys, `CLIENT_URL`) and Preview (Neon `dev`, `STORAGE_PREFIX=dev`, `EMAIL_MODE=log`, Turnstile test keys, no `CLIENT_URL` → code falls back to `VERCEL_URL`). Secrets are Sensitive; each environment has its own random `JWT_SECRET` (not stored anywhere else). `NODE_ENV` deliberately NOT set (would skip devDependencies and break the Vite build). Gmail App Password (`SMTP_PASS`) tested with a real send and added to both. Function region set to `sin1` (verified via API); Turnstile hostnames `localhost` + `hire-lens-wheat.vercel.app`; site key confirmed byte-for-byte locally and in Vercel. **Outside-service setup is complete.** Later: Root Directory change at backend deploy, B2 CORS.
- **Next:** update prd/architecture/phases/rules to the new decisions (ask scope first); then the server skeleton (check `pg` + `channel_binding=require`; B2 bucket CORS comes with uploads).
- **Gotchas / notes:** prd.md / architecture.md / phases.md / rules.md still say Render, R2, `gemini-2.0-flash-lite`, `VITE_API_URL`, 7-day JWT — update them. `server/node_modules` was first installed with npm (`.package-lock.json`); reinstall with bun. The server's `dotenv` dependency is redundant under Bun except for `prisma.config.ts`.

## 2026-09-29 — Edge-case audit fixes: Offer declined, undo, auth, reassignment, confirm/undo audit
- **Phase:** 7c follow-up (frontend + mock).
- **Done:** "Offer declined" outcome (candidate button on Application Detail + recruiter action; optional reason; only while the job isn't closed; frees the seat and resets the capacity notice). 10-second Undo with delayed commit for final/Rejected/Declined moves (flushed when leaving the board). Disabling a recruiter with active jobs requires reassignment; delete also moves drafts; invited recruiters can receive jobs. Real mock accounts: candidate signup creates the user + profile + scored resume and signs in; login reads the live users (admin email edits, admin-created recruiters with their temporary password, 1-click logins all go through the same checks); `/dashboard` role picker removed; `/signup/recruiter` is request-access only; a session whose account vanished after a reload is signed out with a note; query cache cleared on user change. Candidates can only open their own applications; drafts are private. Confirm/undo audit: template switch confirm (+ same-named stages keep their candidates), undo for stage/list/category removal and exam→normal, discard guards (job form Cancel + browser prompt, exam import review, evaluation note, apply modal), withdraw-close-request and resume-replace confirms, Mark-all-read undo. Stepper uses the timeline. Modal no longer steals focus when its parent re-renders.
- **Decisions made:** see the user's answers in this session — no re-apply after withdraw/reject; mock data still resets on reload; role switcher kept; unsaved guard without a router change; disable reassigns active jobs only.
- **Next:** backend — enforce the same ownership checks, store bcrypt hashes, delayed-commit semantics stay client-side.
- **Gotchas / notes:** signed-up accounts live in memory only (reload → signed out). The signup display name is first name + surname (father's name is not included).

## 2026-09-28 — Exam stages + exam result import (Excel/CSV, simulated PDF/OCR) — frontend + mock
- **Phase:** 7c (see phases.md).
- **Done:** `type: "exam"` on pipeline stages with per-stage config (exam name, max marks, pass %, eligibility, editable categories); "Quick exam" template uses an exam stage; new "Two exams" template; job-5's Exam is an exam stage; new demo job-8 "Graduate Engineer Trainee" (Exam 1 → Technical Interview → Exam 2, two applicants named Aarav Kumar). Import flow: SheetJS (lazy) reads .xlsx/.xls/.csv; header-row detection; column-mapping layer with conservative variants + manual remap; matching ID → email → exact name (order-insensitive); Needs review / Unmatched / Invalid / Excluded with per-row fixes; preview + explicit confirm; adapter re-checks job, stage id, eligibility, ownership. Exam column summary + Import button, card result line, candidate panel "Exam results" with attempts; admin read-only. 68 new tests (189 total). 40 generated test files + README + generator in `Resources/Testing Docs/OCR test/`.
- **Decisions made:** OCR and PDF text are SIMULATED (mockOcr.ts) — real contents not read; images not accepted. No roll-number tier (roll numbers used only if they equal a HireLens id). Eligibility per exam stage (default "only in this stage"). Keep all attempts, show latest. Stage pass % wins, else the file's Result column. Total from the file, else the stage's max marks, else an error (never guessed). Absent rows stored as Absent attempts. Duplicate rows for one candidate → both Needs review. Candidates never see exam results. No auto-move. An exam stage with results can't be removed or switched to normal. Mock stays in memory (reload resets) — documented that the real build must persist.
- **Next:** backend — `ExamResult` / `ExamImport` tables, the import endpoint re-validating rows, real `pdf-parse` + OCR behind the same text interface.
- **Gotchas / notes:** SheetJS is installed from the official CDN tarball (the npm registry copy is outdated). The simulated OCR builds its rows from the exam's eligible applicants so the demo matches something.

## 2026-09-27 — Per-job pipelines, manual closing, recruiter management, AI scoring (frontend + mock)
- **Phase:** 7b (see phases.md).
- **Done:** per-job pipelines with templates + builder; dynamic Kanban with move rules, confirms and a match-score filter; vacancies + capacity notice (no auto-close); two-step close (recruiter request → admin finalize with keep-all / pick-exactly-N); admin Jobs / Job detail / Recruiters / Recruiter detail / Notifications pages; recruiter create/edit/reset/disable/enable/delete-with-reassignment; withdraw keeps a Withdrawn record; mock AI general + match scoring; Vitest + RTL tests (module + whole system); full switch to bun; docs updated with a Deviations-from-UML section.
- **Decisions made:** no persistence (mock resets on reload); admins can also close directly; only Close exists (no reopen); over-capacity moves allowed after a warning; editing a pipeline is allowed any time; demo logins KEPT until the backend exists.
- **Next:** backend phase — Prisma schema incl. `PipelineStage` and score fields, Gemini scoring endpoint, real auth, then remove demo logins.
- **Gotchas / notes:** a recruiter created in the admin UI can't log in through the mock login form (it only knows the seeded accounts); the temporary password isn't checked by the mock. Emailing closing stats to admins is a TODO for later.

## 2026-07-13 — Project docs created
- **Phase:** Pre–Phase 1 (planning/docs).
- **Done:** Wrote the full doc set — prd.md, architecture.md, rules.md, phases.md, design.md, memory.md, and pages-and-dataflow.md.
- **Decisions made:** Keep Tailwind+shadcn but reskin to glassmorphism, single theme (per user). Role-tinted accents: coral=candidate, purple=recruiter, blue=admin. Docs cover the whole project with frontend-first emphasis.
- **Next:** Phase 1 — scaffold the Vite + React 19 client.
- **Gotchas / notes:** No backend yet; everything runs on the mock API adapter so the backend can slot in later without touching pages.

<!-- Add new entries ABOVE this line, newest at the top. -->
