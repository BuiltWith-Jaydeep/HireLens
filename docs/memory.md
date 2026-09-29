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
- **Current phase:** frontend-first with mock data. Backend planned, not built. Package manager: **bun** only.
- **Golden rule:** finish Phase 3 (types + mock data + mock API + routing) before building real pages.
- **Access model:** Candidates self-register; Recruiters created by Admin; Admin seeded in DB. NO role dropdown at signup.
- **Design:** glassmorphism only, single theme, no dark/light toggle (see design.md).
- **Build order:** one role fully before the next — Candidate → Recruiter → Admin.
- **Every page:** 4 states (loading / success / empty / error).
- **Pipelines are per job.** Applied first, final stage last, Rejected / Withdrawn / Offer declined are system columns. A final-stage card can only go to Offer declined (frees the seat). Rules in `lib/pipeline.ts`.
- **Final Kanban moves get a 10s Undo (delayed commit)**; destructive actions confirm first; typed work is never discarded silently (rules.md Part A).
- **Jobs never auto-close.** Capacity only notifies; recruiter requests close → admin finalizes.
- **Scores:** candidates see only their own general resume score; match scores and evaluations are recruiter/admin only.
- **Exams are a stage TYPE, not a global stage.** Any middle stage can be an exam with its own config; results are keyed by (job, stage id, application); importing never moves a card; attempts are kept. PDF text/OCR is simulated in the frontend. Results reset on reload with the rest of the mock data — the real build must persist them.
- **UML deviations** are listed in prd.md §12 — the `.drawio` files are not edited.

---

## Deviations from UML (standing reference)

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

---

## Log (newest first)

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
